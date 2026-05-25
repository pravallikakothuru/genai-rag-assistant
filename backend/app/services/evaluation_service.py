"""RAG evaluation service: faithfulness, relevancy, hallucination detection."""
import re
import time
from typing import List, Optional, Dict, Any
import structlog

from app.services.llm_service import llm_service

logger = structlog.get_logger()


FAITHFULNESS_PROMPT = """Given the following context and answer, rate the faithfulness of the answer on a scale of 0 to 1.
Faithfulness measures whether the answer is grounded in the provided context.

CONTEXT:
{context}

ANSWER:
{answer}

Rate from 0.0 (completely unfaithful) to 1.0 (completely faithful).
Respond with ONLY a decimal number between 0 and 1."""


RELEVANCY_PROMPT = """Given the following question and answer, rate the relevancy of the answer on a scale of 0 to 1.
Relevancy measures whether the answer actually addresses the question asked.

QUESTION: {question}

ANSWER: {answer}

Rate from 0.0 (completely irrelevant) to 1.0 (perfectly relevant).
Respond with ONLY a decimal number between 0 and 1."""


HALLUCINATION_PROMPT = """Analyze whether the following answer contains hallucinations or fabricated information not supported by the context.

CONTEXT:
{context}

ANSWER:
{answer}

Provide a hallucination score from 0.0 (no hallucinations) to 1.0 (complete hallucination).
Respond with ONLY a decimal number between 0 and 1."""


class EvaluationService:
    """Service for evaluating RAG response quality."""

    def _extract_score(self, text: str) -> Optional[float]:
        """Extract a float score from LLM response."""
        text = text.strip()
        # Try direct float parse
        try:
            score = float(text)
            return max(0.0, min(1.0, score))
        except ValueError:
            pass

        # Try regex extraction
        matches = re.findall(r'\d+\.?\d*', text)
        if matches:
            try:
                score = float(matches[0])
                return max(0.0, min(1.0, score))
            except ValueError:
                pass

        return None

    async def evaluate_faithfulness(
        self, context: str, answer: str
    ) -> Optional[float]:
        """Evaluate if the answer is faithful to the context."""
        if not context or not answer:
            return None

        try:
            prompt = FAITHFULNESS_PROMPT.format(
                context=context[:3000], answer=answer[:2000]
            )
            result = await llm_service.generate(prompt, temperature=0.1)
            score = self._extract_score(result["content"])
            logger.debug("Faithfulness evaluated", score=score)
            return score
        except Exception as e:
            logger.warning("Faithfulness evaluation failed", error=str(e))
            return None

    async def evaluate_relevancy(
        self, question: str, answer: str
    ) -> Optional[float]:
        """Evaluate if the answer is relevant to the question."""
        if not question or not answer:
            return None

        try:
            prompt = RELEVANCY_PROMPT.format(
                question=question[:500], answer=answer[:2000]
            )
            result = await llm_service.generate(prompt, temperature=0.1)
            score = self._extract_score(result["content"])
            logger.debug("Relevancy evaluated", score=score)
            return score
        except Exception as e:
            logger.warning("Relevancy evaluation failed", error=str(e))
            return None

    async def evaluate_hallucination(
        self, context: str, answer: str
    ) -> Optional[float]:
        """Detect hallucinations in the answer."""
        if not context or not answer:
            return None

        try:
            prompt = HALLUCINATION_PROMPT.format(
                context=context[:3000], answer=answer[:2000]
            )
            result = await llm_service.generate(prompt, temperature=0.1)
            score = self._extract_score(result["content"])
            logger.debug("Hallucination evaluated", score=score)
            return score
        except Exception as e:
            logger.warning("Hallucination evaluation failed", error=str(e))
            return None

    async def evaluate_response(
        self,
        question: str,
        answer: str,
        retrieved_chunks: List[dict],
        latency_ms: float,
    ) -> Dict[str, Any]:
        """Run full evaluation suite on a RAG response."""
        context = "\n\n".join([c["content"] for c in retrieved_chunks])

        # Run evaluations concurrently
        import asyncio
        faithfulness, relevancy, hallucination = await asyncio.gather(
            self.evaluate_faithfulness(context, answer),
            self.evaluate_relevancy(question, answer),
            self.evaluate_hallucination(context, answer),
            return_exceptions=True,
        )

        # Handle exceptions from gather
        faithfulness = faithfulness if isinstance(faithfulness, (float, type(None))) else None
        relevancy = relevancy if isinstance(relevancy, (float, type(None))) else None
        hallucination = hallucination if isinstance(hallucination, (float, type(None))) else None

        return {
            "faithfulness_score": faithfulness,
            "relevancy_score": relevancy,
            "hallucination_score": hallucination,
            "latency_ms": latency_ms,
            "retrieval_count": len(retrieved_chunks),
        }

    def compute_retrieval_score(self, retrieved_chunks: List[dict]) -> Dict[str, float]:
        """Compute retrieval quality metrics."""
        if not retrieved_chunks:
            return {"avg_score": 0.0, "max_score": 0.0, "min_score": 0.0}

        scores = [c["relevance_score"] for c in retrieved_chunks]
        return {
            "avg_score": sum(scores) / len(scores),
            "max_score": max(scores),
            "min_score": min(scores),
        }


evaluation_service = EvaluationService()
