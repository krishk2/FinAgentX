# FinAgentX

FinAgentX is a remote banking system designed to revolutionize the loan application process. It specifically targets tier 2 and tier 3 cities in India, enabling users to apply for loans seamlessly through a web interface. The system leverages a powerful multi-agent AI architecture to automate data collection, underwriting, and decision-making, providing a streamlined and efficient experience for both customers and bank officials.

## 🏗 Project Structure

The project is divided into four main components, each handling a specific aspect of the application:

### 1. **Frontend** (`/frontend`)
The core user interface for the banking portal. It provides the landing page and navigation to various services.
- **Tech**: HTML, CSS, JavaScript
- **Key Files**:
  - `index.html`: Main landing page for the bank.
  - `chat.html`: Interface for chatting with the AI agent.
  - `status.html`: Page for tracking loan application status.
  - `documents.html`: Document upload and management interface.

### 2. **Avatar Interface** (`/avatar`)
A visual, interactive 3D avatar that acts as the customer service representative, enhancing user engagement.
- **Tech**: React, Vite, React Three Fiber (R3F), Socket.io-client
- **Key Features**:
  - Real-time lip-sync and animation.
  - Interactive 3D environment.
  - Integration with the backend for dynamic responses.

### 3. **Node.js Backend** (`/backend`)
The primary server handling real-time communication, API orchestration, and bridging the frontend with the AI logic.
- **Tech**: Node.js, Express, Socket.io
- **Key Features**:
  - Handles WebSocket connections for the Avatar and Chat.
  - Integrates with text-to-speech and speech-to-text services.
  - Routes requests between the frontend and the AI agents.
  - **Dependencies**: `google-generative-ai`, `groq-sdk`, `socket.io`, `express`.

