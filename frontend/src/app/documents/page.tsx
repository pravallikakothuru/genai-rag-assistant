"use client";
import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw, BarChart3, FileStack, Boxes, AlertTriangle } from "lucide-react";
import { Sidebar } from "@/components/layout/Sidebar";
import { Header } from "@/components/layout/Header";
import { FileUpload } from "@/components/documents/FileUpload";
import { DocumentList } from "@/components/documents/DocumentList";
import { useAuthStore } from "@/store/authStore";
import { documentsAPI } from "@/lib/api";
import { Document, DocumentStats } from "@/types";
import { formatBytes } from "@/lib/utils";

export default function DocumentsPage() {
  const router = useRouter();
  const { isAuthenticated, fetchUser } = useAuthStore();
  const [documents, setDocuments] = useState<Document[]>([]);
  const [stats, setStats] = useState<DocumentStats | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<"upload" | "list">("list");

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [docsRes, statsRes] = await Promise.all([
        documentsAPI.list(),
        documentsAPI.getStats(),
      ]);
      setDocuments(docsRes.data.documents || []);
      setStats(statsRes.data);
    } catch (err) {
      console.error("Failed to load documents", err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const init = async () => {
      await fetchUser();
      if (!isAuthenticated) {
        router.push("/login");
        return;
      }
      await loadData();
    };
    init();
  }, []);

  if (!isAuthenticated) return null;

  const statCards = stats
    ? [
        { label: "Total Documents", value: stats.total_documents, icon: FileStack, color: "text-blue-500" },
        { label: "Indexed", value: stats.indexed_documents, icon: Boxes, color: "text-green-500" },
        { label: "Failed", value: stats.failed_documents, icon: AlertTriangle, color: "text-red-500" },
        { label: "Total Size", value: formatBytes(stats.total_size_bytes), icon: BarChart3, color: "text-purple-500" },
      ]
    : [];

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      <Sidebar />
      <main className="flex flex-col flex-1 min-w-0">
        <Header title="Documents" />
        <div className="flex-1 overflow-y-auto p-6">
          <div className="max-w-5xl mx-auto">
            {/* Stats */}
            {stats && (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
                {statCards.map((card) => (
                  <div key={card.label} className="bg-card border border-border rounded-xl p-4">
                    <div className="flex items-center gap-2 mb-1">
                      <card.icon className={`w-4 h-4 ${card.color}`} />
                      <span className="text-xs text-muted-foreground">{card.label}</span>
                    </div>
                    <p className="text-2xl font-bold">{card.value}</p>
                  </div>
                ))}
              </div>
            )}

            {/* Tabs */}
            <div className="flex items-center justify-between mb-4">
              <div className="flex gap-1 bg-muted rounded-lg p-1">
                <button
                  onClick={() => setActiveTab("list")}
                  className={`px-4 py-2 rounded-md text-sm font-medium transition-all ${
                    activeTab === "list"
                      ? "bg-background shadow-sm text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  My Documents ({documents.length})
                </button>
                <button
                  onClick={() => setActiveTab("upload")}
                  className={`px-4 py-2 rounded-md text-sm font-medium transition-all ${
                    activeTab === "upload"
                      ? "bg-background shadow-sm text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Upload
                </button>
              </div>

              <button
                onClick={loadData}
                disabled={isLoading}
                className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
              >
                <RefreshCw className={`w-4 h-4 ${isLoading ? "animate-spin" : ""}`} />
                Refresh
              </button>
            </div>

            {/* Content */}
            {activeTab === "upload" ? (
              <FileUpload onUploadComplete={() => { loadData(); setActiveTab("list"); }} />
            ) : isLoading ? (
              <div className="flex justify-center py-12">
                <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin" />
              </div>
            ) : (
              <DocumentList documents={documents} onRefresh={loadData} />
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
