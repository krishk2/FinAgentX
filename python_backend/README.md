---
title: FinAgentX Worker
emoji: 🏦
colorFrom: blue
colorTo: green
sdk: docker
app_port: 7860
pinned: false
short_description: CrewAI worker agents for FinAgentX loan processing
---

# FinAgentX Worker

Background worker for [FinAgentX](https://github.com/krishk2/FinAgentX). It runs the CrewAI sales, KYC-verification and underwriting agents as jobs.

| Endpoint | Purpose |
|---|---|
| `POST /jobs` | Queue a crew task. Returns `202` with a job ID at once. |
| `GET /jobs/<id>` | Current job state (`queued`, `running`, `done`, `failed`). |
| `GET /health` | Liveness check and job counts. |

Each status change is also POSTed to the `callback_url` sent with the job. `/jobs` and the webhooks require `Authorization: Bearer <WORKER_TOKEN>`.

**Space secrets:** `GROQ_API_KEY` (the crews run on Groq) and `WORKER_TOKEN` (must match the Node API's `WORKER_TOKEN`).
