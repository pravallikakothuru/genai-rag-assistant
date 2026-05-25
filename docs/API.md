# API Documentation

Base URL: `http://localhost:8000/api/v1`
Interactive Docs: `http://localhost:8000/api/v1/docs`

## Authentication

All protected endpoints require:
```
Authorization: Bearer <access_token>
```

### Register
```http
POST /auth/register
Content-Type: application/json

{
  "email": "user@example.com",
  "username": "myuser",
  "password": "MyPass123!",
  "full_name": "My Name"
}
```

### Login
```http
POST /auth/login
Content-Type: application/json

{
  "email": "user@example.com",
  "password": "MyPass123!"
}

Response: {
  "access_token": "eyJ...",
  "refresh_token": "eyJ...",
  "token_type": "bearer"
}
```

## Documents

### Upload
```http
POST /documents/upload
Content-Type: multipart/form-data
Authorization: Bearer <token>

file: <binary>

Response: {
  "document_id": 1,
  "message": "Document uploaded and queued",
  "status": "pending"
}
```

### List
```http
GET /documents/?page=1&page_size=20&status=indexed
Authorization: Bearer <token>
```

### Delete
```http
DELETE /documents/{id}
Authorization: Bearer <token>
```

## Chat

### Send Message (Streaming)
```http
POST /chat/send
Content-Type: application/json
Authorization: Bearer <token>

{
  "message": "What does the document say about X?",
  "conversation_id": 1,
  "stream": true,
  "use_rag": true,
  "top_k": 5
}

SSE Response:
data: {"type":"sources","sources":[...]}
data: {"type":"token","content":"Based on"}
data: {"type":"token","content":" your documents..."}
data: {"type":"done","message_id":42,"conversation_id":1}
```

### Get Conversations
```http
GET /chat/conversations
Authorization: Bearer <token>
```

## Health Check
```http
GET /health/detailed

Response: {
  "status": "healthy",
  "services": {
    "api": {"status": "healthy"},
    "ollama": {"status": "healthy"},
    "chromadb": {"status": "healthy"}
  }
}
```
