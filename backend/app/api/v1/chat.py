"""Chat API routes with streaming, history, and RAG integration."""
import time
import json
import asyncio
from typing import Any, AsyncGenerator, List, Optional
from fastapi import APIRouter, Depends, HTTPException, status, Query
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, delete
import structlog

from app.core.database import get_db
from app.core.security import get_current_user
from app.models.user import User
from app.models.conversation import Conversation, Message
from app.schemas.chat import (
    ChatRequest,
    ConversationCreate,
    ConversationResponse,
    ConversationListResponse,
    MessageResponse,
    SourceCitation,
    StreamChunk,
)
from app.services.rag_service import rag_service
from app.services.llm_service import llm_service
from app.services.evaluation_service import evaluation_service

router = APIRouter(prefix="/chat", tags=["Chat"])
logger = structlog.get_logger()


@router.post("/conversations", response_model=ConversationResponse, status_code=status.HTTP_201_CREATED)
async def create_conversation(
    conv_data: ConversationCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """Create a new conversation session."""
    conversation = Conversation(
        title=conv_data.title or "New Conversation",
        user_id=current_user.id,
        model_used=llm_service.model,
    )
    db.add(conversation)
    await db.flush()
    await db.refresh(conversation)
    return conversation


@router.get("/conversations", response_model=ConversationListResponse)
async def list_conversations(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """List user's conversation sessions."""
    query = (
        select(Conversation)
        .where(Conversation.user_id == current_user.id, Conversation.is_active == True)
        .order_by(Conversation.updated_at.desc())
    )

    count_result = await db.execute(select(func.count()).select_from(query.subquery()))
    total = count_result.scalar()

    query = query.offset((page - 1) * page_size).limit(page_size)
    result = await db.execute(query)
    conversations = result.scalars().all()

    return ConversationListResponse(conversations=conversations, total=total)


@router.get("/conversations/{conversation_id}", response_model=ConversationResponse)
async def get_conversation(
    conversation_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """Get a conversation with its messages."""
    result = await db.execute(
        select(Conversation).where(
            Conversation.id == conversation_id,
            Conversation.user_id == current_user.id,
        )
    )
    conversation = result.scalar_one_or_none()

    if not conversation:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found")

    # Load messages
    msg_result = await db.execute(
        select(Message)
        .where(Message.conversation_id == conversation_id)
        .order_by(Message.created_at)
    )
    messages = msg_result.scalars().all()
    conversation.messages = messages
    return conversation


@router.delete("/conversations/{conversation_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_conversation(
    conversation_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    """Delete a conversation and all its messages."""
    result = await db.execute(
        select(Conversation).where(
            Conversation.id == conversation_id,
            Conversation.user_id == current_user.id,
        )
    )
    conversation = result.scalar_one_or_none()

    if not conversation:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found")

    await db.delete(conversation)
    logger.info("Conversation deleted", conversation_id=conversation_id)


@router.post("/send")
async def send_message(
    request: ChatRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    """Send a message and get a streaming or non-streaming response."""
    start_time = time.time()

    # Get or create conversation
    if request.conversation_id:
        result = await db.execute(
            select(Conversation).where(
                Conversation.id == request.conversation_id,
                Conversation.user_id == current_user.id,
            )
        )
        conversation = result.scalar_one_or_none()
        if not conversation:
            raise HTTPException(status_code=404, detail="Conversation not found")
    else:
        conversation = Conversation(
            title="New Conversation",
            user_id=current_user.id,
            model_used=llm_service.model,
        )
        db.add(conversation)
        await db.flush()
        await db.refresh(conversation)

    # Save user message
    user_message = Message(
        conversation_id=conversation.id,
        role="user",
        content=request.message,
    )
    db.add(user_message)
    await db.flush()

    # Get conversation history
    msg_result = await db.execute(
        select(Message)
        .where(Message.conversation_id == conversation.id)
        .order_by(Message.created_at)
        .limit(20)
    )
    history_messages = msg_result.scalars().all()
    history = [{"role": m.role, "content": m.content} for m in history_messages[:-1]]

    # RAG retrieval
    retrieved_chunks = []
    sources = []
    if request.use_rag:
        try:
            retrieved_chunks = await rag_service.retrieve(
                query=request.message,
                top_k=request.top_k or 5,
                filter_owner_id=current_user.id,
            )
            sources = [
                SourceCitation(
                    document_id=chunk["document_id"],
                    document_title=chunk["title"],
                    chunk_content=chunk["content"][:300],
                    chunk_index=chunk["chunk_index"],
                    relevance_score=chunk["relevance_score"],
                    page_number=chunk.get("page"),
                )
                for chunk in retrieved_chunks
            ]
        except Exception as e:
            logger.warning("RAG retrieval failed, proceeding without context", error=str(e))

    # Build prompt with context
    rag_prompt = llm_service.build_rag_prompt(request.message, retrieved_chunks)

    if request.stream:
        # Streaming response
        async def generate_stream():
            full_response = ""
            message_id = None
            conv_id = conversation.id

            # Send sources first
            if sources:
                sources_data = StreamChunk(
                    type="sources",
                    sources=sources,
                    conversation_id=conv_id,
                )
                yield f"data: {sources_data.model_dump_json()}\n\n"

            # Stream LLM response
            try:
                async for token in llm_service.generate_stream(
                    rag_prompt,
                    history=history,
                    temperature=request.temperature or 0.7,
                ):
                    full_response += token
                    chunk = StreamChunk(
                        type="token",
                        content=token,
                        conversation_id=conv_id,
                    )
                    yield f"data: {chunk.model_dump_json()}\n\n"

            except Exception as e:
                error_chunk = StreamChunk(type="error", error=str(e))
                yield f"data: {error_chunk.model_dump_json()}\n\n"
                return

            # Save assistant message
            latency_ms = (time.time() - start_time) * 1000
            from app.core.database import AsyncSessionLocal
            async with AsyncSessionLocal() as save_db:
                assistant_msg = Message(
                    conversation_id=conv_id,
                    role="assistant",
                    content=full_response,
                    sources=[s.model_dump() for s in sources] if sources else None,
                    model_used=llm_service.model,
                    latency_ms=latency_ms,
                    context_used="\n\n".join([c["content"] for c in retrieved_chunks[:3]]) or None,
                )
                save_db.add(assistant_msg)

                # Update conversation
                conv_result = await save_db.execute(
                    select(Conversation).where(Conversation.id == conv_id)
                )
                conv = conv_result.scalar_one_or_none()
                if conv:
                    conv.message_count += 2
                    if conv.message_count == 2:  # First exchange
                        try:
                            title = await llm_service.generate_title(request.message)
                            conv.title = title
                        except Exception:
                            pass

                await save_db.flush()
                await save_db.refresh(assistant_msg)
                message_id = assistant_msg.id
                await save_db.commit()

            # Background evaluation (async, don't await)
            asyncio.create_task(
                run_evaluation_background(
                    message_id=message_id,
                    question=request.message,
                    answer=full_response,
                    retrieved_chunks=retrieved_chunks,
                    latency_ms=latency_ms,
                )
            )

            # Send done signal
            done_chunk = StreamChunk(
                type="done",
                message_id=message_id,
                conversation_id=conv_id,
            )
            yield f"data: {done_chunk.model_dump_json()}\n\n"

        return StreamingResponse(
            generate_stream(),
            media_type="text/event-stream",
            headers={
                "Cache-Control": "no-cache",
                "X-Accel-Buffering": "no",
            },
        )
    else:
        # Non-streaming response
        result = await llm_service.generate(
            rag_prompt,
            history=history,
            temperature=request.temperature or 0.7,
        )

        latency_ms = (time.time() - start_time) * 1000

        assistant_msg = Message(
            conversation_id=conversation.id,
            role="assistant",
            content=result["content"],
            sources=[s.model_dump() for s in sources] if sources else None,
            model_used=result["model"],
            tokens_used=result.get("tokens"),
            latency_ms=latency_ms,
        )
        db.add(assistant_msg)
        conversation.message_count += 2
        await db.flush()
        await db.refresh(assistant_msg)

        return MessageResponse(
            id=assistant_msg.id,
            conversation_id=conversation.id,
            role="assistant",
            content=result["content"],
            sources=sources,
            model_used=result["model"],
            tokens_used=result.get("tokens"),
            latency_ms=latency_ms,
            faithfulness_score=None,
            relevancy_score=None,
            created_at=assistant_msg.created_at,
        )


async def run_evaluation_background(
    message_id: int,
    question: str,
    answer: str,
    retrieved_chunks: list,
    latency_ms: float,
):
    """Run evaluation asynchronously in background."""
    from app.core.database import AsyncSessionLocal
    try:
        metrics = await evaluation_service.evaluate_response(
            question=question,
            answer=answer,
            retrieved_chunks=retrieved_chunks,
            latency_ms=latency_ms,
        )
        async with AsyncSessionLocal() as db:
            result = await db.execute(select(Message).where(Message.id == message_id))
            msg = result.scalar_one_or_none()
            if msg:
                msg.faithfulness_score = metrics.get("faithfulness_score")
                msg.relevancy_score = metrics.get("relevancy_score")
                msg.hallucination_score = metrics.get("hallucination_score")
                await db.commit()
    except Exception as e:
        logger.warning("Evaluation failed", error=str(e))
