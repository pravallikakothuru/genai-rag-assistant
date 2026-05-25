-- PostgreSQL initialization script
-- Creates extensions for the RAG assistant

-- UUID support
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Full-text search support
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- JSON query support
CREATE EXTENSION IF NOT EXISTS "btree_gin";

-- Create indexes for full-text search (will be applied after tables are created by SQLAlchemy)
-- These are applied after migrations via application startup
