"""Document Pydantic schemas."""
from datetime import datetime
from typing import Optional, List, Dict, Any
from pydantic import BaseModel, Field


class DocumentBase(BaseModel):
    title: Optional[str] = None


class DocumentResponse(BaseModel):
    id: int
    title: str
    filename: str
    file_type: str
    file_size: int
    status: str
    chunk_count: int
    page_count: Optional[int]
    word_count: Optional[int]
    language: Optional[str]
    error_message: Optional[str]
    embedding_model: Optional[str]
    owner_id: int
    created_at: datetime
    updated_at: datetime
    indexed_at: Optional[datetime]

    class Config:
        from_attributes = True


class DocumentChunkResponse(BaseModel):
    id: int
    document_id: int
    chunk_index: int
    content: str
    token_count: Optional[int]
    vector_id: Optional[str]
    created_at: datetime

    class Config:
        from_attributes = True


class DocumentListResponse(BaseModel):
    documents: List[DocumentResponse]
    total: int
    page: int
    page_size: int


class DocumentUploadResponse(BaseModel):
    document_id: int
    message: str
    status: str


class DocumentStatsResponse(BaseModel):
    total_documents: int
    total_chunks: int
    indexed_documents: int
    failed_documents: int
    processing_documents: int
    total_size_bytes: int


class ReindexRequest(BaseModel):
    document_ids: Optional[List[int]] = None  # None means reindex all
