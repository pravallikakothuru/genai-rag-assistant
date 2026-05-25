"""Chat Pydantic schemas."""
from datetime import datetime
from typing import Optional, List, Dict, Any
from pydantic import BaseModel, Field


class MessageBase(BaseModel):
    content: str = Field(..., min_length=1, max_length=10000)


class ChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=10000)
    conversation_id: Optional[int] = None
    stream: bool = True
    use_rag: bool = True
    top_k: Optional[int] = Field(None, ge=1, le=20)
    temperature: Optional[float] = Field(None, ge=0.0, le=2.0)


class SourceCitation(BaseModel):
    document_id: int
    document_title: str
    chunk_content: str
    chunk_index: int
    relevance_score: float
    page_number: Optional[int] = None


class MessageResponse(BaseModel):
    id: int
    conversation_id: int
    role: str
    content: str
    sources: Optional[List[SourceCitation]]
    model_used: Optional[str]
    tokens_used: Optional[int]
    latency_ms: Optional[float]
    faithfulness_score: Optional[float]
    relevancy_score: Optional[float]
    created_at: datetime

    class Config:
        from_attributes = True


class ConversationBase(BaseModel):
    title: Optional[str] = "New Conversation"


class ConversationCreate(ConversationBase):
    pass


class ConversationResponse(BaseModel):
    id: int
    title: str
    user_id: int
    is_active: bool
    model_used: Optional[str]
    message_count: int
    total_tokens: int
    created_at: datetime
    updated_at: datetime
    messages: Optional[List[MessageResponse]] = None

    class Config:
        from_attributes = True


class ConversationListResponse(BaseModel):
    conversations: List[ConversationResponse]
    total: int


class StreamChunk(BaseModel):
    """Schema for streaming response chunks."""
    type: str  # "token", "sources", "done", "error"
    content: Optional[str] = None
    sources: Optional[List[SourceCitation]] = None
    message_id: Optional[int] = None
    conversation_id: Optional[int] = None
    error: Optional[str] = None


class EvaluationMetrics(BaseModel):
    faithfulness: Optional[float]
    answer_relevancy: Optional[float]
    context_precision: Optional[float]
    context_recall: Optional[float]
    hallucination_score: Optional[float]
    latency_ms: float
