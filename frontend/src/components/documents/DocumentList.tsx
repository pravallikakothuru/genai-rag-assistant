"use client";
import { useState } from "react";
import {
  FileText,
  Trash2,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  CheckCircle2,
  Clock,
  Loader2,
} from "lucide-react";
import { Document } from "@/types";
import { documentsAPI } from "@/lib/api";
import { cn, formatBytes, formatRelativeTime, getFileIcon, getStatusColor } from "@/lib/utils";
import { toast } from "sonner";

interface DocumentListProps {
  documents: Document[];
  onRefresh?: () => void;
}

export function DocumentList({ documents, onRefresh }: DocumentListProps) {
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [loadingId, setLoadingId] = useState<number | null>(null);

  const handleDelete = async (doc: Document) => {
    if (!confirm(`Delete "${doc.title}"? This cannot be undone.`)) return;
    setLoadingId(doc.id);
    try {
      await documentsAPI.delete(doc.id);
      toast.success("Document deleted");
      onRefresh?.();
    } catch {
      toast.error("Failed to delete document");
    } finally {
      setLoadingId(null);
    }
  };

  const handleReindex = async (doc: Document) => {
    setLoadingId(doc.id);
    try {
      await documentsAPI.reindex(doc.id);
      toast.success("Document queued for re-indexing");
      onRefresh?.();
    } catch {
      toast.error("Failed to re-index document");
    } finally {
      setLoadingId(null);
    }
  };

  const StatusIcon = ({ status }: { status: string }) => {
    switch (status) {
      case "indexed": return <CheckCircle2 className="w-4 h-4 text-green-500" />;
      case "failed": return <AlertCircle className="w-4 h-4 text-red-500" />;
      case "processing": return <Loader2 className="w-4 h-4 text-blue-500 animate-spin" />;
      default: return <Clock className="w-4 h-4 text-yellow-500" />;
    }
  };

  if (documents.length === 0) {
    return (
      <div className="text-center py-12 text-muted-foreground">
        <FileText className="w-12 h-12 mx-auto mb-3 opacity-30" />
        <p className="font-medium">No documents uploaded yet</p>
        <p className="text-sm mt-1">Upload PDF, DOCX, or TXT files to get started</p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {documents.map((doc) => (
        <div key={doc.id} className="border border-border rounded-xl bg-card overflow-hidden">
          {/* Main row */}
          <div className="flex items-center gap-3 p-4">
            <span className="text-2xl">{getFileIcon(doc.file_type)}</span>

            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-medium text-sm truncate">{doc.title}</span>
                <span className={cn("text-xs px-2 py-0.5 rounded-full font-medium", getStatusColor(doc.status))}>
                  {doc.status}
                </span>
              </div>
              <div className="flex items-center gap-3 mt-0.5 text-xs text-muted-foreground">
                <span>{doc.filename}</span>
                <span>•</span>
                <span>{formatBytes(doc.file_size)}</span>
                {doc.chunk_count > 0 && (
                  <>
                    <span>•</span>
                    <span>{doc.chunk_count} chunks</span>
                  </>
                )}
                <span>•</span>
                <span>{formatRelativeTime(doc.created_at)}</span>
              </div>
            </div>

            <div className="flex items-center gap-1 flex-shrink-0">
              <StatusIcon status={doc.status} />

              <button
                onClick={() => handleReindex(doc)}
                disabled={loadingId === doc.id || doc.status === "processing"}
                className="p-2 rounded-lg hover:bg-muted disabled:opacity-40 transition-colors"
                title="Re-index"
              >
                {loadingId === doc.id ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <RefreshCw className="w-4 h-4 text-muted-foreground" />
                )}
              </button>

              <button
                onClick={() => handleDelete(doc)}
                disabled={loadingId === doc.id}
                className="p-2 rounded-lg hover:bg-destructive/10 hover:text-destructive disabled:opacity-40 transition-colors"
                title="Delete"
              >
                <Trash2 className="w-4 h-4" />
              </button>

              <button
                onClick={() => setExpandedId(expandedId === doc.id ? null : doc.id)}
                className="p-2 rounded-lg hover:bg-muted transition-colors"
              >
                {expandedId === doc.id ? (
                  <ChevronUp className="w-4 h-4 text-muted-foreground" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-muted-foreground" />
                )}
              </button>
            </div>
          </div>

          {/* Expanded details */}
          {expandedId === doc.id && (
            <div className="px-4 pb-4 border-t border-border bg-muted/30">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 pt-3 text-sm">
                <div>
                  <p className="text-xs text-muted-foreground uppercase font-medium">Type</p>
                  <p>{doc.file_type.toUpperCase()}</p>
                </div>
                {doc.page_count && (
                  <div>
                    <p className="text-xs text-muted-foreground uppercase font-medium">Pages</p>
                    <p>{doc.page_count}</p>
                  </div>
                )}
                {doc.word_count && (
                  <div>
                    <p className="text-xs text-muted-foreground uppercase font-medium">Words</p>
                    <p>{doc.word_count.toLocaleString()}</p>
                  </div>
                )}
                {doc.embedding_model && (
                  <div>
                    <p className="text-xs text-muted-foreground uppercase font-medium">Embedding</p>
                    <p className="truncate">{doc.embedding_model}</p>
                  </div>
                )}
                {doc.indexed_at && (
                  <div>
                    <p className="text-xs text-muted-foreground uppercase font-medium">Indexed</p>
                    <p>{formatRelativeTime(doc.indexed_at)}</p>
                  </div>
                )}
              </div>
              {doc.error_message && (
                <div className="mt-3 p-2 bg-destructive/10 rounded-lg text-xs text-destructive">
                  Error: {doc.error_message}
                </div>
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
