"""
Seed script: creates sample users and uploads sample documents.
Run: python scripts/seed_data.py
"""
import asyncio
import httpx
import os
import json

API_BASE = os.getenv("API_URL", "http://localhost:8000/api/v1")

SAMPLE_USERS = [
    {
        "email": "alice@example.com",
        "username": "alice",
        "password": "Alice123!",
        "full_name": "Alice Johnson",
    },
    {
        "email": "bob@example.com",
        "username": "bob",
        "password": "Bob12345!",
        "full_name": "Bob Smith",
    },
]

SAMPLE_TEXT = """# Introduction to RAG Systems

Retrieval-Augmented Generation (RAG) is an AI framework for retrieving facts from an
external knowledge base to ground large language models (LLMs) on the most accurate,
up-to-date information and to give users insight into LLMs generative process.

## How RAG Works

1. **Ingestion**: Documents are loaded, chunked, and embedded into a vector store
2. **Retrieval**: User queries are embedded and matched against stored vectors
3. **Generation**: Retrieved context is injected into the LLM prompt
4. **Response**: The LLM generates a grounded, citable response

## Benefits

- **Accuracy**: Grounded in real documents, reduces hallucination
- **Transparency**: Sources are cited for every claim
- **Flexibility**: Any document can be added without retraining
- **Cost-effective**: No need for expensive fine-tuning

## Vector Databases

Popular choices include:
- ChromaDB (local, easy setup)
- Qdrant (production-grade, filtering)
- Pinecone (managed cloud service)
- Weaviate (GraphQL support)

## Chunking Strategies

- **Fixed size**: Simple, predictable
- **Recursive splitting**: Respects natural boundaries (paragraphs, sentences)
- **Semantic chunking**: Groups semantically similar content
- **Document-specific**: Custom logic per document type
"""


async def seed():
    print("🌱 Starting seed process...")

    async with httpx.AsyncClient(base_url=API_BASE, timeout=30) as client:
        # Create users
        for user_data in SAMPLE_USERS:
            try:
                r = await client.post("/auth/register", json=user_data)
                if r.status_code == 201:
                    print(f"✅ Created user: {user_data['email']}")
                elif r.status_code == 400:
                    print(f"ℹ️  User already exists: {user_data['email']}")
                else:
                    print(f"❌ Failed to create user: {r.status_code}")
            except Exception as e:
                print(f"❌ Error: {e}")

        # Login as alice and upload sample document
        try:
            login_r = await client.post(
                "/auth/login",
                json={"email": "alice@example.com", "password": "Alice123!"},
            )
            if login_r.status_code == 200:
                token = login_r.json()["access_token"]
                headers = {"Authorization": f"Bearer {token}"}

                # Create sample file
                sample_path = "/tmp/rag_introduction.txt"
                with open(sample_path, "w") as f:
                    f.write(SAMPLE_TEXT)

                with open(sample_path, "rb") as f:
                    upload_r = await client.post(
                        "/documents/upload",
                        files={"file": ("rag_introduction.txt", f, "text/plain")},
                        headers=headers,
                    )
                if upload_r.status_code == 201:
                    print(f"✅ Sample document uploaded (ID: {upload_r.json()['document_id']})")
        except Exception as e:
            print(f"❌ Document upload error: {e}")

    print("✅ Seed complete!")
    print("\nDemo users:")
    for u in SAMPLE_USERS:
        print(f"  {u['email']} / {u['password']}")


if __name__ == "__main__":
    asyncio.run(seed())