### 4. **Python Agent Backend** (`/python_backend`)
The intelligence layer powered by CrewAI, running autonomous agents for complex financial tasks. It runs as a background job worker: the Node API submits jobs, worker threads run the crews, and results come back by webhook (with polling as a fallback). See [How jobs flow](#-how-jobs-flow).
- **Tech**: Python, Flask, CrewAI, LangChain, Groq
- **Key Features**:
  - **Underwriter Agent**: Analyzes creditworthiness and risk.
  - **Verification Agent**: Validates documents and user data.
  - **Loan Officer Agent**: Makes final approval/rejection decisions.
  - **Dependencies**: `crewai`, `flask`, `langchain_google_genai`, `python-dotenv`.

---

## 🚀 Installation & Setup

To run FinAgentX locally, you need to set up and run all three server components (Node.js Backend, Python Backend, and Avatar Frontend).

### Prerequisites
- **Node.js** (v18 or higher)
- **Python** (v3.10 or higher)
- **API Keys**:
  - Google Gemini API Key
  - Groq API Key
  - (Any other specific keys used in .env)

### Step 1: Python Backend Setup
This service handles the AI agents.

1. Navigate to the directory:
   ```bash
   cd python_backend
   ```
2. Create a virtual environment (optional but recommended):
   ```bash
   python -m venv venv
   # Windows
   venv\Scripts\activate
   # macOS/Linux
   source venv/bin/activate
   ```
3. Install dependencies:
   ```bash
   pip install -r requirements.txt
   ```
4. Configure Environment Variables:
   - Copy `python_backend/.env.example` to `python_backend/.env` and add your `GROQ_API_KEY` (the crews run on Groq).
5. Start the server:
   ```bash
   python app.py
   ```
   *Runs on http://localhost:8000.*

### Step 2: Node.js Backend Setup
This service handles real-time socket communication.

1. Navigate to the directory:
   ```bash
   cd backend
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Configure Environment Variables:
   - Copy `backend/.env.example` to `backend/.env` and add your `GROQ_API_KEY`.
4. Start the server:
   ```bash
   npm start
   ```
   *Runs on http://localhost:5000.*

### Step 3: Avatar Frontend Setup
This serves the React application for the 3D Avatar.

1. Navigate to the directory:
   ```bash
   cd avatar
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Start the development server:
   ```bash
   npm run dev
   ```
   *Runs on http://localhost:5173 (default Vite port).*

### Step 4: Accessing the Application
1. Open the **Frontend** files directly. You can typically just open `frontend/index.html` in your browser.
2. For a better experience, use a live server extension (like VS Code Live Server) to serve the `frontend` directory.
3. Service URLs live in `frontend/assets/config.js` (portal) and `VITE_BACKEND_URL` (avatar, see `avatar/.env.example`). The defaults point at the local ports above.

> Never commit `.env` files. They are ignored by `.gitignore`; use the `.env.example` templates.

### Deploying to Render
`render.yaml` is a Render Blueprint for all four services: the CrewAI worker, the Node API, the avatar and the portal.

1. On Render, choose **New > Blueprint** and select this repository.
2. Enter `GROQ_API_KEY` for the worker and the API when prompted. Render generates `WORKER_TOKEN` and shares it between the two.
3. If a service gets a different URL than the one in `render.yaml`, update `WORKER_URL`, `VITE_BACKEND_URL`, `BACKEND_URL` and `AVATAR_URL` to match, then redeploy.

Free instances sleep after 15 minutes without traffic and take about a minute to wake. The API retries job submission while the worker wakes, and its polling keeps the worker awake while a job runs.

The worker also ships a `Dockerfile` and Space `README.md`, so it can run as a Hugging Face Docker Space instead. Set `WORKER_URL` on the API to the Space URL and add the same `GROQ_API_KEY` and `WORKER_TOKEN` as Space secrets.

---

## 💡 Usage Workflow

1. **Landing Page**: Open `index.html`. Users are introduced to the banking platform.
2. **Chat/Avatar**: Navigate to the chat section. The 3D Avatar (served from port 5173) should load (likely via iframe or separate window).
3. **Interaction**:
   - User types or speaks to the agent.
   - **Node.js Backend** receives the input -> queues a job on the **Python worker** (CrewAI) or processes it directly.
   - **CrewAI Agents** process the job (e.g., "I want a loan") in the background.
   - The worker posts the result back to the **Node.js Backend** -> **Frontend/Avatar** over WebSocket.
   - Avatar speaks the response using lip-sync.
4. **Loan Application**: The agents guide the user through document submission (`documents.html`) and status checking (`status.html`).

## 📊 System Architecture

The following flowchart illustrates the data flow and interaction between the system components:

```mermaid
graph TD
    User((User))
    
    subgraph Client [Frontend / Avatar]
        UI[Web Interface]
        Avatar3D[3D Avatar]
    end
    
    subgraph NodeServer [Node.js Backend]
        SocketHandler[Socket.io Handler]
        Master[Master Agent (LLM)]
        Rules[Rule Engine]
        Dispatcher[Dispatcher]
        Sanction[Sanction Agent]
    end
    
    subgraph PythonServer [Python Worker]
        FlaskAPI[Job API]
        Queue[Job Queue + Worker Threads]
        Crew[CrewAI Manager]
        Sales[Sales Agent]
        Verify[Verification Agent]
        Underwrite[Underwriting Agent]
    end

    User <-->|Voice/Text| UI
    UI <-->|WebSocket| SocketHandler
    Avatar3D <-->|WebSocket| SocketHandler

    SocketHandler -->|1. Text Input| Master
    Master -->|2. Generate Plan| Rules
    Rules -->|3. Validate Plan| Dispatcher
    
    Dispatcher -->|Local Call| Sanction
    Dispatcher -->|POST /jobs, 202 + job ID| FlaskAPI
    FlaskAPI --> Queue
    Queue -->|Run Task| Crew
    Crew --> Sales
    Crew --> Verify
    Crew --> Underwrite
    
    Queue -->|Webhook: job status/result| Dispatcher
    Dispatcher -.->|Fallback: poll GET /jobs/id| FlaskAPI
    
    Dispatcher -->|Synthesize Reply| SocketHandler
    SocketHandler -->|Final Response/Audio| UI
```

## 🔁 How jobs flow

CrewAI runs can take from a few seconds to minutes, so they never run inside a web request.

1. The dispatcher calls `POST /jobs` on the worker and gets `202 Accepted` with a job ID straight away.
2. Worker threads pick jobs off the queue and run the crew. A crew that raises is retried once with backoff.
3. Each status change (`running`, `done`, `failed`) is pushed to the Node API at `POST /internal/job-result`. Node relays progress to the user over Socket.io and resumes the plan when the job finishes.
4. If a webhook goes missing, Node polls `GET /jobs/<id>`. If the worker restarted and lost the job, Node resubmits it once. A job that takes longer than `JOB_TIMEOUT_MS` (5 minutes) fails cleanly.
5. Both directions require `Authorization: Bearer <WORKER_TOKEN>`.

The queue lives in the worker's memory (`python_backend/job_queue.py`), so jobs in progress do not survive a worker restart; step 4 covers that. For a durable queue, replace `JobQueue` with a Redis- or SQS-backed class with the same `submit`/`get`/`stats` methods.

## 🤝 Contributing
Feel free to submit issues and enhancement requests.

## 📄 License
[Your License Here]
