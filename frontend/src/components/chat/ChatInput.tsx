"use client";
import { useState, useRef, KeyboardEvent } from "react";
import { Send, Paperclip, StopCircle, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";

interface ChatInputProps {
  onSend: (message: string, options?: { use_rag?: boolean }) => Promise<void>;
  isDisabled?: boolean;
  isSending?: boolean;
  placeholder?: string;
}

export function ChatInput({
  onSend,
  isDisabled = false,
  isSending = false,
  placeholder = "Ask anything about your documents...",
}: ChatInputProps) {
  const [input, setInput] = useState("");
  const [useRag, setUseRag] = useState(true);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const handleSend = async () => {
    const trimmed = input.trim();
    if (!trimmed || isSending) return;
    setInput("");
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
    await onSend(trimmed, { use_rag: useRag });
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleInput = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInput(e.target.value);
    // Auto-resize
    const textarea = e.target;
    textarea.style.height = "auto";
    textarea.style.height = `${Math.min(textarea.scrollHeight, 200)}px`;
  };

  return (
    <div className="border-t border-border bg-background p-4">
      {/* Options bar */}
      <div className="flex items-center gap-3 mb-3">
        <button
          onClick={() => setUseRag(!useRag)}
          className={cn(
            "flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full font-medium transition-all",
            useRag
              ? "bg-primary/15 text-primary border border-primary/30"
              : "bg-muted text-muted-foreground border border-border hover:border-primary/30"
          )}
        >
          <Sparkles className="w-3.5 h-3.5" />
          {useRag ? "RAG Enabled" : "RAG Disabled"}
        </button>
        <span className="text-xs text-muted-foreground">
          {useRag ? "Searching your documents" : "General knowledge only"}
        </span>
      </div>

      {/* Input area */}
      <div className="flex items-end gap-3 bg-muted rounded-2xl px-4 py-3 border border-border focus-within:border-ring focus-within:ring-1 focus-within:ring-ring/30 transition-all">
        <textarea
          ref={textareaRef}
          value={input}
          onChange={handleInput}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          disabled={isDisabled}
          rows={1}
          className="flex-1 bg-transparent resize-none text-sm outline-none placeholder:text-muted-foreground max-h-48 min-h-[1.5rem]"
          style={{ height: "24px" }}
        />

        <div className="flex items-center gap-2 flex-shrink-0">
          <button
            onClick={handleSend}
            disabled={!input.trim() || isSending || isDisabled}
            className={cn(
              "flex items-center justify-center w-8 h-8 rounded-xl transition-all",
              input.trim() && !isSending
                ? "bg-primary text-primary-foreground hover:bg-primary/90 shadow-sm"
                : "bg-muted-foreground/20 text-muted-foreground cursor-not-allowed"
            )}
          >
            {isSending ? (
              <div className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin" />
            ) : (
              <Send className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      <p className="text-xs text-muted-foreground text-center mt-2">
        Press Enter to send · Shift+Enter for new line
      </p>
    </div>
  );
}
