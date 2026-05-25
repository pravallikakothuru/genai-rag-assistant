# 🧠 GenAI RAG Assistant

> A production-grade, fully local Generative AI assistant with Retrieval-Augmented Generation (RAG). Upload documents, ask questions, get accurate answers with source citations — all running on your own machine.

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Python 3.11+](https://img.shields.io/badge/python-3.11+-blue.svg)](https://www.python.org/)
[![Next.js 14](https://img.shields.io/badge/Next.js-14-black)](https://nextjs.org/)
[![Docker](https://img.shields.io/badge/Docker-Compose-2496ED)](https://www.docker.com/)

---

## 📋 Table of Contents

- [Features](#-features)
- [Architecture](#-architecture)
- [Tech Stack](#-tech-stack)
- [Quick Start](#-quick-start)
- [Detailed Setup](#-detailed-setup)
- [Configuration](#-configuration)
- [API Documentation](#-api-documentation)
- [Usage Guide](#-usage-guide)
- [Testing](#-testing)
- [Deployment](#-deployment)
- [Project Structure](#-project-structure)
- [Screenshots](#-screenshots)

---

## ✨ Features

### 🔐 Authentication
- JWT-based register/login
- Access + refresh token rotation
- Role-based access (user / admin)
- Password strength validation

### 📄 RAG Pipeline
- Upload **PDF**, **DOCX**, **TXT**, **Markdown**
- Automatic text chunking (configurable size/overlap)
- Local embeddings via **Ollama** (`nomic-embed-text`)
- Vector storage in **ChromaDB**
- Semantic retrieval with cosine similarity scoring
- Context-aware LLM responses

### 💬 Chat System
- **Streaming responses** (Server-Sent Events)
- Multi-session conversation management
- **Source citations** with relevance scores
- Full conversation history
- Expandable source snippets

### 📊 Evaluation System
- Faithfulness scoring (is the answer grounded?)
- Answer relevancy scoring
- Hallucination detection
- Latency tracking per message
- Background async evaluation (doesn't block responses)

### 🛡️ Admin Dashboard
- User management (activate/deactivate)
- Global document overview
- System health monitoring
- Service status (Ollama, ChromaDB, Embeddings)
- Vector store statistics

### 🏭 Production Features
- Structured JSON logging
- Rate limiting (60 req/min)
- Security headers middleware
- Request logging with latency
- Retry logic with exponential backoff
- Input validation & sanitization
- SQL injection prevention (SQLAlchemy ORM)
- Secure file upload (magic byte validation)
- CORS configuration

---

## 🏗️ Architecture

```
┌─────────────────────────────────────────────────────────┐
│                    USER BROWSER                         │
│            Next.js 14 + TailwindCSS + Shadcn            │
└──────────────────────┬──────────────────────────────────┘
                       │ HTTP/SSE
┌──────────────────────▼──────────────────────────────────┐
│                  NGINX (Port 80)                        │
│              Reverse Proxy + Rate Limit                 │
└──────┬───────────────────────────────┬──────────────────┘
       │                               │
┌──────▼──────┐                ┌───────▼──────┐
│  Frontend   │                │   Backend    │
│  Port 3000  │                │  FastAPI     │
│  Next.js    │                │  Port 8000   │
└─────────────┘                └──┬───┬───┬───┘
                                  │   │   │
                  ┌───────────────┘   │   └───────────────┐
                  │                   │                   │
          ┌───────▼──────┐  ┌────────▼──────┐  ┌────────▼──────┐
          │ PostgreSQL   │  │  ChromaDB     │  │    Ollama     │
          │ Port 5432    │  │  Port 8001    │  │  Port 11434   │
          │              │  │               │  │               │
          │ Users        │  │ Document      │  │ llama3        │
          │ Documents    │  │ Vectors       │  │ nomic-embed   │
          │ Messages     │  │ Embeddings    │  │               │
          └──────────────┘  └───────────────┘  └───────────────┘
```

### RAG Flow

```
User Query
    │
    ▼
[Embedding Generation] ──► nomic-embed-text via Ollama
    │
    ▼
[Vector Search] ──────────► ChromaDB cosine similarity
    │
    ▼
[Context Assembly] ────────► Top-K chunks with scores
    │
    ▼
[Prompt Construction] ─────► RAG prompt template
    │
    ▼
[LLM Generation] ──────────► llama3/mistral via Ollama (streaming)
    │
    ▼
[Evaluation] (async) ──────► Faithfulness, Relevancy, Hallucination
    │
    ▼
Response + Source Citations
```

---

## 🛠️ Tech Stack

| Layer | Technology | Version |
|-------|-----------|---------|
| Frontend | Next.js | 14.2 |
| UI Components | Shadcn/UI + TailwindCSS | 3.4 |
| State Management | Zustand | 4.5 |
| Backend | FastAPI | 0.111 |
| ORM | SQLAlchemy | 2.0 |
| Database | PostgreSQL | 16 |
| Vector DB | ChromaDB | 0.5 |
| RAG Framework | LangChain | 0.2 |
| LLM Server | Ollama | latest |
| Default LLM | Llama3 / Mistral | 8B |
| Embeddings | nomic-embed-text | via Ollama |
| Auth | JWT (python-jose) | 3.3 |
| Container | Docker Compose | v3.9 |

---

## 🚀 Quick Start

```bash
# 1. Clone the repository
git clone https://github.com/yourusername/genai-rag-assistant.git
cd genai-rag-assistant

# 2. Copy environment file
cp .env.example .env

# 3. Build and start all services (first time)
docker compose --profile cpu up --build -d

# 4. Pull LLM models (one-time, takes a few minutes)
docker exec rag_ollama ollama pull llama3
docker exec rag_ollama ollama pull nomic-embed-text

# 5. Access the app
# Frontend:  http://localhost:3000
# API Docs:  http://localhost:8000/api/v1/docs
# Login:     admin@example.com / changeme123!
```

---

## 📦 Detailed Setup

### Prerequisites

- Docker Desktop 4.x+ (with Docker Compose v2)
- 8GB+ RAM recommended (16GB for GPU acceleration)
- 20GB+ disk space (for models)
- Internet connection for initial model download

### Step 1: Environment Configuration

```bash
cp .env.example .env
# Edit .env with your preferred settings
nano .env
```

Key values to update:
- `SECRET_KEY` — change to a random 32+ char string
- `FIRST_SUPERUSER_PASSWORD` — set a strong admin password
- `OLLAMA_MODEL` — `llama3` (default) or `mistral`

### Step 2: Start Services

```bash
# CPU mode (default, works everywhere)
docker compose --profile cpu up --build -d

# GPU mode (requires NVIDIA GPU + nvidia-docker)
docker compose --profile gpu up --build -d
```

### Step 3: Pull Models

```bash
# After Ollama container is running
docker exec rag_ollama ollama pull llama3
docker exec rag_ollama ollama pull nomic-embed-text

# Alternative: mistral (smaller, faster)
docker exec rag_ollama ollama pull mistral
```

### Step 4: Verify Health

```bash
curl http://localhost:8000/api/v1/health/detailed
```

Expected output:
```json
{
  "status": "healthy",
  "services": {
    "api": {"status": "healthy"},
    "ollama": {"status": "healthy"},
    "chromadb": {"status": "healthy"},
    "embeddings": {"status": "healthy"}
  }
}
```

---

## ⚙️ Configuration

See [.env.example](.env.example) for all options.

| Variable | Default | Description |
|----------|---------|-------------|
| `OLLAMA_MODEL` | `llama3` | LLM model to use |
| `CHUNK_SIZE` | `1000` | Document chunk size in chars |
| `CHUNK_OVERLAP` | `200` | Overlap between chunks |
| `RETRIEVAL_TOP_K` | `5` | Number of chunks to retrieve |
| `MAX_UPLOAD_SIZE_MB` | `50` | Max file upload size |
| `RATE_LIMIT_PER_MINUTE` | `60` | API rate limit |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | `1440` | JWT expiry (24h) |

---

## 📚 API Documentation

Interactive API docs available at: **http://localhost:8000/api/v1/docs**

### Key Endpoints

#### Authentication
```
POST /api/v1/auth/register    — Create account
POST /api/v1/auth/login       — Get JWT tokens
POST /api/v1/auth/refresh     — Refresh access token
GET  /api/v1/auth/me          — Get current user
```

#### Documents
```
POST   /api/v1/documents/upload          — Upload file
GET    /api/v1/documents/                — List documents
DELETE /api/v1/documents/{id}            — Delete document
POST   /api/v1/documents/{id}/reindex   — Re-index document
GET    /api/v1/documents/stats/overview  — Usage statistics
```

#### Chat
```
POST /api/v1/chat/send                          — Send message (stream/sync)
GET  /api/v1/chat/conversations                  — List conversations
POST /api/v1/chat/conversations                  — Create conversation
GET  /api/v1/chat/conversations/{id}             — Get with messages
DEL  /api/v1/chat/conversations/{id}             — Delete conversation
```

#### Admin
```
GET /api/v1/admin/users               — List all users
GET /api/v1/admin/system/stats        — System statistics
PUT /api/v1/admin/users/{id}/toggle-active
```

---

## 📖 Usage Guide

1. **Register / Login** at http://localhost:3000
2. Go to **Documents** tab and upload PDF/DOCX/TXT files
3. Wait for indexing to complete (status: `indexed` ✅)
4. Go to **Chat** tab and ask questions about your documents
5. Toggle **RAG Enabled** to use document knowledge
6. Click source citations to see exact context used
7. Admins can access the **Admin** dashboard for system management

---

## 🧪 Testing

```bash
# Backend tests
cd backend
pip install -r requirements.txt
pytest tests/ -v --cov=app

# Frontend tests
cd frontend
npm install
npm test

# Full test suite via Docker
docker compose run --rm backend pytest tests/ -v
```

---

## 🚢 Deployment

### Production Checklist

- [ ] Change `SECRET_KEY` to random 32+ char value
- [ ] Set strong `FIRST_SUPERUSER_PASSWORD`
- [ ] Set `DEBUG=false`
- [ ] Configure proper `BACKEND_CORS_ORIGINS`
- [ ] Enable Nginx profile: `docker compose --profile production up`
- [ ] Set up SSL/TLS in nginx.conf
- [ ] Configure persistent volume backups

### Production Start

```bash
# With Nginx reverse proxy
docker compose --profile cpu --profile production up -d
```

---

## 📁 Project Structure

```
genai-rag-assistant/
├── 📁 backend/                    # FastAPI application
│   ├── 📁 app/
│   │   ├── 📁 api/v1/             # Route handlers
│   │   │   ├── auth.py            # Authentication routes
│   │   │   ├── chat.py            # Chat + streaming routes
│   │   │   ├── documents.py       # Document management
│   │   │   ├── admin.py           # Admin routes
│   │   │   └── health.py          # Health checks
│   │   ├── 📁 core/               # Config, DB, security
│   │   ├── 📁 models/             # SQLAlchemy models
│   │   ├── 📁 schemas/            # Pydantic schemas
│   │   ├── 📁 services/           # Business logic
│   │   │   ├── rag_service.py     # RAG pipeline
│   │   │   ├── llm_service.py     # Ollama integration
│   │   │   ├── embedding_service.py
│   │   │   └── evaluation_service.py
│   │   └── 📁 middleware/         # Rate limiting, logging
│   ├── 📁 tests/                  # Unit + integration tests
│   ├── main.py                    # Application entry point
│   ├── requirements.txt
│   └── Dockerfile
├── 📁 frontend/                   # Next.js application
│   ├── 📁 src/
│   │   ├── 📁 app/                # Next.js pages
│   │   ├── 📁 components/         # React components
│   │   ├── 📁 store/              # Zustand state
│   │   ├── 📁 lib/                # API client, utils
│   │   └── 📁 types/              # TypeScript types
│   ├── package.json
│   └── Dockerfile
├── 📁 docker/                     # Docker config files
│   ├── nginx/nginx.conf
│   └── postgres/init.sql
├── 📁 docs/                       # Documentation
├── 📁 scripts/                    # Utility scripts
├── 📁 sample-data/                # Sample documents
├── docker-compose.yml
├── .env.example
├── Makefile
└── README.md
```

---

## 🔒 Security Notes

- All file uploads validated by extension AND magic bytes
- Path traversal prevention on filenames
- JWT tokens with configurable expiry
- Bcrypt password hashing
- SQL injection prevented via SQLAlchemy ORM
- Rate limiting on all API endpoints
- Security headers on all responses
- CORS configured for allowed origins only

---

## 📄 License

MIT License — see [LICENSE](LICENSE)
