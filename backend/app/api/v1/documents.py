"""Document management API routes: upload, list, delete, re-index."""
import asyncio
from typing import Any, List, Optional
from fastapi import APIRouter, Depends, HTTPException, status, UploadFile, File, Query, BackgroundTasks
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, delete
from datetime import datetime
import structlog

from app.core.database import get_db
from app.core.security import get_current_user
from app.models.user import User
from app.models.document import Document, DocumentChunk
from app.schemas.document import (
    DocumentResponse,
    DocumentListResponse,
    DocumentUploadResponse,
    DocumentStatsResponse,
    DocumentChunkResponse,
    ReindexRequest,
)
from app.services.rag_service import rag_service
from app.utils.file_handler import save_upload_file, delete_file

router = APIRouter(prefix="/documents", tags=["Documents"])
logger = structlog.get_logger()


async def process_document_background(
    document_id: int,
    file_path: str,
    file_type: str,
    title: str,
    owner_id: int,
):
    """Background task to process and index a document."""
    from app.core.database import AsyncSessionLocal

    async with AsyncSessionLocal() as db:
        try:
            # Update status to processing
            result = await db.execute(select(Document).where(Document.id == document_id))
            document = result.scalar_one_or_none()
            if not document:
                return

            document.status = "processing"
            await db.commit()

            # Index the document
            chunk_count, chunk_records = await rag_service.index_document(
                document_id=document_id,
                file_path=file_path,
                file_type=file_type,
                title=title,
                owner_id=owner_id,
            )

            # Save chunks to DB
            for record in chunk_records:
                chunk = DocumentChunk(
                    document_id=document_id,
                    chunk_index=record["chunk_index"],
                    content=record["content"],
                    vector_id=record["vector_id"],
                    token_count=record["token_count"],
                    chunk_metadata=record["chunk_metadata"],
                )
                db.add(chunk)

            # Update document status
            document.status = "indexed"
            document.chunk_count = chunk_count
            document.indexed_at = datetime.utcnow()
            document.embedding_model = "nomic-embed-text"
            document.collection_name = "rag_documents"

            await db.commit()
            logger.info("Document indexed successfully", document_id=document_id)

        except Exception as e:
            async with AsyncSessionLocal() as error_db:
                result = await error_db.execute(select(Document).where(Document.id == document_id))
                doc = result.scalar_one_or_none()
                if doc:
                    doc.status = "failed"
                    doc.error_message = str(e)[:500]
                    await error_db.commit()
            logger.error("Document indexing failed", document_id=document_id, error=str(e))


@router.post("/upload", response_model=DocumentUploadResponse, status_code=status.HTTP_201_CREATED)
async def upload_document(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """Upload and queue a document for indexing."""
    # Save file
    file_path, file_size, mime_type = await save_upload_file(file, current_user.id)

    from pathlib import Path
    file_type = Path(file.filename or "").suffix.lower().lstrip(".")
    title = Path(file.filename or "Untitled").stem

    # Create document record
    document = Document(
        title=title,
        filename=file.filename or "upload",
        file_path=file_path,
        file_type=file_type,
        file_size=file_size,
        mime_type=mime_type,
        status="pending",
        owner_id=current_user.id,
    )
    db.add(document)
    await db.flush()
    await db.refresh(document)

    # Queue background processing
    background_tasks.add_task(
        process_document_background,
        document.id,
        file_path,
        file_type,
        title,
        current_user.id,
    )

    logger.info("Document queued for indexing", document_id=document.id, filename=file.filename)

    return DocumentUploadResponse(
        document_id=document.id,
        message="Document uploaded successfully and queued for indexing",
        status="pending",
    )


@router.get("/", response_model=DocumentListResponse)
async def list_documents(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    status_filter: Optional[str] = Query(None, alias="status"),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """List user's documents with pagination."""
    query = select(Document).where(Document.owner_id == current_user.id)

    if status_filter:
        query = query.where(Document.status == status_filter)

    # Total count
    count_result = await db.execute(select(func.count()).select_from(query.subquery()))
    total = count_result.scalar()

    # Paginated results
    query = query.order_by(Document.created_at.desc())
    query = query.offset((page - 1) * page_size).limit(page_size)
    result = await db.execute(query)
    documents = result.scalars().all()

    return DocumentListResponse(
        documents=documents,
        total=total,
        page=page,
        page_size=page_size,
    )


@router.get("/{document_id}", response_model=DocumentResponse)
async def get_document(
    document_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """Get a specific document."""
    result = await db.execute(
        select(Document).where(
            Document.id == document_id,
            Document.owner_id == current_user.id,
        )
    )
    document = result.scalar_one_or_none()

    if not document:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")

    return document


@router.delete("/{document_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_document(
    document_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    """Delete a document and its vectors."""
    result = await db.execute(
        select(Document).where(
            Document.id == document_id,
            Document.owner_id == current_user.id,
        )
    )
    document = result.scalar_one_or_none()

    if not document:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")

    # Delete from vector store
    try:
        await rag_service.delete_document_vectors(document_id)
    except Exception as e:
        logger.warning("Vector deletion failed", document_id=document_id, error=str(e))

    # Delete file
    await delete_file(document.file_path)

    # Delete from DB (cascades to chunks)
    await db.delete(document)
    logger.info("Document deleted", document_id=document_id)


@router.post("/{document_id}/reindex", response_model=DocumentUploadResponse)
async def reindex_document(
    document_id: int,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """Re-index an existing document."""
    result = await db.execute(
        select(Document).where(
            Document.id == document_id,
            Document.owner_id == current_user.id,
        )
    )
    document = result.scalar_one_or_none()

    if not document:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")

    # Delete existing vectors
    try:
        await rag_service.delete_document_vectors(document_id)
    except Exception as e:
        logger.warning("Existing vectors deletion failed", error=str(e))

    # Delete existing chunks
    await db.execute(delete(DocumentChunk).where(DocumentChunk.document_id == document_id))

    # Reset status
    document.status = "pending"
    document.chunk_count = 0
    document.error_message = None
    await db.flush()

    # Queue reindexing
    background_tasks.add_task(
        process_document_background,
        document.id,
        document.file_path,
        document.file_type,
        document.title,
        current_user.id,
    )

    return DocumentUploadResponse(
        document_id=document.id,
        message="Document queued for re-indexing",
        status="pending",
    )


@router.get("/{document_id}/chunks", response_model=List[DocumentChunkResponse])
async def get_document_chunks(
    document_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """Get all chunks for a document (for admin/debug)."""
    # Verify ownership
    result = await db.execute(
        select(Document).where(
            Document.id == document_id,
            Document.owner_id == current_user.id,
        )
    )
    if not result.scalar_one_or_none():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")

    result = await db.execute(
        select(DocumentChunk)
        .where(DocumentChunk.document_id == document_id)
        .order_by(DocumentChunk.chunk_index)
    )
    chunks = result.scalars().all()
    return chunks


@router.get("/stats/overview", response_model=DocumentStatsResponse)
async def get_document_stats(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """Get document statistics for current user."""
    result = await db.execute(
        select(Document).where(Document.owner_id == current_user.id)
    )
    docs = result.scalars().all()

    return DocumentStatsResponse(
        total_documents=len(docs),
        total_chunks=sum(d.chunk_count for d in docs),
        indexed_documents=sum(1 for d in docs if d.status == "indexed"),
        failed_documents=sum(1 for d in docs if d.status == "failed"),
        processing_documents=sum(1 for d in docs if d.status in ["pending", "processing"]),
        total_size_bytes=sum(d.file_size for d in docs),
    )
