"""LLM service for generating responses via Ollama."""
import time
from typing import List, Optional, AsyncGenerator, Dict, Any
import httpx
import json
import structlog
from tenacity import retry, stop_after_attempt, wait_exponential

from app.core.config import settings
from app.schemas.chat import SourceCitation

logger = structlog.get_logger()

SYSTEM_PROMPT = """You are a helpful AI assistant with access to a knowledge base.
When answering questions:
1. Use the provided context to give accurate, grounded answers
2. If the context doesn't contain enough information, say so clearly
3. Always cite your sources when using information from the context
4. Be concise but comprehensive
5. If asked about something not in the context, answer from your general knowledge but make it clear

Current date: {date}
"""

RAG_PROMPT_TEMPLATE = """Based on the following context, answer the user's question.

CONTEXT:
{context}

USER QUESTION: {question}

Instructions:
- Answer based primarily on the context provided
- If the context doesn't fully answer the question, supplement with general knowledge
- Be accurate and cite specific parts of the context when relevant
- If you're unsure, say so

ANSWER:"""


class LLMService:
    """Service for LLM interactions via Ollama."""

    def __init__(self):
        self.base_url = settings.OLLAMA_BASE_URL
        self.model = settings.OLLAMA_MODEL
        self.timeout = settings.OLLAMA_TIMEOUT

    def build_rag_prompt(
        self, question: str, retrieved_chunks: List[dict]
    ) -> str:
        """Build a RAG prompt with context."""
        if not retrieved_chunks:
            return question

        context_parts = []
        for i, chunk in enumerate(retrieved_chunks, 1):
            context_parts.append(
                f"[Source {i}: {chunk['title']}, Page {chunk.get('page', 'N/A')}]\n"
                f"{chunk['content']}"
            )

        context = "\n\n---\n\n".join(context_parts)
        return RAG_PROMPT_TEMPLATE.format(context=context, question=question)

    def build_messages(
        self,
        prompt: str,
        history: Optional[List[Dict[str, str]]] = None,
    ) -> List[Dict[str, str]]:
        """Build message history for chat."""
        from datetime import date
        messages = [
            {
                "role": "system",
                "content": SYSTEM_PROMPT.format(date=date.today().isoformat()),
            }
        ]

        # Add conversation history (last 10 messages)
        if history:
            messages.extend(history[-10:])

        messages.append({"role": "user", "content": prompt})
        return messages

    async def generate_stream(
        self,
        prompt: str,
        history: Optional[List[Dict[str, str]]] = None,
        temperature: float = 0.7,
    ) -> AsyncGenerator[str, None]:
        """Stream LLM response tokens."""
        messages = self.build_messages(prompt, history)

        start_time = time.time()
        async with httpx.AsyncClient(timeout=self.timeout) as client:
            async with client.stream(
                "POST",
                f"{self.base_url}/api/chat",
                json={
                    "model": self.model,
                    "messages": messages,
                    "stream": True,
                    "options": {
                        "temperature": temperature,
                        "num_predict": 2048,
                    },
                },
            ) as response:
                response.raise_for_status()
                async for line in response.aiter_lines():
                    if line:
                        try:
                            data = json.loads(line)
                            if "message" in data and "content" in data["message"]:
                                token = data["message"]["content"]
                                if token:
                                    yield token
                            if data.get("done"):
                                latency = (time.time() - start_time) * 1000
                                logger.info(
                                    "LLM generation complete",
                                    latency_ms=round(latency, 2),
                                    model=self.model,
                                )
                                break
                        except json.JSONDecodeError:
                            continue

    @retry(
        stop=stop_after_attempt(3),
        wait=wait_exponential(multiplier=1, min=2, max=10),
    )
    async def generate(
        self,
        prompt: str,
        history: Optional[List[Dict[str, str]]] = None,
        temperature: float = 0.7,
    ) -> Dict[str, Any]:
        """Generate a complete response (non-streaming)."""
        messages = self.build_messages(prompt, history)
        start_time = time.time()

        async with httpx.AsyncClient(timeout=self.timeout) as client:
            response = await client.post(
                f"{self.base_url}/api/chat",
                json={
                    "model": self.model,
                    "messages": messages,
                    "stream": False,
                    "options": {"temperature": temperature},
                },
            )
            response.raise_for_status()
            data = response.json()

        latency = (time.time() - start_time) * 1000
        content = data.get("message", {}).get("content", "")

        return {
            "content": content,
            "model": self.model,
            "tokens": data.get("eval_count", 0),
            "latency_ms": round(latency, 2),
        }

    async def generate_title(self, first_message: str) -> str:
        """Generate a conversation title from the first message."""
        prompt = f"Generate a short, descriptive title (max 50 chars) for a conversation that starts with: '{first_message[:200]}'. Return ONLY the title, nothing else."

        result = await self.generate(prompt, temperature=0.3)
        title = result["content"].strip().strip('"\'').strip()
        return title[:100] if title else "New Conversation"

    async def health_check(self) -> bool:
        """Check if Ollama service is available."""
        try:
            async with httpx.AsyncClient(timeout=10) as client:
                response = await client.get(f"{self.base_url}/api/tags")
                if response.status_code == 200:
                    models = response.json().get("models", [])
                    model_names = [m.get("name", "") for m in models]
                    logger.info("Ollama models available", models=model_names)
                    return True
            return False
        except Exception as e:
            logger.error("Ollama health check failed", error=str(e))
            return False


llm_service = LLMService()
