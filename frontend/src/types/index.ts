// ============================================================
// Auth Types
// ============================================================
export interface User {
  id: number;
  email: string;
  username: string;
  full_name?: string;
  is_active: boolean;
  is_superuser: boolean;
  avatar_url?: string;
  created_at: string;
  last_login?: string;
}

export interface Token {
  access_token: string;
  refresh_token: string;
  token_type: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface RegisterRequest {
  email: string;
  username: string;
  password: string;
  full_name?: string;
}

// ============================================================
// Document Types
// ============================================================
export type DocumentStatus = "pending" | "processing" | "indexed" | "failed";

export interface Document {
  id: number;
  title: string;
  filename: string;
  file_type: string;
  file_size: number;
  status: DocumentStatus;
  chunk_count: number;
  page_count?: number;
  word_count?: number;
  language?: string;
  error_message?: string;
  embedding_model?: string;
  owner_id: number;
  created_at: string;
  updated_at: string;
  indexed_at?: string;
}

export interface DocumentStats {
  total_documents: number;
  total_chunks: number;
  indexed_documents: number;
  failed_documents: number;
  processing_documents: number;
  total_size_bytes: number;
}

// ============================================================
// Chat Types
// ============================================================
export interface SourceCitation {
  document_id: number;
  document_title: string;
  chunk_content: string;
  chunk_index: number;
  relevance_score: number;
  page_number?: number;
}

export interface Message {
  id: number;
  conversation_id: number;
  role: "user" | "assistant" | "system";
  content: string;
  sources?: SourceCitation[];
  model_used?: string;
  tokens_used?: number;
  latency_ms?: number;
  faithfulness_score?: number;
  relevancy_score?: number;
  created_at: string;
}

export interface Conversation {
  id: number;
  title: string;
  user_id: number;
  is_active: boolean;
  model_used?: string;
  message_count: number;
  total_tokens: number;
  created_at: string;
  updated_at: string;
  messages?: Message[];
}

export interface ChatRequest {
  message: string;
  conversation_id?: number;
  stream?: boolean;
  use_rag?: boolean;
  top_k?: number;
  temperature?: number;
}

export interface StreamChunk {
  type: "token" | "sources" | "done" | "error";
  content?: string;
  sources?: SourceCitation[];
  message_id?: number;
  conversation_id?: number;
  error?: string;
}

// ============================================================
// API Response Types
// ============================================================
export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}

export interface ApiError {
  detail: string;
  status_code?: number;
}

// ============================================================
// UI State Types
// ============================================================
export interface UploadProgress {
  file: File;
  progress: number;
  status: "uploading" | "processing" | "done" | "error";
  error?: string;
  document_id?: number;
}
