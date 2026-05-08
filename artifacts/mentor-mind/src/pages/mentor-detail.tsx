import { useState } from "react";
import { useParams, useLocation } from "wouter";
import { 
  useGetMentor, 
  useGetMentorStats,
  useListDocuments,
  useListConversations,
  useDeleteDocument,
  useDeleteConversation,
  useCreateConversation,
  getGetMentorQueryKey,
  getListDocumentsQueryKey,
  getListConversationsQueryKey,
  getGetMentorStatsQueryKey
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { ArrowLeft, BookOpen, MessageSquare, Plus, FileText, Globe, Youtube, Loader2, Trash2, Clock, CalendarDays, ExternalLink } from "lucide-react";
import { format } from "date-fns";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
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

export default function MentorDetail() {
  const params = useParams();
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const mentorId = Number(params.id);

  const { data: mentor, isLoading: mentorLoading } = useGetMentor(mentorId, {
    query: { enabled: !!mentorId, queryKey: getGetMentorQueryKey(mentorId) }
  });

  const { data: stats, isLoading: statsLoading } = useGetMentorStats(mentorId, {
    query: { enabled: !!mentorId, queryKey: getGetMentorStatsQueryKey(mentorId) }
  });

  const { data: documents, isLoading: docsLoading } = useListDocuments(mentorId, {
    query: { enabled: !!mentorId, queryKey: getListDocumentsQueryKey(mentorId) }
  });

  const { data: conversations, isLoading: convosLoading } = useListConversations(mentorId, {
    query: { enabled: !!mentorId, queryKey: getListConversationsQueryKey(mentorId) }
  });

  const deleteDocument = useDeleteDocument();
  const deleteConversation = useDeleteConversation();
  const createConversation = useCreateConversation();

  const handleStartConversation = () => {
    createConversation.mutate(
      { data: { title: `Consultation with ${mentor?.name}` } },
      {
        onSuccess: (convo) => {
          queryClient.invalidateQueries({ queryKey: getListConversationsQueryKey(mentorId) });
          queryClient.invalidateQueries({ queryKey: getGetMentorQueryKey(mentorId) });
          setLocation(`/conversations/${convo.id}`);
        },
        onError: () => {
          toast({
            variant: "destructive",
            title: "Failed to start",
            description: "Could not initialize the conversation session.",
          });
        }
      }
    );
  };

  const handleDeleteDocument = (id: number) => {
    deleteDocument.mutate(
      { id },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListDocumentsQueryKey(mentorId) });
          queryClient.invalidateQueries({ queryKey: getGetMentorQueryKey(mentorId) });
          queryClient.invalidateQueries({ queryKey: getGetMentorStatsQueryKey(mentorId) });
          toast({ title: "Document removed" });
        }
      }
    );
  };

  const handleDeleteConversation = (id: number) => {
    deleteConversation.mutate(
      { id },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListConversationsQueryKey(mentorId) });
          queryClient.invalidateQueries({ queryKey: getGetMentorQueryKey(mentorId) });
          toast({ title: "Conversation archived" });
        }
      }
    );
  };

  if (mentorLoading) {
    return (
      <div className="space-y-8">
        <Skeleton className="h-40 w-full rounded-lg" />
        <Skeleton className="h-96 w-full rounded-lg" />
      </div>
    );
  }

  if (!mentor) {
    return <div className="text-center py-20 text-muted-foreground font-serif">Mentor not found.</div>;
  }

  const getSourceIcon = (type: string) => {
    switch (type) {
      case 'url': return <Globe className="h-4 w-4" />;
      case 'youtube': return <Youtube className="h-4 w-4" />;
      case 'text':
      default: return <FileText className="h-4 w-4" />;
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'processing': return 'bg-amber-500/20 text-amber-500 border-amber-500/30';
      case 'ready': return 'bg-emerald-500/20 text-emerald-500 border-emerald-500/30';
      case 'failed': return 'bg-destructive/20 text-destructive border-destructive/30';
      default: return 'bg-muted text-muted-foreground';
    }
  };

  return (
    <div className="space-y-12">
      {/* Header / Profile */}
      <div className="flex flex-col md:flex-row gap-8 items-start">
        <Avatar className="h-32 w-32 border-4 border-background shadow-xl ring-1 ring-border/50">
          <AvatarImage src={mentor.imageUrl || undefined} className="object-cover" />
          <AvatarFallback className="bg-card font-serif text-3xl text-muted-foreground">
            {mentor.name.substring(0, 2).toUpperCase()}
          </AvatarFallback>
        </Avatar>
        
        <div className="flex-1 space-y-4">
          <div>
            <Link href="/" className="inline-flex items-center text-sm font-sans text-muted-foreground hover:text-foreground transition-colors mb-4">
              <ArrowLeft className="h-3.5 w-3.5 mr-1" />
              Back to Study
            </Link>
            <h1 className="text-4xl md:text-5xl font-serif text-foreground">{mentor.name}</h1>
          </div>
          
          <p className="text-lg font-sans text-muted-foreground max-w-3xl leading-relaxed">
            {mentor.description}
          </p>

          <div className="flex flex-wrap items-center gap-4 pt-2">
            <Button onClick={handleStartConversation} disabled={createConversation.isPending} size="lg" className="font-sans font-medium px-8 text-primary-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]">
              {createConversation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <MessageSquare className="mr-2 h-4 w-4" />}
              Consult Mentor
            </Button>
            <Link href={`/mentors/${mentor.id}/ingest`} className="inline-flex items-center justify-center rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 border border-input bg-background hover:bg-accent hover:text-accent-foreground h-10 px-6 font-sans">
              <Plus className="mr-2 h-4 w-4" />
              Add Knowledge
            </Link>
          </div>
        </div>
      </div>

      <Tabs defaultValue="knowledge" className="w-full">
        <TabsList className="w-full justify-start h-12 bg-transparent border-b border-border rounded-none p-0 space-x-6">
          <TabsTrigger 
            value="knowledge" 
            className="data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:border-b-2 data-[state=active]:border-primary rounded-none h-12 px-0 font-sans tracking-wide text-muted-foreground data-[state=active]:text-foreground"
          >
            <BookOpen className="mr-2 h-4 w-4" />
            Knowledge Base ({stats?.documentCount || 0})
          </TabsTrigger>
          <TabsTrigger 
            value="conversations" 
            className="data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:border-b-2 data-[state=active]:border-primary rounded-none h-12 px-0 font-sans tracking-wide text-muted-foreground data-[state=active]:text-foreground"
          >
            <MessageSquare className="mr-2 h-4 w-4" />
            Conversations ({stats?.conversationCount || 0})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="knowledge" className="pt-8 space-y-6">
          {docsLoading ? (
            <div className="space-y-4">
              {[1, 2, 3].map(i => <Skeleton key={i} className="h-20 w-full rounded-md" />)}
            </div>
          ) : !documents || documents.length === 0 ? (
            <div className="text-center py-16 px-4 border border-dashed border-border/50 rounded-lg bg-card/20">
              <BookOpen className="h-12 w-12 text-muted-foreground mx-auto mb-4 opacity-50" />
              <h3 className="text-xl font-serif mb-2">An empty mind</h3>
              <p className="text-muted-foreground font-sans max-w-md mx-auto mb-6">
                This mentor has no knowledge base. They can only answer using their base model intelligence. Provide them with documents, articles, or transcripts to ground their perspective.
              </p>
              <Link href={`/mentors/${mentor.id}/ingest`} className="inline-flex items-center justify-center rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 bg-primary text-primary-foreground hover:bg-primary/90 h-9 px-4 py-2">
                Ingest Content
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {documents.map((doc) => (
                <Card key={doc.id} className="bg-card/50 border-border/40 hover:bg-card/80 transition-colors">
                  <CardHeader className="pb-3 flex flex-row items-start justify-between space-y-0">
                    <div className="space-y-1">
                      <CardTitle className="text-base font-serif leading-tight">
                        {doc.title}
                      </CardTitle>
                      <CardDescription className="flex items-center gap-2 font-sans text-xs">
                        {getSourceIcon(doc.sourceType)}
                        <span className="capitalize">{doc.sourceType}</span>
                        {doc.sourceUrl && (
                          <a href={doc.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline flex items-center">
                            <ExternalLink className="h-3 w-3 ml-1" />
                          </a>
                        )}
                      </CardDescription>
                    </div>
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-destructive hover:bg-destructive/10 -mt-2 -mr-2">
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle className="font-serif">Remove document?</AlertDialogTitle>
                          <AlertDialogDescription className="font-sans">
                            This will remove the document from the mentor's knowledge base. Future consultations will no longer draw from this material.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter className="font-sans">
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction onClick={() => handleDeleteDocument(doc.id)} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
                            Delete
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </CardHeader>
                  <CardContent className="pb-4">
                    <div className="flex items-center gap-3">
                      <Badge variant="outline" className={`font-sans text-xs border ${getStatusColor(doc.status)}`}>
                        {doc.status}
                      </Badge>
                      {doc.status === 'ready' && (
                        <span className="text-xs font-mono text-muted-foreground">
                          {doc.chunkCount} chunks
                        </span>
                      )}
                    </div>
                    {doc.status === 'failed' && doc.errorMessage && (
                      <p className="text-xs text-destructive mt-2 font-sans bg-destructive/10 p-2 rounded">
                        {doc.errorMessage}
                      </p>
                    )}
                  </CardContent>
                  <CardFooter className="pt-0 text-xs text-muted-foreground font-sans flex items-center">
                    <CalendarDays className="mr-1.5 h-3.5 w-3.5" />
                    {format(new Date(doc.createdAt), 'MMM d, yyyy')}
                  </CardFooter>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="conversations" className="pt-8 space-y-6">
          {convosLoading ? (
            <div className="space-y-4">
              {[1, 2].map(i => <Skeleton key={i} className="h-24 w-full rounded-md" />)}
            </div>
          ) : !conversations || conversations.length === 0 ? (
            <div className="text-center py-16 px-4 border border-dashed border-border/50 rounded-lg bg-card/20">
              <MessageSquare className="h-12 w-12 text-muted-foreground mx-auto mb-4 opacity-50" />
              <h3 className="text-xl font-serif mb-2">No history</h3>
              <p className="text-muted-foreground font-sans max-w-md mx-auto mb-6">
                You haven't consulted with this mentor yet.
              </p>
              <Button onClick={handleStartConversation} disabled={createConversation.isPending}>
                {createConversation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Begin Consultation
              </Button>
            </div>
          ) : (
            <div className="space-y-4">
              {conversations.map((convo) => (
                <div key={convo.id} className="group relative">
                  <Link href={`/conversations/${convo.id}`}>
                    <Card className="bg-card/40 border-border/40 hover:bg-card/80 hover:border-primary/30 transition-all cursor-pointer pr-12">
                      <CardContent className="p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div className="space-y-1">
                          <h4 className="font-serif text-lg">{convo.title}</h4>
                          <div className="flex items-center gap-4 text-xs font-sans text-muted-foreground">
                            <span className="flex items-center">
                              <CalendarDays className="mr-1.5 h-3.5 w-3.5" />
                              {format(new Date(convo.createdAt), 'MMM d, yyyy')}
                            </span>
                            <span className="flex items-center">
                              <MessageSquare className="mr-1.5 h-3.5 w-3.5" />
                              {convo.messageCount} messages
                            </span>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  </Link>
                  <div className="absolute right-4 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 transition-opacity">
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-destructive hover:bg-destructive/10">
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle className="font-serif">Delete conversation?</AlertDialogTitle>
                          <AlertDialogDescription className="font-sans">
                            This consultation will be permanently removed from your records.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter className="font-sans">
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction onClick={() => handleDeleteConversation(convo.id)} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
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
  );
}
