# GenAI RAG Assistant - Makefile
# Provides convenient commands for development and production

.PHONY: help setup start stop restart build clean test logs pull-models

SHELL := /bin/bash
DOCKER_COMPOSE := docker compose
OLLAMA_MODEL ?= llama3
EMBED_MODEL ?= nomic-embed-text

## ─────────────────────────────────────────────────────────
##  Help
## ─────────────────────────────────────────────────────────

help: ## Show this help
	@echo "╔══════════════════════════════════════════╗"
	@echo "║       GenAI RAG Assistant - Commands     ║"
	@echo "╚══════════════════════════════════════════╝"
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | \
	  awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-20s\033[0m %s\n", $$1, $$2}'

## ─────────────────────────────────────────────────────────
##  Setup
## ─────────────────────────────────────────────────────────

setup: ## Full first-time setup
	@echo "🚀 Setting up GenAI RAG Assistant..."
	@cp -n .env.example .env 2>/dev/null || echo ".env already exists"
	@echo "📦 Building Docker images..."
	@$(DOCKER_COMPOSE) build --no-cache
	@echo "⬆️  Starting services..."
	@$(DOCKER_COMPOSE) --profile cpu up -d postgres chromadb
	@echo "⏳ Waiting for services..."
	@sleep 15
	@echo "🤖 Pulling LLM models (this may take a while)..."
	@$(MAKE) pull-models
	@echo "✅ Setup complete! Run 'make start' to launch"

pull-models: ## Pull required Ollama models
	@echo "📥 Pulling $(OLLAMA_MODEL) model..."
	@$(DOCKER_COMPOSE) --profile cpu run --rm ollama-cpu ollama pull $(OLLAMA_MODEL)
	@echo "📥 Pulling $(EMBED_MODEL) embedding model..."
	@$(DOCKER_COMPOSE) --profile cpu run --rm ollama-cpu ollama pull $(EMBED_MODEL)
	@echo "✅ Models pulled successfully"

## ─────────────────────────────────────────────────────────
##  Application Lifecycle
## ─────────────────────────────────────────────────────────

start: ## Start all services (CPU mode)
	@echo "🚀 Starting GenAI RAG Assistant..."
	@$(DOCKER_COMPOSE) --profile cpu up -d
	@echo ""
	@echo "✅ Services started!"
	@echo "   Frontend:  http://localhost:3000"
	@echo "   Backend:   http://localhost:8000"
	@echo "   API Docs:  http://localhost:8000/api/v1/docs"
	@echo "   Ollama:    http://localhost:11434"

start-gpu: ## Start all services (GPU mode)
	@$(DOCKER_COMPOSE) --profile gpu up -d
	@echo "✅ GPU services started!"

stop: ## Stop all services
	@echo "🛑 Stopping services..."
	@$(DOCKER_COMPOSE) --profile cpu --profile gpu down
	@echo "✅ All services stopped"

restart: stop start ## Restart all services

build: ## Build/rebuild Docker images
	@echo "🔨 Building images..."
	@$(DOCKER_COMPOSE) build
	@echo "✅ Build complete"

rebuild: ## Force rebuild without cache
	@$(DOCKER_COMPOSE) build --no-cache

## ─────────────────────────────────────────────────────────
##  Development
## ─────────────────────────────────────────────────────────

dev-backend: ## Run backend in development mode
	@cd backend && pip install -r requirements.txt && \
	  uvicorn main:app --reload --host 0.0.0.0 --port 8000

dev-frontend: ## Run frontend in development mode
	@cd frontend && npm install && npm run dev

## ─────────────────────────────────────────────────────────
##  Testing
## ─────────────────────────────────────────────────────────

test: ## Run all tests
	@$(MAKE) test-backend
	@$(MAKE) test-frontend

test-backend: ## Run backend tests
	@echo "🧪 Running backend tests..."
	@cd backend && pip install -q -r requirements.txt && \
	  pytest tests/ -v --tb=short 2>&1 | head -100

test-frontend: ## Run frontend tests
	@echo "🧪 Running frontend tests..."
	@cd frontend && npm test

## ─────────────────────────────────────────────────────────
##  Database
## ─────────────────────────────────────────────────────────

db-shell: ## Open PostgreSQL shell
	@$(DOCKER_COMPOSE) exec postgres psql -U raguser -d ragdb

db-migrate: ## Run database migrations
	@$(DOCKER_COMPOSE) exec backend alembic upgrade head

## ─────────────────────────────────────────────────────────
##  Monitoring & Logs
## ─────────────────────────────────────────────────────────

logs: ## Show all service logs
	@$(DOCKER_COMPOSE) logs -f

logs-backend: ## Show backend logs
	@$(DOCKER_COMPOSE) logs -f backend

logs-frontend: ## Show frontend logs
	@$(DOCKER_COMPOSE) logs -f frontend

status: ## Show service status
	@$(DOCKER_COMPOSE) ps

health: ## Check service health
	@echo "Checking health..."
	@curl -s http://localhost:8000/api/v1/health/detailed | python3 -m json.tool

## ─────────────────────────────────────────────────────────
##  Cleanup
## ─────────────────────────────────────────────────────────

clean: ## Stop services and remove containers
	@$(DOCKER_COMPOSE) --profile cpu --profile gpu down --remove-orphans

clean-all: ## Remove everything including volumes
	@echo "⚠️  This will delete ALL data including databases!"
	@read -p "Are you sure? [y/N] " confirm && [ "$$confirm" = "y" ]
	@$(DOCKER_COMPOSE) --profile cpu --profile gpu down -v --remove-orphans
	@docker system prune -f

## ─────────────────────────────────────────────────────────
##  Seed Data
## ─────────────────────────────────────────────────────────

seed: ## Load sample data
	@echo "🌱 Loading sample data..."
	@cd backend && python scripts/seed_data.py
	@echo "✅ Sample data loaded"
