"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Sidebar } from "@/components/layout/Sidebar";
import { Header } from "@/components/layout/Header";
import { ChatInterface } from "@/components/chat/ChatInterface";
import { useAuthStore } from "@/store/authStore";
import { useChatStore } from "@/store/chatStore";

export default function ChatPage() {
  const router = useRouter();
  const { isAuthenticated, fetchUser } = useAuthStore();
  const { loadConversations, createConversation } = useChatStore();

  useEffect(() => {
    const init = async () => {
      await fetchUser();
      if (!isAuthenticated) {
        router.push("/login");
        return;
      }
      await loadConversations();
    };
    init();
  }, []);

  if (!isAuthenticated) return null;

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      <Sidebar onNewChat={createConversation} />
      <main className="flex flex-col flex-1 min-w-0">
        <Header title="Chat" />
        <div className="flex-1 overflow-hidden">
          <ChatInterface />
        </div>
      </main>
    </div>
  );
}
