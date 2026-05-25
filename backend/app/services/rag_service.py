"""RAG pipeline service: document processing, indexing, and retrieval."""
import os
import uuid
import asyncio
from pathlib import Path
from typing import List, Optional, Tuple, AsyncGenerator
from datetime import datetime

import structlog
import chromadb
from chromadb.config import Settings as ChromaSettings
from langchain.text_splitter import RecursiveCharacterTextSplitter
from langchain_community.document_loaders import (
    PyPDFLoader,
    Docx2txtLoader,
    TextLoader,
)
from langchain.schema import Document as LangchainDocument
from tenacity import retry, stop_after_attempt, wait_exponential

from app.core.config import settings
from app.services.embedding_service import embedding_service

logger = structlog.get_logger()


class RAGService:
    """Complete RAG pipeline: ingest, index, retrieve, and generate."""

    def __init__(self):
        self.chroma_client = None
        self.collection = None
        self.text_splitter = RecursiveCharacterTextSplitter(
            chunk_size=settings.CHUNK_SIZE,
            chunk_overlap=settings.CHUNK_OVERLAP,
            length_function=len,
            separators=["\n\n", "\n", ". ", " ", ""],
        )

    async def initialize(self):
        """Initialize ChromaDB connection."""
        try:
            self.chroma_client = chromadb.HttpClient(
                host=settings.CHROMA_HOST,
                port=settings.CHROMA_PORT,
                settings=ChromaSettings(anonymized_telemetry=False),
            )
            self.collection = self.chroma_client.get_or_create_collection(
                name=settings.CHROMA_COLLECTION_NAME,
                metadata={"hnsw:space": "cosine"},
            )
            logger.info("ChromaDB initialized", collection=settings.CHROMA_COLLECTION_NAME)
        except Exception as e:
            logger.error("ChromaDB initialization failed", error=str(e))
            raise

    async def load_document(self, file_path: str, file_type: str) -> List[LangchainDocument]:
        """Load document from file path."""
        loaders = {
            "pdf": PyPDFLoader,
            "docx": Docx2txtLoader,
            "txt": TextLoader,
            "md": TextLoader,
        }

        loader_class = loaders.get(file_type.lower())
        if not loader_class:
            raise ValueError(f"Unsupported file type: {file_type}")

        loop = asyncio.get_event_loop()
        loader = loader_class(file_path)
        documents = await loop.run_in_executor(None, loader.load)
        logger.info("Document loaded", file_path=file_path, pages=len(documents))
        return documents

    async def chunk_document(
        self, documents: List[LangchainDocument]
    ) -> List[LangchainDocument]:
        """Split documents into chunks."""
        loop = asyncio.get_event_loop()
        chunks = await loop.run_in_executor(
            None, self.text_splitter.split_documents, documents
        )
        logger.info("Document chunked", chunk_count=len(chunks))
        return chunks

    async def index_document(
        self,
        document_id: int,
        file_path: str,
        file_type: str,
        title: str,
        owner_id: int,
    ) -> Tuple[int, List[dict]]:
        """Full pipeline: load, chunk, embed, and store in ChromaDB."""
        # Load
        docs = await self.load_document(file_path, file_type)

        # Chunk
        chunks = await self.chunk_document(docs)

        if not chunks:
            raise ValueError("No content extracted from document")

        # Prepare texts and metadata
        texts = [chunk.page_content for chunk in chunks]
        chunk_metadata_list = []

        for i, chunk in enumerate(chunks):
            meta = {
                "document_id": str(document_id),
                "owner_id": str(owner_id),
                "title": title,
                "chunk_index": i,
                "file_type": file_type,
                "page": str(chunk.metadata.get("page", 0)),
                "source": file_path,
            }
            chunk_metadata_list.append(meta)

        # Generate embeddings
        embeddings = await embedding_service.embed_batch(texts)

        # Store in ChromaDB
        vector_ids = [
            f"doc_{document_id}_chunk_{i}" for i in range(len(chunks))
        ]

        self.collection.add(
            ids=vector_ids,
            embeddings=embeddings,
            documents=texts,
            metadatas=chunk_metadata_list,
        )

        logger.info(
            "Document indexed",
            document_id=document_id,
            chunk_count=len(chunks),
        )

        # Return chunk metadata for DB storage
        chunk_records = [
            {
                "chunk_index": i,
                "content": texts[i],
                "vector_id": vector_ids[i],
                "token_count": len(texts[i].split()),
                "chunk_metadata": chunk_metadata_list[i],
            }
            for i in range(len(chunks))
        ]

        return len(chunks), chunk_records

    @retry(
        stop=stop_after_attempt(3),
        wait=wait_exponential(multiplier=1, min=1, max=5),
    )
    async def retrieve(
        self,
        query: str,
        top_k: int = None,
        filter_owner_id: Optional[int] = None,
        filter_document_ids: Optional[List[int]] = None,
    ) -> List[dict]:
        """Retrieve relevant chunks for a query."""
        if top_k is None:
            top_k = settings.RETRIEVAL_TOP_K

        # Generate query embedding
        query_embedding = await embedding_service.embed_text(query)

        # Build filter
        where_filter = None
        if filter_owner_id is not None:
            where_filter = {"owner_id": str(filter_owner_id)}

        # Query ChromaDB
        results = self.collection.query(
            query_embeddings=[query_embedding],
            n_results=min(top_k, self.collection.count() or top_k),
            where=where_filter,
            include=["documents", "metadatas", "distances"],
        )

        # Format results
        retrieved_chunks = []
        if results["ids"] and results["ids"][0]:
            for i, chunk_id in enumerate(results["ids"][0]):
                doc_text = results["documents"][0][i]
                metadata = results["metadatas"][0][i]
                distance = results["distances"][0][i]

                # Filter by document IDs if specified
                doc_id = int(metadata.get("document_id", 0))
                if filter_document_ids and doc_id not in filter_document_ids:
                    continue

                similarity_score = 1 - distance  # Convert distance to similarity

                retrieved_chunks.append({
                    "document_id": doc_id,
                    "chunk_index": int(metadata.get("chunk_index", 0)),
                    "content": doc_text,
                    "metadata": metadata,
                    "relevance_score": float(similarity_score),
                    "title": metadata.get("title", "Unknown"),
                    "page": int(metadata.get("page", 0)),
                })

        logger.info("Retrieved chunks", query_length=len(query), chunk_count=len(retrieved_chunks))
        return retrieved_chunks

    async def delete_document_vectors(self, document_id: int) -> None:
        """Delete all vectors for a document."""
        # Get all IDs for this document
        results = self.collection.get(
            where={"document_id": str(document_id)},
            include=["documents"],
        )

        if results["ids"]:
            self.collection.delete(ids=results["ids"])
            logger.info("Vectors deleted", document_id=document_id, count=len(results["ids"]))

    async def get_collection_stats(self) -> dict:
        """Get ChromaDB collection statistics."""
        count = self.collection.count()
        return {
            "total_vectors": count,
            "collection_name": settings.CHROMA_COLLECTION_NAME,
        }

    async def health_check(self) -> bool:
        """Check ChromaDB health."""
        try:
            self.chroma_client.heartbeat()
            return True
        except Exception as e:
            logger.error("ChromaDB health check failed", error=str(e))
            return False


rag_service = RAGService()
