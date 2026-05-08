import { useState, useRef, useEffect } from "react";
import { useParams } from "wouter";
import { Link } from "wouter";
import { useGetConversation, getGetConversationQueryKey, Message } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Send, Loader2, Info } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useToast } from "@/hooks/use-toast";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { motion, AnimatePresence } from "framer-motion";

export default function Conversation() {
  const params = useParams();
  const conversationId = Number(params.id);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const scrollRef = useRef<HTMLDivElement>(null);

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

  const handleSend = async () => {
    if (!input.trim() || isStreaming) return;
    
    const userMessage = input.trim();
    setInput("");
    setIsStreaming(true);
    setStreamingContent("");
    setStreamingSources([]);

    // Optimistically update the UI to show the user's message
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
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: userMessage }),
      });

      if (!response.ok) {
        throw new Error("Failed to send message");
      }

      const reader = response.body!.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';
        
        for (const line of lines) {
          if (line.startsWith('data: ')) {
            try {
              const data = JSON.parse(line.slice(6));
              
              if (data.done) {
                // Done streaming, refetch to get the actual persisted message
                queryClient.invalidateQueries({ queryKey: getGetConversationQueryKey(conversationId) });
                break;
              }
              
              if (data.content) {
                setStreamingContent(prev => prev + data.content);
              }

              if (data.sources && Array.isArray(data.sources)) {
                setStreamingSources(data.sources);
              }
            } catch (e) {
              console.error("Error parsing SSE JSON:", e);
            }
          }
        }
      }
    } catch (error) {
      console.error(error);
      toast({
        variant: "destructive",
        title: "Communication error",
        description: "Failed to reach the mentor. Please try again.",
      });
      // Optionally remove the optimistic message or show error state
    } finally {
      setIsStreaming(false);
    }
  };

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
    return <div className="text-center py-20 font-serif">Conversation not found.</div>;
  }

  const { mentor, messages } = conversation;

  return (
    <div className="flex flex-col h-[calc(100vh-140px)] -mt-4 bg-background/50 rounded-xl border border-border/50 overflow-hidden shadow-sm">
      {/* Header */}
      <div className="flex items-center justify-between p-4 border-b border-border/40 bg-card/40 backdrop-blur-sm z-10">
        <div className="flex items-center gap-4">
          <Link href={`/mentors/${mentor.id}`} className="text-muted-foreground hover:text-foreground transition-colors p-2 rounded-full hover:bg-accent">
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="flex items-center gap-3">
            <Avatar className="h-10 w-10 border border-border">
              <AvatarImage src={mentor.imageUrl || undefined} className="object-cover" />
              <AvatarFallback className="font-serif bg-muted text-muted-foreground">
                {mentor.name.substring(0, 2).toUpperCase()}
              </AvatarFallback>
            </Avatar>
            <div>
              <h2 className="font-serif font-medium text-foreground leading-none">{mentor.name}</h2>
              <span className="text-xs font-sans text-muted-foreground">{conversation.title}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Chat Area */}
      <div 
        className="flex-1 overflow-y-auto p-4 md:p-8 space-y-8 scroll-smooth"
        ref={scrollRef}
      >
        {messages.length === 0 && !isStreaming ? (
          <div className="h-full flex flex-col items-center justify-center text-center opacity-50 space-y-4">
            <Avatar className="h-20 w-20 grayscale opacity-80">
              <AvatarImage src={mentor.imageUrl || undefined} className="object-cover" />
              <AvatarFallback className="font-serif">{mentor.name.substring(0, 2).toUpperCase()}</AvatarFallback>
            </Avatar>
            <p className="font-serif text-lg max-w-md mx-auto">
              "What questions do you bring to the study today?"
            </p>
          </div>
        ) : (
          <div className="max-w-3xl mx-auto space-y-8 pb-4">
            {messages.map((msg: Message) => (
              <motion.div 
                key={msg.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className={`flex gap-4 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                {msg.role === 'assistant' && (
                  <Avatar className="h-8 w-8 border border-border shrink-0 mt-1">
                    <AvatarImage src={mentor.imageUrl || undefined} className="object-cover" />
                    <AvatarFallback className="font-serif text-xs">{mentor.name.charAt(0)}</AvatarFallback>
                  </Avatar>
                )}
                
                <div className={`max-w-[85%] space-y-2 ${msg.role === 'user' ? 'items-end' : 'items-start'}`}>
                  <div className={`p-4 rounded-xl font-sans text-sm md:text-base leading-relaxed ${
                    msg.role === 'user' 
                      ? 'bg-primary/10 border border-primary/20 text-foreground ml-auto rounded-tr-sm' 
                      : 'bg-card/60 border border-border/40 text-foreground rounded-tl-sm'
                  }`}>
                    {msg.content.split('\n').map((paragraph, i) => (
                      <p key={i} className="min-h-[1em] mb-2 last:mb-0">{paragraph}</p>
                    ))}
                  </div>
                  
                  {msg.role === 'assistant' && msg.sources && msg.sources.length > 0 && (
                    <div className="w-full">
                      <Accordion type="single" collapsible className="w-full">
                        <AccordionItem value="sources" className="border-none">
                          <AccordionTrigger className="py-2 text-xs font-sans text-muted-foreground hover:text-foreground hover:no-underline">
                            <span className="flex items-center gap-1.5">
                              <Info className="h-3 w-3" />
                              View {msg.sources.length} underlying sources
                            </span>
                          </AccordionTrigger>
                          <AccordionContent className="space-y-3 pt-2">
                            {msg.sources.map((source, idx) => (
                              <div key={idx} className="p-3 bg-background/40 border border-border/50 rounded text-xs font-mono">
                                <span className="text-primary font-sans font-medium mb-1 block">{source.documentTitle}</span>
                                <span className="text-muted-foreground leading-relaxed line-clamp-3">"{source.excerpt}"</span>
                              </div>
                            ))}
                          </AccordionContent>
                        </AccordionItem>
                      </Accordion>
                    </div>
                  )}
                </div>
              </motion.div>
            ))}

            {isStreaming && (
              <div className="flex gap-4 justify-start">
                <Avatar className="h-8 w-8 border border-border shrink-0 mt-1">
                  <AvatarImage src={mentor.imageUrl || undefined} className="object-cover" />
                  <AvatarFallback className="font-serif text-xs">{mentor.name.charAt(0)}</AvatarFallback>
                </Avatar>
                
                <div className="max-w-[85%] space-y-2 items-start">
                  <div className="p-4 rounded-xl rounded-tl-sm font-sans text-sm md:text-base leading-relaxed bg-card/60 border border-border/40 text-foreground">
                    {streamingContent ? (
                      streamingContent.split('\n').map((paragraph, i) => (
                        <p key={i} className="min-h-[1em] mb-2 last:mb-0">{paragraph}</p>
                      ))
                    ) : (
                      <div className="flex space-x-1 h-6 items-center">
                        <div className="w-1.5 h-1.5 rounded-full bg-primary/60 animate-bounce" style={{ animationDelay: '0ms' }} />
                        <div className="w-1.5 h-1.5 rounded-full bg-primary/60 animate-bounce" style={{ animationDelay: '150ms' }} />
                        <div className="w-1.5 h-1.5 rounded-full bg-primary/60 animate-bounce" style={{ animationDelay: '300ms' }} />
                      </div>
                    )}
                  </div>
                  
                  {streamingSources.length > 0 && (
                    <div className="w-full">
                      <Accordion type="single" collapsible className="w-full">
                        <AccordionItem value="sources" className="border-none">
                          <AccordionTrigger className="py-2 text-xs font-sans text-muted-foreground hover:text-foreground hover:no-underline">
                            <span className="flex items-center gap-1.5">
                              <Info className="h-3 w-3" />
                              View {streamingSources.length} underlying sources
                            </span>
                          </AccordionTrigger>
                          <AccordionContent className="space-y-3 pt-2">
                            {streamingSources.map((source, idx) => (
                              <div key={idx} className="p-3 bg-background/40 border border-border/50 rounded text-xs font-mono">
                                <span className="text-primary font-sans font-medium mb-1 block">{source.documentTitle}</span>
                                <span className="text-muted-foreground leading-relaxed line-clamp-3">"{source.excerpt}"</span>
                              </div>
                            ))}
                          </AccordionContent>
                        </AccordionItem>
                      </Accordion>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Input Area */}
      <div className="p-4 bg-card/50 border-t border-border/40 backdrop-blur-md z-10">
        <div className="max-w-3xl mx-auto relative">
          <Textarea 
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={`Ask ${mentor.name}...`}
            className="pr-12 min-h-[60px] max-h-48 resize-none bg-background/80 border-border shadow-inner py-4 text-base font-sans"
            disabled={isStreaming}
          />
          <Button 
            size="icon"
            className="absolute right-2 bottom-2 h-9 w-9 bg-primary hover:bg-primary/90 text-primary-foreground"
            onClick={handleSend}
            disabled={!input.trim() || isStreaming}
          >
            <Send className="h-4 w-4" />
          </Button>
        </div>
        <div className="max-w-3xl mx-auto text-center mt-2">
          <p className="text-[10px] text-muted-foreground font-sans uppercase tracking-wider">
            Shift + Enter for new line • Responses are generated via RAG
          </p>
        </div>
      </div>
    </div>
  );
}
