"""Job API for the CrewAI worker agents.

The Node API submits work with POST /jobs and gets a job ID back at once
(202 Accepted). Worker threads run the crew in the background and push each
status change to the callback URL given with the job. GET /jobs/<id> returns
the latest state, which the Node API polls if a webhook goes missing.
"""

from dotenv import load_dotenv
import hmac
import logging
import os

# Load env vars FIRST before importing anything else
load_dotenv()
os.environ.setdefault("CREWAI_DISABLE_TELEMETRY", "true")
os.environ.setdefault("OTEL_SDK_DISABLED", "true")

# Forcefully ensure the key is in os.environ for libraries that check it directly
if "GEMINI_API_KEY" in os.environ:
    os.environ["GOOGLE_API_KEY"] = os.environ["GEMINI_API_KEY"]

from flask import Flask, abort, jsonify, request
from crew_logic import run_loan_crew
from job_queue import JobQueue

logging.basicConfig(level=logging.INFO)
log = logging.getLogger("worker")

TASK_TYPES = {"sales", "verification", "underwriting"}
WORKER_TOKEN = os.environ.get("WORKER_TOKEN", "")
if not WORKER_TOKEN:
    log.warning("WORKER_TOKEN is not set: /jobs is open to anyone. Set it outside local development.")


def run_crew_job(task_type, inputs):
    result = run_loan_crew(task_type, inputs)
    # CrewAI returns a CrewOutput object, we need the raw string
    return result.raw if hasattr(result, "raw") else str(result)


jobs = JobQueue(
    handler=run_crew_job,
    workers=int(os.environ.get("WORKER_THREADS", "2")),
    callback_token=WORKER_TOKEN,
)

app = Flask(__name__)


def require_token():
    if not WORKER_TOKEN:
        return
    supplied = request.headers.get("Authorization", "")
    if not hmac.compare_digest(supplied, f"Bearer {WORKER_TOKEN}"):
        abort(401)


@app.route("/")
@app.route("/health")
def health():
    return jsonify({"status": "ok", "jobs": jobs.stats()})


@app.route("/jobs", methods=["POST"])
def submit_job():
    require_token()
    data = request.get_json(silent=True) or {}
    task_type = data.get("task_type", "sales")
    if task_type not in TASK_TYPES:
        return jsonify({"error": f"unknown task_type '{task_type}'"}), 400
    job = jobs.submit(task_type, data.get("inputs") or {}, data.get("callback_url"))
    return jsonify(job), 202


@app.route("/jobs/<job_id>")
def get_job(job_id):
    require_token()
    job = jobs.get(job_id)
    if job is None:
        return jsonify({"error": "job not found"}), 404
    return jsonify(job)


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", 8000)), threaded=True)
