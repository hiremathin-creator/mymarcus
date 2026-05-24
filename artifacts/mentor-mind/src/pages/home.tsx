import { useState, useRef } from "react";
import { useLocation, Link } from "wouter";
import { useListDocuments, useListConversations, useDeleteDocument, useDeleteConversation, getListDocumentsQueryKey, getListConversationsQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowRight, FileText, Globe, Youtube, Loader2, Trash2, MessageSquare, BookOpen, ExternalLink, CalendarDays, Plus } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { format } from "date-fns";
import { motion } from "framer-motion";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

const WORKSPACE_MENTOR_ID = 1;

export default function Home() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [question, setQuestion] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const { data: documents, isLoading: docsLoading } = useListDocuments(WORKSPACE_MENTOR_ID, {
    query: { queryKey: getListDocumentsQueryKey(WORKSPACE_MENTOR_ID) }
  });

  const { data: conversations, isLoading: convsLoading } = useListConversations(WORKSPACE_MENTOR_ID, {
    query: { queryKey: getListConversationsQueryKey(WORKSPACE_MENTOR_ID) }
  });

  const deleteDocument = useDeleteDocument();
  const deleteConversation = useDeleteConversation();

  const handleAsk = async () => {
    const q = question.trim();
    if (!q || isCreating) return;
    setIsCreating(true);
    try {
      const res = await fetch(`/api/mentors/${WORKSPACE_MENTOR_ID}/conversations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: q }),
      });
      if (!res.ok) throw new Error("Failed");
      const conv = await res.json();
      setLocation(`/conversations/${conv.id}?q=${encodeURIComponent(q)}`);
    } catch {
      toast({ variant: "destructive", title: "Error", description: "Could not start the session. Please try again." });
      setIsCreating(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleAsk();
    }
  };

  const handleDeleteDocument = (id: number) => {
    deleteDocument.mutate({ id }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListDocumentsQueryKey(WORKSPACE_MENTOR_ID) });
        toast({ title: "Document removed" });
      }
    });
  };

  const handleDeleteConversation = (id: number) => {
    deleteConversation.mutate({ id }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListConversationsQueryKey(WORKSPACE_MENTOR_ID) });
        toast({ title: "Session deleted" });
      }
    });
  };

  const getSourceIcon = (type: string) => {
    switch (type) {
      case "url": return <Globe className="h-3.5 w-3.5" />;
      case "youtube": return <Youtube className="h-3.5 w-3.5" />;
      default: return <FileText className="h-3.5 w-3.5" />;
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case "processing": return "bg-amber-500/20 text-amber-500 border-amber-500/30";
      case "ready": return "bg-emerald-500/20 text-emerald-500 border-emerald-500/30";
      case "failed": return "bg-destructive/20 text-destructive border-destructive/30";
      default: return "bg-muted text-muted-foreground";
    }
  };

  const hasDocuments = documents && documents.length > 0;

  return (
    <div className="flex flex-col min-h-[calc(100vh-57px)]">
      {/* Hero / Prompt Area */}
      <div className="flex-1 flex flex-col items-center justify-center px-4 py-16 md:py-24">
        <motion.div
          className="w-full max-w-2xl space-y-8 text-center"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
        >
          <div className="space-y-3">
            <h1 className="text-4xl md:text-5xl font-serif text-foreground tracking-tight">
              Ask your knowledge base
            </h1>
            <p className="text-muted-foreground font-sans text-base md:text-lg">
              {hasDocuments
                ? "Your knowledge base is ready. Ask anything grounded in what you've uploaded."
                : "Upload content first, then ask questions grounded strictly in that material."}
            </p>
          </div>

          <div className="relative w-full">
            <Textarea
              ref={textareaRef}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={hasDocuments ? "What would you like to know?" : "Upload content to start asking questions…"}
              disabled={isCreating || !hasDocuments}
              className="pr-14 min-h-[80px] max-h-48 resize-none bg-card border-border shadow-sm text-base font-sans rounded-xl leading-relaxed py-4 pl-5 focus-visible:ring-1 focus-visible:ring-primary/60"
            />
            <Button
              size="icon"
              className="absolute right-3 bottom-3 h-9 w-9 rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground shadow"
              onClick={handleAsk}
              disabled={!question.trim() || isCreating || !hasDocuments}
            >
              {isCreating ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
            </Button>
          </div>

          {!hasDocuments && !docsLoading && (
            <div className="pt-2">
              <Link href="/ingest">
                <Button variant="default" className="font-sans gap-2">
                  <Plus className="h-4 w-4" />
                  Upload your first document
                </Button>
              </Link>
            </div>
          )}

          <p className="text-[11px] font-sans text-muted-foreground uppercase tracking-widest">
            Answers are grounded strictly in your uploaded content
          </p>
        </motion.div>
      </div>

      {/* Knowledge Base + Sessions */}
      <div className="border-t border-border/40 bg-card/20">
        <div className="max-w-5xl mx-auto px-4 py-8">
          <Tabs defaultValue="knowledge" className="w-full">
            <div className="flex items-center justify-between mb-6">
              <TabsList className="bg-transparent border border-border/50 h-9 p-1 font-sans">
                <TabsTrigger value="knowledge" className="text-xs data-[state=active]:bg-background data-[state=active]:shadow-sm h-7 px-3">
                  <BookOpen className="h-3.5 w-3.5 mr-1.5" />
                  Knowledge Base {documents ? `(${documents.length})` : ""}
                </TabsTrigger>
                <TabsTrigger value="sessions" className="text-xs data-[state=active]:bg-background data-[state=active]:shadow-sm h-7 px-3">
                  <MessageSquare className="h-3.5 w-3.5 mr-1.5" />
                  Sessions {conversations ? `(${conversations.length})` : ""}
                </TabsTrigger>
              </TabsList>
              <Link href="/ingest">
                <Button size="sm" variant="ghost" className="text-xs font-sans text-muted-foreground gap-1.5 h-8">
                  <Plus className="h-3.5 w-3.5" />
                  Add content
                </Button>
              </Link>
            </div>

            <TabsContent value="knowledge" className="mt-0">
              {docsLoading ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {[1, 2, 3].map(i => <Skeleton key={i} className="h-20 w-full rounded-lg" />)}
                </div>
              ) : !documents || documents.length === 0 ? (
                <div className="text-center py-12 border border-dashed border-border/50 rounded-lg bg-card/20">
                  <BookOpen className="h-8 w-8 text-muted-foreground mx-auto mb-3 opacity-40" />
                  <p className="text-sm font-sans text-muted-foreground mb-4">
                    No documents yet. Upload content to build your knowledge base.
                  </p>
                  <Link href="/ingest">
                    <Button size="sm" variant="outline" className="font-sans text-xs gap-1.5">
                      <Plus className="h-3.5 w-3.5" />
                      Upload content
                    </Button>
                  </Link>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {documents.map((doc) => (
                    <motion.div
                      key={doc.id}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="group flex items-start gap-3 p-4 bg-card/60 border border-border/40 rounded-lg hover:bg-card/80 transition-colors"
                    >
                      <div className="mt-0.5 text-muted-foreground shrink-0">
                        {getSourceIcon(doc.sourceType)}
                      </div>
                      <div className="flex-1 min-w-0 space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm font-serif leading-snug line-clamp-2 text-foreground flex-1">
                            {doc.title}
                            {doc.sourceUrl && (
                              <a href={doc.sourceUrl} target="_blank" rel="noopener noreferrer" className="ml-1 inline-flex text-primary opacity-60 hover:opacity-100">
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            )}
                          </p>
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <Button variant="ghost" size="icon" className="h-6 w-6 shrink-0 text-muted-foreground hover:text-destructive hover:bg-destructive/10 opacity-0 group-hover:opacity-100 transition-opacity">
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                              <AlertDialogHeader>
                                <AlertDialogTitle className="font-serif">Remove document?</AlertDialogTitle>
                                <AlertDialogDescription className="font-sans">
                                  This will remove "{doc.title}" from your knowledge base. Future questions will no longer draw from this material.
                                </AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter className="font-sans">
                                <AlertDialogCancel>Cancel</AlertDialogCancel>
                                <AlertDialogAction onClick={() => handleDeleteDocument(doc.id)} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
                                  Remove
                                </AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge variant="outline" className={`font-sans text-[10px] border px-1.5 py-0 h-4 ${getStatusColor(doc.status)}`}>
                            {doc.status}
                          </Badge>
                          {doc.status === "ready" && (
                            <span className="text-[10px] font-mono text-muted-foreground">{doc.chunkCount} chunks</span>
                          )}
                        </div>
                      </div>
                    </motion.div>
                  ))}
                </div>
              )}
            </TabsContent>

            <TabsContent value="sessions" className="mt-0">
              {convsLoading ? (
                <div className="space-y-3">
                  {[1, 2].map(i => <Skeleton key={i} className="h-16 w-full rounded-lg" />)}
                </div>
              ) : !conversations || conversations.length === 0 ? (
                <div className="text-center py-12 border border-dashed border-border/50 rounded-lg bg-card/20">
                  <MessageSquare className="h-8 w-8 text-muted-foreground mx-auto mb-3 opacity-40" />
                  <p className="text-sm font-sans text-muted-foreground">
                    No sessions yet. Ask a question above to start.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {conversations.map((conv) => (
                    <div key={conv.id} className="group relative flex items-center">
                      <Link href={`/conversations/${conv.id}`} className="flex-1">
                        <div className="flex items-center justify-between p-4 bg-card/60 border border-border/40 rounded-lg hover:bg-card/80 hover:border-primary/30 transition-all cursor-pointer pr-12">
                          <div className="min-w-0 flex-1">
                            <p className="font-serif text-sm text-foreground truncate">{conv.title}</p>
                            <div className="flex items-center gap-3 mt-1 text-[11px] font-sans text-muted-foreground">
                              <span className="flex items-center gap-1">
                                <CalendarDays className="h-3 w-3" />
                                {format(new Date(conv.createdAt), "MMM d, yyyy")}
                              </span>
                              <span className="flex items-center gap-1">
                                <MessageSquare className="h-3 w-3" />
                                {conv.messageCount} messages
                              </span>
                            </div>
                          </div>
                        </div>
                      </Link>
                      <div className="absolute right-2 opacity-0 group-hover:opacity-100 transition-opacity">
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-destructive hover:bg-destructive/10">
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle className="font-serif">Delete session?</AlertDialogTitle>
                              <AlertDialogDescription className="font-sans">
                                This session will be permanently removed.
                              </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter className="font-sans">
                              <AlertDialogCancel>Cancel</AlertDialogCancel>
                              <AlertDialogAction onClick={() => handleDeleteConversation(conv.id)} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
                                Delete
                              </AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </TabsContent>
          </Tabs>
        </div>
      </div>
    </div>
  );
}
