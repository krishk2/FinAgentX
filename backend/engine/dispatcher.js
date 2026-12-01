
// dispatcher.js
// Executes the plan
const sanctionAgent = require('../agents/sanction');
const workerClient = require('./workerClient');

const STATUS_MESSAGES = {
  queued: (task) => `Queued the ${task} task for the worker agents...`,
  running: (task) => `Worker agents are running the ${task} task...`,
};

// Runs a crew task as a background job on the Python worker and waits for it.
async function callPythonCrew(taskType, inputs, socket) {
  try {
    const job = await workerClient.runJob(taskType, inputs, {
      onStatus: (status) => {
        const message = STATUS_MESSAGES[status];
        if (message && socket) socket.emit('agent_thought', { message: message(taskType) });
      },
    });
    if (job.status === 'done') return job.result;
    console.error(`Python Crew job ${job.id} ${job.status}:`, job.error);
  } catch (e) {
    console.error("Python Crew submit error:", e.message);
  }
  return "Error contacting Worker Agents.";
}

async function dispatch(planData, session, socket) {
  const steps = planData.plan || [];
  let finalReply = "";

  for (const step of steps) {
    console.log("[Dispatcher] Executing:", step.tool, step.action);

    // Notify client
    socket.emit('agent_working', { tool: step.tool, action: step.action });

    let result = "";

    if (step.tool === 'salesAgent') {
      // Delegate to Python Sales Crew
      const { amount, tenure } = step.params || {};
      result = await callPythonCrew('sales', { amount, tenure, context: JSON.stringify(step.params) }, socket);
      finalReply += result + " ";

    } else if (step.tool === 'verificationAgent') {
      // Delegate to Python Verifier
      result = await callPythonCrew('verification', {
        employment_type: step.params.employment_type || "unknown",
        name: step.params.name,
        filename: step.params.filename
      }, socket);
      finalReply += result + " ";

    } else if (step.tool === 'underwritingAgent') {
      // Delegate to Python Underwriter
      // Strip heavy vectorHistory from session before sending
      const lightSession = { ...session };
      delete lightSession.vectorHistory;

      result = await callPythonCrew('underwriting', { context: JSON.stringify(lightSession) }, socket);
      // Parse simple result for approval logic (Naïve)
      // Parse simple result for approval logic
      const approved = result.toLowerCase().includes("approve") && !result.toLowerCase().includes("reject");

      // Extract Dynamic Rate if present (Format: "Approved Rate: 10.5%")
      const rateMatch = result.match(/Rate:\s*(\d+(\.\d+)?)%/i);
      let contextRate = 0.14; // fallback
      if (rateMatch && rateMatch[1]) {
        contextRate = parseFloat(rateMatch[1]) / 100;
        console.log("[Dispatcher] Extracted Dynamic Rate:", contextRate);
      }

      session.underwriting = { approved, message: result };

      // Store for sanction agent
      if (!session.emi_info) session.emi_info = {};
      session.emi_info.rate = contextRate;

      finalReply += result + " ";

    } else if (step.tool === 'sanctionAgent') {
      if (session.underwriting && session.underwriting.approved) {
        const sanc = sanctionAgent.generate(session);
        session.sanction_letter = sanc.letter;
        session.status = "Sanctioned";

        // Emit explicit event for UI to handle the document
        socket.emit("sanction_generated", { letter: sanc.letter });

        finalReply += " I have generated the sanction letter. You can download it now.";
      } else {
        finalReply += " Sanction pending approval.";
      }

    } else if (step.tool === 'reply') {
      finalReply += step.params.text + " ";
    }
  }

  return { reply: finalReply.trim() };
}

module.exports = {
  dispatch
};

