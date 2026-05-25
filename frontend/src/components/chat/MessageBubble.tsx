"use client";
import { useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { SyntaxHighlighter } from "react-syntax-highlighter";
import { oneDark } from "react-syntax-highlighter/dist/esm/styles/prism";
import { Bot, User, ChevronDown, ChevronUp, ExternalLink, Copy, Check } from "lucide-react";
import { Message, SourceCitation } from "@/types";
import { cn, formatRelativeTime } from "@/lib/utils";

interface MessageBubbleProps {
  message: Message;
  isStreaming?: boolean;
}

function SourceCard({ source, index }: { source: SourceCitation; index: number }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="source-card">
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full flex items-start justify-between gap-2 text-left"
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-medium text-primary bg-primary/10 px-1.5 py-0.5 rounded">
            {index + 1}
          </span>
          <span className="text-xs font-medium truncate">{source.document_title}</span>
          {source.page_number !== undefined && (
            <span className="text-xs text-muted-foreground">p.{source.page_number}</span>
          )}
          <span className="text-xs text-muted-foreground ml-auto">
            {(source.relevance_score * 100).toFixed(0)}%
          </span>
        </div>
        {expanded ? (
          <ChevronUp className="w-3.5 h-3.5 flex-shrink-0 text-muted-foreground" />
        ) : (
          <ChevronDown className="w-3.5 h-3.5 flex-shrink-0 text-muted-foreground" />
        )}
      </button>
      {expanded && (
        <p className="mt-2 text-xs text-muted-foreground leading-relaxed border-t border-border/50 pt-2">
          {source.chunk_content}
        </p>
      )}
    </div>
  );
}

export function MessageBubble({ message, isStreaming }: MessageBubbleProps) {
  const isUser = message.role === "user";
  const [copied, setCopied] = useState(false);

  const copyContent = async () => {
    await navigator.clipboard.writeText(message.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div
      className={cn(
        "group flex gap-3 py-4 message-enter",
        isUser && "flex-row-reverse"
      )}
    >
      {/* Avatar */}
      <div
        className={cn(
          "w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0",
          isUser
            ? "bg-primary text-primary-foreground"
            : "bg-muted border border-border"
        )}
      >
        {isUser ? (
          <User className="w-4 h-4" />
        ) : (
          <Bot className="w-4 h-4" />
        )}
      </div>

      {/* Content */}
      <div className={cn("flex-1 min-w-0 max-w-3xl", isUser && "flex flex-col items-end")}>
        <div
          className={cn(
            "relative rounded-2xl px-4 py-3 text-sm",
            isUser
              ? "bg-primary text-primary-foreground rounded-tr-sm"
              : "bg-muted rounded-tl-sm"
          )}
        >
          {isUser ? (
            <p className="whitespace-pre-wrap">{message.content}</p>
          ) : (
            <div className="prose prose-sm dark:prose-invert max-w-none">
              <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                components={{
                  code({ node, inline, className, children, ...props }: any) {
                    const match = /language-(\w+)/.exec(className || "");
                    return !inline && match ? (
                      <SyntaxHighlighter
                        style={oneDark as any}
                        language={match[1]}
                        PreTag="div"
                        className="rounded-lg !my-2"
                        {...props}
                      >
                        {String(children).replace(/\n$/, "")}
                      </SyntaxHighlighter>
                    ) : (
                      <code className={cn("bg-muted px-1 py-0.5 rounded text-xs", className)} {...props}>
                        {children}
                      </code>
                    );
                  },
                }}
              >
                {message.content}
              </ReactMarkdown>
              {isStreaming && (
                <span className="inline-block w-1 h-4 bg-foreground ml-0.5 animate-pulse" />
              )}
            </div>
          )}

          {/* Copy button for assistant messages */}
          {!isUser && !isStreaming && (
            <button
              onClick={copyContent}
              className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-border transition-all"
              title="Copy"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-green-500" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-muted-foreground" />
              )}
            </button>
          )}
        </div>

        {/* Sources */}
        {!isUser && message.sources && message.sources.length > 0 && (
          <div className="mt-3 w-full space-y-2">
            <p className="text-xs text-muted-foreground font-medium flex items-center gap-1">
              <ExternalLink className="w-3 h-3" />
              Sources ({message.sources.length})
            </p>
            {message.sources.map((source, i) => (
              <SourceCard key={i} source={source} index={i} />
            ))}
          </div>
        )}

        {/* Metadata */}
        <div className="flex items-center gap-3 mt-1 px-1">
          <span className="text-xs text-muted-foreground">
            {formatRelativeTime(message.created_at)}
          </span>
          {!isUser && message.latency_ms && (
            <span className="text-xs text-muted-foreground">
              {message.latency_ms.toFixed(0)}ms
            </span>
          )}
          {!isUser && message.faithfulness_score !== null && message.faithfulness_score !== undefined && (
            <span className="text-xs text-muted-foreground">
              Faith: {(message.faithfulness_score * 100).toFixed(0)}%
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
