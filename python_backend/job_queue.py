"""In-process job queue with a pool of worker threads.

Jobs are accepted immediately and run in the background. Each status change
(running, done, failed) is pushed to the job's callback URL as a webhook, and
the latest state can always be read back with get() for polling.

Jobs live in memory, so jobs still in progress are lost if the process
restarts. The Node API copes with that by polling, seeing the job is gone and
resubmitting. To make the queue durable, replace this class with one backed by
Redis or SQS that keeps the same submit/get/stats interface.
"""

import logging
import os
import queue
import threading
import time
import uuid

import requests

log = logging.getLogger("job_queue")

FINISHED = ("done", "failed")


class JobQueue:
    def __init__(self, handler, workers=2, max_attempts=2, callback_token="", result_ttl=3600):
        self._handler = handler  # handler(task_type, inputs) -> str
        self._workers = workers
        self._max_attempts = max_attempts
        self._callback_token = callback_token
        self._result_ttl = result_ttl
        self._started_pid = None
        self._start_lock = threading.Lock()

    def _ensure_started(self):
        """Start the threads in the process that actually serves requests.

        Threads do not survive fork(). Servers such as gunicorn with --preload
        import the app in a parent process and then fork the workers, so
        threads started at import time would be left behind in the parent and
        jobs would sit in the queue forever. Starting lazily, per process,
        avoids that.
        """
        if self._started_pid == os.getpid():
            return
        with self._start_lock:
            if self._started_pid == os.getpid():
                return
            self._queue = queue.Queue()
            self._jobs = {}
            self._lock = threading.Lock()
            # Webhooks go out on their own thread, so a slow or unreachable
            # callback URL never holds up the crews.
            self._webhooks = queue.Queue()
            threading.Thread(target=self._deliver_webhooks, name="webhooks", daemon=True).start()
            for i in range(self._workers):
                threading.Thread(target=self._work, name=f"crew-worker-{i}", daemon=True).start()
            self._started_pid = os.getpid()
            log.info("Started %s crew worker threads in process %s", self._workers, self._started_pid)

    def submit(self, task_type, inputs, callback_url=None):
        self._ensure_started()
        job = {
            "id": uuid.uuid4().hex,
            "task_type": task_type,
            "inputs": inputs,
            "status": "queued",
            "attempts": 0,
            "result": None,
            "error": None,
            "callback_url": callback_url,
            "created_at": time.time(),
            "finished_at": None,
        }
        with self._lock:
            self._prune()
            self._jobs[job["id"]] = job
        self._queue.put(job["id"])
        return self._public(job)

    def get(self, job_id):
        self._ensure_started()
        with self._lock:
            job = self._jobs.get(job_id)
            return self._public(job) if job else None

    def stats(self):
        self._ensure_started()
        with self._lock:
            counts = {}
            for job in self._jobs.values():
                counts[job["status"]] = counts.get(job["status"], 0) + 1
            return counts

    def _work(self):
        while True:
            job_id = self._queue.get()
            with self._lock:
                job = self._jobs.get(job_id)
            if job is None:
                self._queue.task_done()
                continue

            self._update(job, status="running")
            self._notify(job)

            for attempt in range(1, self._max_attempts + 1):
                self._update(job, attempts=attempt)
                try:
                    result = self._handler(job["task_type"], job["inputs"])
                    self._update(job, status="done", result=result, error=None)
                    break
                except Exception as exc:  # the crew raised: retry, then give up
                    log.exception("Job %s failed on attempt %s", job_id, attempt)
                    if attempt == self._max_attempts:
                        self._update(job, status="failed", error=str(exc))
                    else:
                        time.sleep(2 ** attempt)

            self._update(job, finished_at=time.time())
            self._notify(job)
            self._queue.task_done()

    def _notify(self, job):
        if job.get("callback_url"):
            self._webhooks.put((job["callback_url"], self.get(job["id"])))

    def _deliver_webhooks(self):
        while True:
            url, payload = self._webhooks.get()
            self._post_webhook(url, payload)

    def _post_webhook(self, url, payload):
        headers = {"Authorization": f"Bearer {self._callback_token}"} if self._callback_token else {}
        for attempt in range(3):
            try:
                res = requests.post(url, json=payload, headers=headers, timeout=10)
                if res.status_code < 500:
                    return
            except requests.RequestException as exc:
                log.warning("Webhook for job %s failed: %s", payload["id"], exc)
            time.sleep(2 ** attempt)
        log.warning("Giving up on webhook for job %s; the API will poll instead", payload["id"])

    def _update(self, job, **fields):
        with self._lock:
            job.update(fields)

    def _prune(self):
        # Caller holds the lock. Drop finished jobs older than the TTL.
        cutoff = time.time() - self._result_ttl
        stale = [jid for jid, j in self._jobs.items() if j["finished_at"] and j["finished_at"] < cutoff]
        for jid in stale:
            del self._jobs[jid]

    @staticmethod
    def _public(job):
        return {k: job[k] for k in ("id", "task_type", "status", "attempts", "result", "error")}
