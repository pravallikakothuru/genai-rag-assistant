#!/bin/bash
# Pull required Ollama models
set -e

OLLAMA_HOST="${OLLAMA_HOST:-http://localhost:11434}"
MODEL="${1:-llama3}"
EMBED_MODEL="${2:-nomic-embed-text}"

echo "🤖 Setting up Ollama models..."
echo "   LLM: $MODEL"
echo "   Embedding: $EMBED_MODEL"

# Wait for Ollama
echo "⏳ Waiting for Ollama..."
until curl -sf "$OLLAMA_HOST/api/tags" > /dev/null 2>&1; do
    sleep 2
done
echo "✅ Ollama is ready"

# Pull models
echo "📥 Pulling $MODEL..."
curl -s -X POST "$OLLAMA_HOST/api/pull" -d "{\"name\":\"$MODEL\"}" | tail -c 100

echo ""
echo "📥 Pulling $EMBED_MODEL..."
curl -s -X POST "$OLLAMA_HOST/api/pull" -d "{\"name\":\"$EMBED_MODEL\"}" | tail -c 100

echo ""
echo "✅ Models ready!"
