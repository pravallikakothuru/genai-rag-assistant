"""Health check endpoints for monitoring."""
from fastapi import APIRouter
from app.services.rag_service import rag_service
from app.services.llm_service import llm_service
from app.services.embedding_service import embedding_service

router = APIRouter(prefix="/health", tags=["Health"])


@router.get("/")
async def health_check():
    """Basic health check."""
    return {"status": "healthy", "service": "GenAI RAG Assistant"}


@router.get("/detailed")
async def detailed_health():
    """Detailed health check including all services."""
    import asyncio

    ollama_ok, chroma_ok, embed_ok = await asyncio.gather(
        llm_service.health_check(),
        rag_service.health_check(),
        embedding_service.health_check(),
        return_exceptions=True,
    )

    return {
        "status": "healthy" if all([ollama_ok, chroma_ok, embed_ok]) else "degraded",
        "services": {
            "api": {"status": "healthy"},
            "ollama": {"status": "healthy" if ollama_ok is True else "unhealthy"},
            "chromadb": {"status": "healthy" if chroma_ok is True else "unhealthy"},
            "embeddings": {"status": "healthy" if embed_ok is True else "unhealthy"},
        },
    }


@router.get("/ready")
async def readiness():
    """Kubernetes-style readiness probe."""
    return {"ready": True}


@router.get("/live")
async def liveness():
    """Kubernetes-style liveness probe."""
    return {"alive": True}
