"use client";
import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  Users,
  FileStack,
  MessageSquare,
  Activity,
  Server,
  RefreshCw,
  UserCheck,
  UserX,
  Trash2,
} from "lucide-react";
import { Sidebar } from "@/components/layout/Sidebar";
import { Header } from "@/components/layout/Header";
import { useAuthStore } from "@/store/authStore";
import { adminAPI } from "@/lib/api";
import { User, Document } from "@/types";
import { formatRelativeTime, formatBytes } from "@/lib/utils";
import { toast } from "sonner";

type SystemStats = {
  counts: {
    users: number;
    documents: number;
    conversations: number;
    messages: number;
    chunks: number;
  };
  services: {
    ollama: string;
    chromadb: string;
    embeddings: string;
  };
  vector_store: {
    total_vectors: number;
    collection_name: string;
  };
};

export default function AdminPage() {
  const router = useRouter();
  const { isAuthenticated, user, fetchUser } = useAuthStore();
  const [stats, setStats] = useState<SystemStats | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [documents, setDocuments] = useState<Document[]>([]);
  const [activeTab, setActiveTab] = useState<"overview" | "users" | "documents">("overview");
  const [isLoading, setIsLoading] = useState(true);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [statsRes, usersRes, docsRes] = await Promise.all([
        adminAPI.getSystemStats(),
        adminAPI.listUsers(),
        adminAPI.listAllDocuments(),
      ]);
      setStats(statsRes.data);
      setUsers(usersRes.data);
      setDocuments(docsRes.data.documents || []);
    } catch (err) {
      console.error("Failed to load admin data", err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const init = async () => {
      await fetchUser();
      if (!isAuthenticated) { router.push("/login"); return; }
      if (!user?.is_superuser) { router.push("/chat"); return; }
      await loadData();
    };
    init();
  }, []);

  const toggleUserActive = async (userId: number) => {
    try {
      const res = await adminAPI.toggleUserActive(userId);
      toast.success(res.data.message);
      await loadData();
    } catch {
      toast.error("Failed to update user");
    }
  };

  const deleteDocument = async (docId: number) => {
    if (!confirm("Delete this document?")) return;
    try {
      await adminAPI.deleteDocument(docId);
      toast.success("Document deleted");
      await loadData();
    } catch {
      toast.error("Failed to delete document");
    }
  };

  const ServiceBadge = ({ status }: { status: string }) => (
    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
      status === "healthy" ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"
    }`}>
      {status}
    </span>
  );

  if (!isAuthenticated || !user?.is_superuser) return null;

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      <Sidebar />
      <main className="flex flex-col flex-1 min-w-0">
        <Header title="Admin Dashboard" />
        <div className="flex-1 overflow-y-auto p-6">
          <div className="max-w-6xl mx-auto">
            {/* Tabs */}
            <div className="flex items-center justify-between mb-6">
              <div className="flex gap-1 bg-muted rounded-lg p-1">
                {(["overview", "users", "documents"] as const).map((tab) => (
                  <button
                    key={tab}
                    onClick={() => setActiveTab(tab)}
                    className={`px-4 py-2 rounded-md text-sm font-medium capitalize transition-all ${
                      activeTab === tab
                        ? "bg-background shadow-sm text-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>
              <button onClick={loadData} disabled={isLoading} className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
                <RefreshCw className={`w-4 h-4 ${isLoading ? "animate-spin" : ""}`} />
                Refresh
              </button>
            </div>

            {isLoading ? (
              <div className="flex justify-center py-12">
                <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin" />
              </div>
            ) : (
              <>
                {/* Overview Tab */}
                {activeTab === "overview" && stats && (
                  <div className="space-y-6">
                    {/* Count Stats */}
                    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
                      {[
                        { label: "Users", value: stats.counts.users, icon: Users },
                        { label: "Documents", value: stats.counts.documents, icon: FileStack },
                        { label: "Conversations", value: stats.counts.conversations, icon: MessageSquare },
                        { label: "Messages", value: stats.counts.messages, icon: Activity },
                        { label: "Chunks", value: stats.counts.chunks, icon: Server },
                      ].map((s) => (
                        <div key={s.label} className="bg-card border border-border rounded-xl p-4">
                          <s.icon className="w-5 h-5 text-primary mb-2" />
                          <p className="text-2xl font-bold">{s.value.toLocaleString()}</p>
                          <p className="text-xs text-muted-foreground">{s.label}</p>
                        </div>
                      ))}
                    </div>

                    {/* Services */}
                    <div className="bg-card border border-border rounded-xl p-5">
                      <h3 className="font-semibold mb-4 flex items-center gap-2">
                        <Server className="w-4 h-4" />
                        Service Health
                      </h3>
                      <div className="grid grid-cols-3 gap-4">
                        {Object.entries(stats.services).map(([name, status]) => (
                          <div key={name} className="flex items-center justify-between p-3 bg-muted rounded-lg">
                            <span className="text-sm font-medium capitalize">{name}</span>
                            <ServiceBadge status={status} />
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Vector Store */}
                    <div className="bg-card border border-border rounded-xl p-5">
                      <h3 className="font-semibold mb-4">Vector Store</h3>
                      <div className="grid grid-cols-2 gap-4 text-sm">
                        <div>
                          <p className="text-muted-foreground">Collection</p>
                          <p className="font-medium">{stats.vector_store.collection_name}</p>
                        </div>
                        <div>
                          <p className="text-muted-foreground">Total Vectors</p>
                          <p className="font-medium">{stats.vector_store.total_vectors?.toLocaleString()}</p>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Users Tab */}
                {activeTab === "users" && (
                  <div className="bg-card border border-border rounded-xl overflow-hidden">
                    <table className="w-full text-sm">
                      <thead className="bg-muted border-b border-border">
                        <tr>
                          <th className="text-left p-4 font-medium text-muted-foreground">User</th>
                          <th className="text-left p-4 font-medium text-muted-foreground">Status</th>
                          <th className="text-left p-4 font-medium text-muted-foreground">Role</th>
                          <th className="text-left p-4 font-medium text-muted-foreground">Joined</th>
                          <th className="text-right p-4 font-medium text-muted-foreground">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {users.map((u) => (
                          <tr key={u.id} className="hover:bg-muted/30">
                            <td className="p-4">
                              <div className="flex items-center gap-3">
                                <div className="w-8 h-8 rounded-full bg-primary/20 flex items-center justify-center text-primary font-medium">
                                  {u.username?.[0]?.toUpperCase()}
                                </div>
                                <div>
                                  <p className="font-medium">{u.username}</p>
                                  <p className="text-xs text-muted-foreground">{u.email}</p>
                                </div>
                              </div>
                            </td>
                            <td className="p-4">
                              <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${u.is_active ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"}`}>
                                {u.is_active ? "Active" : "Inactive"}
                              </span>
                            </td>
                            <td className="p-4">
                              <span className={`text-xs ${u.is_superuser ? "text-primary font-medium" : "text-muted-foreground"}`}>
                                {u.is_superuser ? "Admin" : "User"}
                              </span>
                            </td>
                            <td className="p-4 text-muted-foreground">{formatRelativeTime(u.created_at)}</td>
                            <td className="p-4">
                              <div className="flex justify-end gap-2">
                                <button
                                  onClick={() => toggleUserActive(u.id)}
                                  disabled={u.is_superuser}
                                  className="p-1.5 rounded hover:bg-muted disabled:opacity-30"
                                  title={u.is_active ? "Deactivate" : "Activate"}
                                >
                                  {u.is_active ? <UserX className="w-4 h-4 text-orange-500" /> : <UserCheck className="w-4 h-4 text-green-500" />}
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Documents Tab */}
                {activeTab === "documents" && (
                  <div className="bg-card border border-border rounded-xl overflow-hidden">
                    <table className="w-full text-sm">
                      <thead className="bg-muted border-b border-border">
                        <tr>
                          <th className="text-left p-4 font-medium text-muted-foreground">Document</th>
                          <th className="text-left p-4 font-medium text-muted-foreground">Status</th>
                          <th className="text-left p-4 font-medium text-muted-foreground">Size</th>
                          <th className="text-left p-4 font-medium text-muted-foreground">Chunks</th>
                          <th className="text-left p-4 font-medium text-muted-foreground">Uploaded</th>
                          <th className="text-right p-4 font-medium text-muted-foreground">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {documents.map((doc) => (
                          <tr key={doc.id} className="hover:bg-muted/30">
                            <td className="p-4">
                              <p className="font-medium truncate max-w-xs">{doc.title}</p>
                              <p className="text-xs text-muted-foreground">{doc.file_type.toUpperCase()}</p>
                            </td>
                            <td className="p-4">
                              <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                                doc.status === "indexed" ? "bg-green-100 text-green-700" :
                                doc.status === "failed" ? "bg-red-100 text-red-700" :
                                "bg-yellow-100 text-yellow-700"
                              }`}>{doc.status}</span>
                            </td>
                            <td className="p-4 text-muted-foreground">{formatBytes(doc.file_size)}</td>
                            <td className="p-4 text-muted-foreground">{doc.chunk_count}</td>
                            <td className="p-4 text-muted-foreground">{formatRelativeTime(doc.created_at)}</td>
                            <td className="p-4">
                              <div className="flex justify-end">
                                <button
                                  onClick={() => deleteDocument(doc.id)}
                                  className="p-1.5 rounded hover:bg-destructive/10 hover:text-destructive"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
