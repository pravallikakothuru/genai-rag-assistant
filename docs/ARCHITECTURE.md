# Architecture Deep Dive

## System Components

### 1. Frontend (Next.js 14)
- **App Router** with server + client components
- **Zustand** for global state (auth, chat, documents)
- **SWR** for server data caching
- **SSE streaming** for real-time chat tokens
- **Dark mode** via next-themes
- **React Dropzone** for file uploads with progress

### 2. Backend (FastAPI)
- **Async throughout** — all DB queries, HTTP calls, file I/O
- **Lifespan events** for startup/shutdown hooks
- **Background tasks** for document processing (non-blocking)
- **Dependency injection** for DB sessions, auth
- **Middleware stack**: CORS → SecurityHeaders → RequestLogging → RateLimit → GZip

### 3. RAG Pipeline

```
Document Upload
    │
    ▼
FileHandler (validation + save)
    │
    ▼
Background Task Queued
    │
    ▼
DocumentLoader (PDF/DOCX/TXT via LangChain)
    │
    ▼
RecursiveCharacterTextSplitter
(chunk_size=1000, overlap=200)
    │
    ▼
EmbeddingService (Ollama nomic-embed-text)
    │
    ▼
ChromaDB.add() (with document metadata)
    │
    ▼
DB: Document.status = "indexed"
    DB: DocumentChunk records saved
```

```
User Query
    │
    ▼
EmbeddingService.embed_text(query)
    │
    ▼
ChromaDB.query(embedding, top_k=5)
    │
    ▼
Filter by owner_id (user isolation)
    │
    ▼
Build RAG Prompt with context
    │
    ▼
LLM Stream (Ollama /api/chat)
    │
    ├── SSE stream tokens to frontend
    │
    ▼
Save Message + Sources to PostgreSQL
    │
    ▼
Background: Evaluation (faithfulness, relevancy, hallucination)
```

### 4. Data Models

```
User
 ├── documents (1:N)
 └── conversations (1:N)
      └── messages (1:N)

Document
 └── chunks (1:N)

Conversation
 └── messages (1:N) [role: user|assistant, sources: JSON]
```

### 5. Security Architecture

- JWT signed with HS256, 24h access / 7d refresh
- Bcrypt (12 rounds) password hashing
- File type validated: extension + MIME + magic bytes
- Filename sanitized (path traversal prevention)
- All DB queries via SQLAlchemy (parameterized)
- Rate limiter: 60 req/min per IP (slowapi)

## Performance Decisions

- **Async embeddings**: batch processing, not concurrent (Ollama limitation)
- **Background indexing**: uploads return immediately, indexing runs async
- **Streaming**: SSE for chat, reduces perceived latency
- **Connection pooling**: SQLAlchemy pool_size=10
- **Retry logic**: tenacity with exponential backoff on Ollama/ChromaDB calls
- **Gzip**: enabled for responses >1KB

## Interview Discussion Points

1. **Why ChromaDB?** Local-first, no cloud dependency, excellent Python SDK, cosine similarity built-in, persistent storage, zero-config auth
2. **Why not Pinecone/Weaviate?** Requires cloud account, not fully local
3. **Why Ollama?** Best local LLM runner, GPU support, model management, OpenAI-compatible API, active community
4. **Chunking strategy**: RecursiveCharacterTextSplitter preferred over fixed-size — respects sentence/paragraph boundaries, reducing semantic fragmentation
5. **Evaluation trade-off**: async evaluation doesn't block user but provides quality metrics
6. **RAG vs Fine-tuning**: RAG chosen for dynamic knowledge (new documents anytime), cheaper, more explainable (source citations), no GPU training required
