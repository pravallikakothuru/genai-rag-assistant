"use client";
import { useEffect, useRef } from "react";
import { MessageBubble } from "./MessageBubble";
import { ChatInput } from "./ChatInput";
import { useChatStore } from "@/store/chatStore";
import { Message } from "@/types";
import { Brain, Sparkles } from "lucide-react";

export function ChatInterface() {
  const { messages, streamingMessage, isSending, sendMessage, activeConversation } = useChatStore();
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streamingMessage]);

  const handleSend = async (content: string, options?: { use_rag?: boolean }) => {
    await sendMessage(content, options);
  };

  const streamingMsg: Message | null = streamingMessage
    ? {
        id: -1,
        conversation_id: activeConversation?.id || 0,
        role: "assistant",
        content: streamingMessage.content || " ",
        created_at: new Date().toISOString(),
      }
    : null;

  return (
    <div className="flex flex-col h-full">
      {/* Messages Area */}
      <div className="flex-1 overflow-y-auto px-4 md:px-8 lg:px-16">
        {messages.length === 0 && !streamingMessage ? (
          <div className="flex flex-col items-center justify-center h-full text-center py-16">
            <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center mb-4">
              <Brain className="w-8 h-8 text-primary" />
            </div>
            <h2 className="text-2xl font-bold mb-2">How can I help you?</h2>
            <p className="text-muted-foreground max-w-md">
              Upload documents and ask questions. I&apos;ll search through your knowledge base to provide accurate, cited answers.
            </p>
            <div className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-3 max-w-xl w-full">
              {[
                "Summarize my uploaded documents",
                "What are the key findings?",
                "Compare different sections",
                "Explain technical concepts",
              ].map((suggestion) => (
                <button
                  key={suggestion}
                  onClick={() => handleSend(suggestion)}
                  className="flex items-center gap-2 p-3 rounded-xl border border-border hover:bg-muted text-left text-sm transition-colors"
                >
                  <Sparkles className="w-4 h-4 text-primary flex-shrink-0" />
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="max-w-4xl mx-auto py-4">
            {messages.map((msg) => (
              <MessageBubble key={msg.id} message={msg} />
            ))}
            {streamingMsg && (
              <MessageBubble message={streamingMsg} isStreaming={true} />
            )}
            <div ref={bottomRef} />
          </div>
        )}
      </div>

      {/* Input */}
      <div className="max-w-4xl w-full mx-auto px-4 md:px-0">
        <ChatInput
          onSend={handleSend}
          isSending={isSending}
        />
      </div>
    </div>
  );
}
