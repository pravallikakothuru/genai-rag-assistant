/**
 * Zustand store for chat state management.
 */
import { create } from "zustand";
import { Message, Conversation, SourceCitation } from "@/types";
import { chatAPI } from "@/lib/api";

interface StreamingMessage {
  content: string;
  isStreaming: boolean;
}

interface ChatState {
  conversations: Conversation[];
  activeConversation: Conversation | null;
  messages: Message[];
  streamingMessage: StreamingMessage | null;
  isLoading: boolean;
  isSending: boolean;
  error: string | null;

  // Actions
  loadConversations: () => Promise<void>;
  selectConversation: (id: number) => Promise<void>;
  createConversation: () => Promise<Conversation>;
  deleteConversation: (id: number) => Promise<void>;
  sendMessage: (
    content: string,
    options?: { use_rag?: boolean; top_k?: number }
  ) => Promise<void>;
  clearError: () => void;
}

export const useChatStore = create<ChatState>((set, get) => ({
  conversations: [],
  activeConversation: null,
  messages: [],
  streamingMessage: null,
  isLoading: false,
  isSending: false,
  error: null,

  loadConversations: async () => {
    set({ isLoading: true });
    try {
      const response = await chatAPI.listConversations();
      set({ conversations: response.data.conversations, isLoading: false });
    } catch (error: any) {
      set({ error: "Failed to load conversations", isLoading: false });
    }
  },

  selectConversation: async (id: number) => {
    set({ isLoading: true });
    try {
      const response = await chatAPI.getConversation(id);
      const conversation = response.data;
      set({
        activeConversation: conversation,
        messages: conversation.messages || [],
        isLoading: false,
      });
    } catch (error: any) {
      set({ error: "Failed to load conversation", isLoading: false });
    }
  },

  createConversation: async () => {
    const response = await chatAPI.createConversation();
    const conversation = response.data;
    set((state) => ({
      conversations: [conversation, ...state.conversations],
      activeConversation: conversation,
      messages: [],
    }));
    return conversation;
  },

  deleteConversation: async (id: number) => {
    await chatAPI.deleteConversation(id);
    set((state) => {
      const newConversations = state.conversations.filter((c) => c.id !== id);
      return {
        conversations: newConversations,
        activeConversation:
          state.activeConversation?.id === id
            ? newConversations[0] || null
            : state.activeConversation,
        messages:
          state.activeConversation?.id === id ? [] : state.messages,
      };
    });
  },

  sendMessage: async (content: string, options = {}) => {
    const { activeConversation, messages } = get();
    set({ isSending: true, error: null });

    // Optimistically add user message
    const tempUserMsg: Message = {
      id: Date.now(),
      conversation_id: activeConversation?.id || 0,
      role: "user",
      content,
      created_at: new Date().toISOString(),
    };

    set((state) => ({
      messages: [...state.messages, tempUserMsg],
    }));

    try {
      let conversationId = activeConversation?.id;

      // Start streaming
      set({
        streamingMessage: { content: "", isStreaming: true },
      });

      let fullContent = "";
      let sources: SourceCitation[] = [];
      let messageId: number | undefined;
      let newConvId: number | undefined;

      const stream = chatAPI.sendMessageStream({
        message: content,
        conversation_id: conversationId,
        use_rag: options.use_rag ?? true,
        top_k: options.top_k,
      });

      for await (const chunk of stream) {
        if (chunk.type === "token") {
          fullContent += chunk.content || "";
          set({ streamingMessage: { content: fullContent, isStreaming: true } });
        } else if (chunk.type === "sources") {
          sources = chunk.sources || [];
        } else if (chunk.type === "done") {
          messageId = chunk.message_id;
          newConvId = chunk.conversation_id;
        } else if (chunk.type === "error") {
          throw new Error(chunk.error || "Stream error");
        }
      }

      // Add completed assistant message
      const assistantMsg: Message = {
        id: messageId || Date.now() + 1,
        conversation_id: newConvId || conversationId || 0,
        role: "assistant",
        content: fullContent,
        sources: sources.length > 0 ? sources : undefined,
        model_used: "llama3",
        created_at: new Date().toISOString(),
      };

      set((state) => {
        // Update conversation ID in user message if new conversation
        const updatedMessages = state.messages.map((m) =>
          m.id === tempUserMsg.id
            ? { ...m, conversation_id: newConvId || conversationId || 0 }
            : m
        );
        return {
          messages: [...updatedMessages, assistantMsg],
          streamingMessage: null,
          isSending: false,
        };
      });

      // Update or set active conversation
      if (newConvId && !conversationId) {
        const convResponse = await chatAPI.getConversation(newConvId);
        set((state) => ({
          activeConversation: convResponse.data,
          conversations: [convResponse.data, ...state.conversations],
        }));
      } else if (conversationId) {
        // Refresh conversation title if it was updated
        set((state) => ({
          conversations: state.conversations.map((c) =>
            c.id === conversationId
              ? { ...c, message_count: c.message_count + 2 }
              : c
          ),
        }));
      }
    } catch (error: any) {
      set((state) => ({
        messages: state.messages.filter((m) => m.id !== tempUserMsg.id),
        streamingMessage: null,
        isSending: false,
        error: error.message || "Failed to send message",
      }));
    }
  },

  clearError: () => set({ error: null }),
}));
