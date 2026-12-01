FinAgentX — Hackathon Prototype
================================

This folder contains a minimal but end‑to‑end working prototype:
- Multi‑page frontend (landing, chat, documents, status)
- Node.js backend with simple master + worker agents
- In‑memory session store

Quick Start
-----------
1. Open a terminal in the 'backend' folder:
   npm install
   npm start

   This starts the backend on http://localhost:5000

2. Open 'frontend/chat.html' in a browser (or use a simple static server).
   For example, from the 'frontend' folder:
   python3 -m http.server 5500

   Then visit: http://localhost:5500/chat.html

3. Talk to FinAgentX:
   - "I need a 2 lakh personal loan"
   - "My income is 30k per month"
   - "I am salaried"
   The system will go through sales -> verification -> underwriting -> sanction.

4. Open 'status.html' to see:
   - Loan status
   - Generated sanction letter


Notes
-----
- All logic is rule‑based and in‑memory for speed and simplicity.
- You can plug in real LLMs, STT/TTS, avatar, and database later without changing the basic flow.
