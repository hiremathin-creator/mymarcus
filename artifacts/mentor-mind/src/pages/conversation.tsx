import { useState, useRef, useEffect } from "react";
import { useParams, useSearch } from "wouter";
import { Link } from "wouter";
import { posthog } from "@/lib/posthog";
import { useGetConversation, getGetConversationQueryKey, Message } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Send, Loader2, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { motion, AnimatePresence } from "framer-motion";

function renderContent(content: string) {
  return content.split("\n").map((line, i) => (
    <p key={i} className="min-h-[1em] mb-2 last:mb-0 whitespace-pre-wrap">{line}</p>
  ));
}

export default function Conversation() {
  const params = useParams();
  const search = useSearch();
  const conversationId = Number(params.id);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const scrollRef = useRef<HTMLDivElement>(null);
  const hasSentInitial = useRef(false);

  const [input, setInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingContent, setStreamingContent] = useState("");
  const [streamingSources, setStreamingSources] = useState<any[]>([]);

  const { data: conversation, isLoading } = useGetConversation(conversationId, {
    query: { enabled: !!conversationId, queryKey: getGetConversationQueryKey(conversationId) }
  });

  const scrollToBottom = () => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  };

  useEffect(() => {
    scrollToBottom();
  }, [conversation?.messages, streamingContent]);

  const handleSend = async (overrideContent?: string) => {
    const userMessage = (overrideContent ?? input).trim();
    if (!userMessage || isStreaming) return;

    if (!overrideContent) {
      setInput("");
      posthog.capture("question_asked", { conversation_id: conversationId });
    }
    setIsStreaming(true);
    setStreamingContent("");
    setStreamingSources([]);

    queryClient.setQueryData(getGetConversationQueryKey(conversationId), (old: any) => {
      if (!old) return old;
      return {
        ...old,
        messages: [
          ...old.messages,
          { id: Date.now(), role: "user", content: userMessage, sources: [], createdAt: new Date().toISOString() }
        ]
      };
    });

    try {
      const response = await fetch(`/api/conversations/${conversationId}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: userMessage }),
      });

      if (!response.ok) throw new Error("Failed to send message");

      const reader = response.body!.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          if (line.startsWith("data: ")) {
            try {
              const data = JSON.parse(line.slice(6));
              if (data.done) {
                queryClient.invalidateQueries({ queryKey: getGetConversationQueryKey(conversationId) });
                break;
              }
              if (data.content) setStreamingContent(prev => prev + data.content);
              if (data.sources && Array.isArray(data.sources)) setStreamingSources(data.sources);
            } catch { }
          }
        }
      }
    } catch {
      toast({
        variant: "destructive",
        title: "Error",
        description: "Failed to get a response. Please try again.",
      });
    } finally {
      setIsStreaming(false);
      setStreamingContent("");
      setStreamingSources([]);
    }
  };

  useEffect(() => {
    if (!conversation || hasSentInitial.current) return;
    const searchParams = new URLSearchParams(search);
    const initialQ = searchParams.get("q");
    if (initialQ && conversation.messages.length === 0) {
      hasSentInitial.current = true;
      handleSend(initialQ);
    }
  }, [conversation, search]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  if (isLoading) {
    return <div className="flex h-[80vh] items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div>;
  }

  if (!conversation) {
    return <div className="text-center py-20 font-serif text-muted-foreground">Session not found.</div>;
  }

  const { messages } = conversation;

  return (
    <div className="flex flex-col h-[calc(100dvh-57px)]">
      {/* Header */}
      <div className="flex items-center gap-3 px-4 h-12 border-b border-border/40 bg-card/30 backdrop-blur-sm shrink-0">
        <Link href="/" className="text-muted-foreground hover:text-foreground transition-colors p-1.5 rounded hover:bg-accent">
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <p className="text-sm font-serif text-foreground truncate flex-1 opacity-80">
          {conversation.title}
        </p>
      </div>

      {/* Chat Area */}
      <div
        className="flex-1 overflow-y-auto p-4 md:p-8 scroll-smooth"
        ref={scrollRef}
      >
        {messages.length === 0 && !isStreaming ? (
          <div className="h-full flex flex-col items-center justify-center text-center opacity-40 space-y-3">
            <div className="h-12 w-12 rounded-full bg-primary/10 border border-primary/20 flex items-center justify-center">
              <span className="font-serif text-lg text-primary font-bold">M</span>
            </div>
            <p className="font-sans text-sm text-muted-foreground">Preparing your answer…</p>
          </div>
        ) : (
          <div className="max-w-3xl mx-auto space-y-6 pb-4">
            {messages.map((msg: Message) => (
              <motion.div
                key={msg.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className={`flex gap-3 ${msg.role === "user" ? "justify-end" : "justify-start"}`}
              >
                {msg.role === "assistant" && (
                  <div className="h-7 w-7 rounded-full bg-primary/10 border border-primary/20 flex items-center justify-center shrink-0 mt-0.5">
                    <span className="font-serif text-xs text-primary font-bold">M</span>
                  </div>
                )}

                <div className={`max-w-[85%] space-y-2 ${msg.role === "user" ? "items-end" : "items-start"}`}>
                  <div className={`p-4 rounded-xl font-sans text-sm leading-relaxed ${
                    msg.role === "user"
                      ? "bg-primary/10 border border-primary/20 text-foreground rounded-tr-sm"
                      : "bg-card/60 border border-border/40 text-foreground rounded-tl-sm"
                  }`}>
                    {renderContent(msg.content)}
                  </div>

                  {msg.role === "assistant" && msg.sources && msg.sources.length > 0 && (
                    <SourcesAccordion sources={msg.sources} />
                  )}
                </div>
              </motion.div>
            ))}

            {isStreaming && (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex gap-3 justify-start"
              >
                <div className="h-7 w-7 rounded-full bg-primary/10 border border-primary/20 flex items-center justify-center shrink-0 mt-0.5">
                  <span className="font-serif text-xs text-primary font-bold">M</span>
                </div>

                <div className="max-w-[85%] space-y-2 items-start">
                  <div className="p-4 rounded-xl rounded-tl-sm font-sans text-sm leading-relaxed bg-card/60 border border-border/40 text-foreground">
                    {streamingContent ? (
                      renderContent(streamingContent)
                    ) : (
                      <div className="flex space-x-1 h-5 items-center">
                        <div className="w-1.5 h-1.5 rounded-full bg-primary/60 animate-bounce" style={{ animationDelay: "0ms" }} />
                        <div className="w-1.5 h-1.5 rounded-full bg-primary/60 animate-bounce" style={{ animationDelay: "150ms" }} />
                        <div className="w-1.5 h-1.5 rounded-full bg-primary/60 animate-bounce" style={{ animationDelay: "300ms" }} />
                      </div>
                    )}
                  </div>
                  {streamingSources.length > 0 && <SourcesAccordion sources={streamingSources} />}
                </div>
              </motion.div>
            )}
          </div>
        )}
      </div>

      {/* Input */}
      <div className="px-3 md:px-4 py-3 bg-card/40 border-t border-border/40 backdrop-blur-md shrink-0 pb-[env(safe-area-inset-bottom,12px)]">
        <div className="max-w-3xl mx-auto relative">
          <Textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask a follow-up…"
            className="pr-12 min-h-[52px] max-h-32 resize-none bg-background/80 border-border py-3.5 text-sm font-sans"
            disabled={isStreaming}
          />
          <Button
            size="icon"
            className="absolute right-2 bottom-2 h-8 w-8 bg-primary hover:bg-primary/90 text-primary-foreground"
            onClick={() => handleSend()}
            disabled={!input.trim() || isStreaming}
          >
            <Send className="h-3.5 w-3.5" />
          </Button>
        </div>
        <p className="text-center text-[10px] font-sans text-muted-foreground uppercase tracking-wider mt-2 hidden sm:block">
          Answers drawn strictly from your knowledge base
        </p>
      </div>
    </div>
  );
}

function SourcesAccordion({ sources }: { sources: any[] }) {
  return (
    <Accordion type="single" collapsible className="w-full">
      <AccordionItem value="sources" className="border-none">
        <AccordionTrigger className="py-1.5 text-[11px] font-sans text-muted-foreground hover:text-foreground hover:no-underline">
          <span className="flex items-center gap-1.5">
            <Info className="h-3 w-3" />
            {sources.length} source{sources.length !== 1 ? "s" : ""} used
          </span>
        </AccordionTrigger>
        <AccordionContent className="space-y-2 pt-2">
          {sources.map((source, idx) => (
            <div key={idx} className="p-3 bg-background/40 border border-border/50 rounded text-xs font-mono">
              <span className="text-primary font-sans font-medium mb-1 block">{source.documentTitle}</span>
              <span className="text-muted-foreground leading-relaxed line-clamp-3">"{source.excerpt}"</span>
            </div>
          ))}
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}
