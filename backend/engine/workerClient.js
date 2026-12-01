// workerClient.js
// Sends crew tasks to the Python worker as background jobs.
//
// Flow: POST /jobs on the worker returns a job ID at once. The worker pushes
// status changes back to POST /internal/job-result (see handleCallback). If a
// webhook goes missing, we poll GET /jobs/<id>. If the worker restarted and
// lost the job, we resubmit it once.
const axios = require("axios");
const crypto = require("crypto");

const WORKER_URL = (process.env.WORKER_URL || "http://localhost:8000").replace(/\/$/, "");
const WORKER_TOKEN = process.env.WORKER_TOKEN || "";
// Render sets RENDER_EXTERNAL_URL for web services.
const PUBLIC_URL = (process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL ||
  `http://localhost:${process.env.PORT || 5000}`).replace(/\/$/, "");
const JOB_TIMEOUT_MS = Number(process.env.JOB_TIMEOUT_MS || 5 * 60 * 1000);
const POLL_INTERVAL_MS = Number(process.env.JOB_POLL_MS || 15000);
const FINISHED = new Set(["done", "failed"]);

const pending = new Map(); // job ID -> { finish, onStatus, pollTimer, timeoutTimer }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const authHeaders = () => (WORKER_TOKEN ? { Authorization: `Bearer ${WORKER_TOKEN}` } : {});

function tokenMatches(header) {
  if (!WORKER_TOKEN) return true;
  const expected = Buffer.from(`Bearer ${WORKER_TOKEN}`);
  const supplied = Buffer.from(header || "");
  return supplied.length === expected.length && crypto.timingSafeEqual(supplied, expected);
}

// Retries ride out a sleeping worker while it wakes up (about a minute on
// Render's free tier).
async function submit(taskType, inputs) {
  let lastError;
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const res = await axios.post(`${WORKER_URL}/jobs`, {
        task_type: taskType,
        inputs,
        callback_url: `${PUBLIC_URL}/internal/job-result`,
      }, { headers: authHeaders(), timeout: 60000 });
      return res.data.id;
    } catch (e) {
      lastError = e;
      const status = e.response && e.response.status;
      if (status && status < 500) break; // bad request or bad token: retrying won't help
      console.warn(`[workerClient] submit attempt ${attempt} failed: ${e.message}`);
      await sleep(5000 * attempt);
    }
  }
  throw lastError;
}

// Apply a job update from a webhook or a poll.
function applyUpdate(job) {
  const entry = job && pending.get(job.id);
  if (!entry) return false;
  if (FINISHED.has(job.status)) entry.finish(job);
  else if (job.status !== entry.lastStatus) {
    // Polls repeat the same status; only report changes.
    entry.lastStatus = job.status;
    if (entry.onStatus) entry.onStatus(job.status);
  }
  return true;
}

function waitForJob(jobId, onStatus) {
  return new Promise((resolve) => {
    const entry = { onStatus, lastStatus: "queued" };
    entry.finish = (job) => {
      clearInterval(entry.pollTimer);
      clearTimeout(entry.timeoutTimer);
      pending.delete(jobId);
      resolve(job);
    };
    entry.pollTimer = setInterval(async () => {
      try {
        const res = await axios.get(`${WORKER_URL}/jobs/${jobId}`, { headers: authHeaders(), timeout: 10000 });
        applyUpdate(res.data);
      } catch (e) {
        if (e.response && e.response.status === 404) {
          entry.finish({ id: jobId, status: "lost", error: "worker no longer has this job" });
        }
        // Other errors (worker asleep, network): keep waiting until the timeout.
      }
    }, POLL_INTERVAL_MS);
    entry.timeoutTimer = setTimeout(
      () => entry.finish({ id: jobId, status: "failed", error: "timed out waiting for the worker" }),
      JOB_TIMEOUT_MS,
    );
    pending.set(jobId, entry);
  });
}

// Run one crew task and resolve with the finished job:
// { id, status: "done" | "failed" | "lost", result, error }
async function runJob(taskType, inputs, { onStatus } = {}) {
  for (let attempt = 1; attempt <= 2; attempt++) {
    const jobId = await submit(taskType, inputs);
    if (onStatus) onStatus("queued");
    const job = await waitForJob(jobId, onStatus);
    if (job.status !== "lost") return job;
    console.warn(`[workerClient] job ${jobId} was lost (worker restart?); resubmitting`);
  }
  return { status: "failed", error: "job was lost twice" };
}

// Express handler for POST /internal/job-result
function handleCallback(req, res) {
  if (!tokenMatches(req.get("Authorization"))) return res.status(401).json({ error: "unauthorized" });
  applyUpdate(req.body);
  res.json({ ok: true });
}

module.exports = { runJob, handleCallback };
