"""Admin API routes: user management, document management, system stats."""
from typing import Any, List, Optional
from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, update
import structlog

from app.core.database import get_db
from app.core.security import get_current_active_superuser, get_current_user
from app.models.user import User
from app.models.document import Document, DocumentChunk
from app.models.conversation import Conversation, Message
from app.schemas.user import UserResponse
from app.schemas.document import DocumentResponse, DocumentListResponse, DocumentStatsResponse
from app.services.rag_service import rag_service
from app.services.llm_service import llm_service
from app.services.embedding_service import embedding_service

router = APIRouter(prefix="/admin", tags=["Admin"])
logger = structlog.get_logger()


@router.get("/users", response_model=List[UserResponse])
async def list_all_users(
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    current_user: User = Depends(get_current_active_superuser),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """List all users (admin only)."""
    result = await db.execute(
        select(User)
        .order_by(User.created_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    )
    return result.scalars().all()


@router.get("/users/{user_id}", response_model=UserResponse)
async def get_user(
    user_id: int,
    current_user: User = Depends(get_current_active_superuser),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """Get user by ID (admin only)."""
    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return user


@router.put("/users/{user_id}/toggle-active")
async def toggle_user_active(
    user_id: int,
    current_user: User = Depends(get_current_active_superuser),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """Toggle user active status (admin only)."""
    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    if user.id == current_user.id:
        raise HTTPException(status_code=400, detail="Cannot deactivate yourself")

    user.is_active = not user.is_active
    await db.flush()
    action = "activated" if user.is_active else "deactivated"
    logger.info(f"User {action}", user_id=user_id, admin_id=current_user.id)
    return {"message": f"User {action}", "is_active": user.is_active}


@router.get("/documents", response_model=DocumentListResponse)
async def list_all_documents(
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    status_filter: Optional[str] = Query(None, alias="status"),
    current_user: User = Depends(get_current_active_superuser),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """List all documents across all users (admin only)."""
    query = select(Document)
    if status_filter:
        query = query.where(Document.status == status_filter)

    count_result = await db.execute(select(func.count()).select_from(query.subquery()))
    total = count_result.scalar()

    query = query.order_by(Document.created_at.desc()).offset((page - 1) * page_size).limit(page_size)
    result = await db.execute(query)
    documents = result.scalars().all()

    return DocumentListResponse(documents=documents, total=total, page=page, page_size=page_size)


@router.get("/documents/stats/global", response_model=DocumentStatsResponse)
async def get_global_document_stats(
    current_user: User = Depends(get_current_active_superuser),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """Get global document statistics (admin only)."""
    result = await db.execute(select(Document))
    docs = result.scalars().all()

    return DocumentStatsResponse(
        total_documents=len(docs),
        total_chunks=sum(d.chunk_count for d in docs),
        indexed_documents=sum(1 for d in docs if d.status == "indexed"),
        failed_documents=sum(1 for d in docs if d.status == "failed"),
        processing_documents=sum(1 for d in docs if d.status in ["pending", "processing"]),
        total_size_bytes=sum(d.file_size for d in docs),
    )


@router.get("/system/stats")
async def get_system_stats(
    current_user: User = Depends(get_current_active_superuser),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """Get overall system statistics (admin only)."""
    user_count = (await db.execute(select(func.count(User.id)))).scalar()
    doc_count = (await db.execute(select(func.count(Document.id)))).scalar()
    conv_count = (await db.execute(select(func.count(Conversation.id)))).scalar()
    msg_count = (await db.execute(select(func.count(Message.id)))).scalar()
    chunk_count = (await db.execute(select(func.count(DocumentChunk.id)))).scalar()

    # Vector store stats
    try:
        vector_stats = await rag_service.get_collection_stats()
    except Exception:
        vector_stats = {"error": "unavailable"}

    # Service health
    ollama_ok = await llm_service.health_check()
    chroma_ok = await rag_service.health_check()
    embed_ok = await embedding_service.health_check()

    return {
        "counts": {
            "users": user_count,
            "documents": doc_count,
            "conversations": conv_count,
            "messages": msg_count,
            "chunks": chunk_count,
        },
        "vector_store": vector_stats,
        "services": {
            "ollama": "healthy" if ollama_ok else "unhealthy",
            "chromadb": "healthy" if chroma_ok else "unhealthy",
            "embeddings": "healthy" if embed_ok else "unhealthy",
        },
    }


@router.delete("/documents/{document_id}", status_code=status.HTTP_204_NO_CONTENT)
async def admin_delete_document(
    document_id: int,
    current_user: User = Depends(get_current_active_superuser),
    db: AsyncSession = Depends(get_db),
) -> None:
    """Delete any document (admin only)."""
    from app.utils.file_handler import delete_file

    result = await db.execute(select(Document).where(Document.id == document_id))
    document = result.scalar_one_or_none()
    if not document:
        raise HTTPException(status_code=404, detail="Document not found")

    try:
        await rag_service.delete_document_vectors(document_id)
    except Exception as e:
        logger.warning("Admin vector deletion failed", error=str(e))

    await delete_file(document.file_path)
    await db.delete(document)
    logger.info("Document deleted by admin", document_id=document_id, admin_id=current_user.id)


@router.get("/conversations/all")
async def list_all_conversations(
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    current_user: User = Depends(get_current_active_superuser),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """List all conversations (admin only)."""
    result = await db.execute(
        select(Conversation)
        .order_by(Conversation.updated_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    )
    conversations = result.scalars().all()
    total = (await db.execute(select(func.count(Conversation.id)))).scalar()
    return {"conversations": conversations, "total": total}
