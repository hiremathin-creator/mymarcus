import { useState } from "react";
import { useLocation } from "wouter";
import { posthog } from "@/lib/posthog";
import {
  useIngestText,
  useIngestUrl,
  useIngestYoutube,
  getListDocumentsQueryKey,
  getListFolderAssignmentsQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { Link } from "wouter";
import { ArrowLeft, FileText, Globe, Youtube, Loader2, CheckCircle2, XCircle, Clock, User } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { useWorkspace } from "@/hooks/use-workspace";
import { useFolders } from "@/hooks/use-folders";
import { useDocumentFolders } from "@/hooks/use-document-folders";

const textSchema = z.object({
  title: z.string().min(3, "Title is required"),
  content: z.string().min(50, "Content must be at least 50 characters long."),
});

const urlSchema = z.object({
  title: z.string().optional(),
  url: z.string().url("Please enter a valid URL"),
});

function isYoutubeUrl(raw: string): boolean {
  return /(?:youtube\.com\/watch|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/shorts\/)/i.test(raw);
}

function extractUrls(text: string): string[] {
  return text
    .split(/[\n,]+/)
    .map(s => s.trim())
    .filter(s => s.length > 0);
}

type JobStatus = "pending" | "processing" | "done" | "failed";

interface Job {
  url: string;
  status: JobStatus;
  error?: string;
}

export default function Ingest() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { mentorId, isLoading: workspaceLoading } = useWorkspace();
  const { folders } = useFolders();
  const { assignToFolder } = useDocumentFolders();

  const ingestText = useIngestText();
  const ingestUrl = useIngestUrl();
  const ingestYoutube = useIngestYoutube();

  const [bulkInput, setBulkInput] = useState("");
  const [jobs, setJobs] = useState<Job[]>([]);
  const [bulkRunning, setBulkRunning] = useState(false);
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);

  const selectedFolderName = folders.find(f => f.id === selectedFolderId)?.name ?? null;

  const handleSuccess = async (
    source: string,
    type: "text" | "url" | "youtube",
    title: string | null = null,
    docId?: number,
  ) => {
    if (mentorId) {
      queryClient.invalidateQueries({ queryKey: getListDocumentsQueryKey(mentorId) });
      queryClient.invalidateQueries({ queryKey: getListFolderAssignmentsQueryKey() });
    }

    let personName: string | null = null;
    if (selectedFolderId && docId != null) {
      personName = selectedFolderName;
      try {
        await assignToFolder([docId], selectedFolderId);
        queryClient.invalidateQueries({ queryKey: getListFolderAssignmentsQueryKey() });
      } catch {
        // assignment failure is non-critical; still navigate away
      }
    }

    posthog.capture("document_added", { type, mentor_id: mentorId, title, doc_count: 1, person_name: personName });
    toast({
      title: "Document queued",
      description: personName
        ? `${source} is being processed and will be added to ${personName}.`
        : `${source} is being processed and will be ready shortly.`,
    });
    setLocation("/app");
  };

  const handleError = () => {
    toast({
      variant: "destructive",
      title: "Ingestion failed",
      description: "Could not process this content. Check the inputs and try again.",
    });
  };

  const textForm = useForm<z.infer<typeof textSchema>>({
    resolver: zodResolver(textSchema),
    defaultValues: { title: "", content: "" },
  });

  const urlForm = useForm<z.infer<typeof urlSchema>>({
    resolver: zodResolver(urlSchema),
    defaultValues: { title: "", url: "" },
  });

  const onTextSubmit = (data: z.infer<typeof textSchema>) => {
    if (!mentorId) return;
    ingestText.mutate(
      { id: mentorId, data: { title: data.title, content: data.content } },
      { onSuccess: (doc) => handleSuccess("Text document", "text", data.title, doc.id), onError: handleError }
    );
  };

  const onUrlSubmit = (data: z.infer<typeof urlSchema>) => {
    if (!mentorId) return;
    ingestUrl.mutate(
      { id: mentorId, data: { url: data.url, title: data.title } },
      { onSuccess: (doc) => handleSuccess("Web article", "url", data.title || data.url, doc.id), onError: handleError }
    );
  };

  const handleBulkYoutube = async () => {
    if (!mentorId) return;
    const urls = extractUrls(bulkInput).filter(isYoutubeUrl);
    if (urls.length === 0) {
      toast({ variant: "destructive", title: "No YouTube links found", description: "Paste at least one YouTube URL." });
      return;
    }

    const initialJobs: Job[] = urls.map(url => ({ url, status: "pending" }));
    setJobs(initialJobs);
    setBulkRunning(true);

    const updateJob = (url: string, patch: Partial<Job>) => {
      setJobs(prev => prev.map(j => j.url === url ? { ...j, ...patch } : j));
    };

    let successCount = 0;
    const successDocIds: number[] = [];

    await Promise.all(
      urls.map(async (url) => {
        updateJob(url, { status: "processing" });
        try {
          await new Promise<void>((resolve, reject) => {
            ingestYoutube.mutate(
              { id: mentorId, data: { url, title: undefined } },
              {
                onSuccess: (doc) => {
                  successCount++;
                  if (doc?.id != null) successDocIds.push(doc.id);
                  updateJob(url, { status: "done" });
                  resolve();
                },
                onError: (err) => { updateJob(url, { status: "failed", error: String(err) }); reject(err); },
              }
            );
          });
        } catch {
          // error already captured above
        }
      })
    );

    setBulkRunning(false);

    let personName: string | null = null;
    if (successCount > 0 && selectedFolderId && successDocIds.length > 0) {
      personName = selectedFolderName;
      try {
        await assignToFolder(successDocIds, selectedFolderId);
      } catch {
        // assignment failure is non-critical
      }
    }

    if (successCount > 0) {
      posthog.capture("document_added", { type: "youtube", mentor_id: mentorId, title: null, doc_count: successCount, person_name: personName });
    }
    queryClient.invalidateQueries({ queryKey: getListDocumentsQueryKey(mentorId) });
    queryClient.invalidateQueries({ queryKey: getListFolderAssignmentsQueryKey() });
  };

  const doneCount = jobs.filter(j => j.status === "done").length;
  const failedCount = jobs.filter(j => j.status === "failed").length;
  const allDone = jobs.length > 0 && !bulkRunning;

  if (workspaceLoading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="animate-spin h-6 w-6 border-2 border-primary border-t-transparent rounded-full" />
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto px-4 py-10 space-y-8">
      <div className="space-y-3">
        <Link href="/app" className="inline-flex items-center text-sm font-sans text-muted-foreground hover:text-foreground transition-colors">
          <ArrowLeft className="h-3.5 w-3.5 mr-1.5" />
          Back
        </Link>
        <h1 className="text-3xl font-serif text-foreground">Add Content</h1>
        <p className="text-muted-foreground font-sans text-sm leading-relaxed">
          Upload documents to your knowledge base. Questions will be answered strictly from this material.
        </p>
      </div>

      <div className="space-y-2">
        <p className="text-xs font-sans font-semibold uppercase tracking-widest text-muted-foreground">
          Add to person <span className="font-normal normal-case">(optional)</span>
        </p>
        {folders.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {folders.map(f => (
              <button
                key={f.id}
                type="button"
                onClick={() => setSelectedFolderId(prev => prev === f.id ? null : f.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-sans transition-all ${
                  selectedFolderId === f.id
                    ? "border-primary bg-primary/10 text-primary font-medium"
                    : "border-border/50 bg-card/50 text-foreground/70 hover:bg-accent/60 hover:border-primary/40"
                }`}
              >
                <User className="h-3 w-3" />
                {f.name}
              </button>
            ))}
          </div>
        ) : (
          <p className="text-xs font-sans text-muted-foreground">
            No people yet.{" "}
            <Link href="/app?view=people" className="underline underline-offset-2 hover:text-foreground transition-colors">
              Create a person
            </Link>{" "}
            to tag this content.
          </p>
        )}
      </div>

      <Tabs defaultValue="youtube" className="w-full">
        <TabsList className="grid grid-cols-3 h-11 bg-card border border-border/50 font-sans p-1">
          <TabsTrigger value="youtube" className="data-[state=active]:bg-background text-xs">
            <Youtube className="mr-1.5 h-3.5 w-3.5" /> YouTube
          </TabsTrigger>
          <TabsTrigger value="url" className="data-[state=active]:bg-background text-xs">
            <Globe className="mr-1.5 h-3.5 w-3.5" /> Web Article
          </TabsTrigger>
          <TabsTrigger value="text" className="data-[state=active]:bg-background text-xs">
            <FileText className="mr-1.5 h-3.5 w-3.5" /> Text
          </TabsTrigger>
        </TabsList>

        <div className="mt-5 border border-border/40 rounded-xl bg-card/30 p-6 md:p-8">

          {/* ── YouTube bulk ── */}
          <TabsContent value="youtube" className="mt-0">
            <div className="space-y-2 mb-6">
              <h2 className="font-serif text-lg">YouTube Transcripts</h2>
              <p className="font-sans text-sm text-muted-foreground">
                Paste one or more YouTube URLs — one per line. All transcripts will be extracted and indexed automatically.
              </p>
            </div>

            <div className="space-y-4 font-sans">
              <div className="space-y-1.5">
                <label className="text-sm font-medium">YouTube URLs</label>
                <Textarea
                  placeholder={"https://youtube.com/watch?v=…\nhttps://youtu.be/…\nhttps://youtube.com/watch?v=…"}
                  className="min-h-[180px] bg-background/50 border-border/50 resize-y font-mono text-sm placeholder:font-sans"
                  value={bulkInput}
                  onChange={e => setBulkInput(e.target.value)}
                  disabled={bulkRunning}
                />
                <p className="text-xs text-muted-foreground">
                  {extractUrls(bulkInput).filter(isYoutubeUrl).length} valid YouTube link(s) detected
                </p>
              </div>

              <div className="flex justify-end">
                <Button onClick={handleBulkYoutube} disabled={bulkRunning || !mentorId || extractUrls(bulkInput).filter(isYoutubeUrl).length === 0}>
                  {bulkRunning
                    ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Processing…</>
                    : <><Youtube className="mr-2 h-4 w-4" /> Extract Transcripts</>
                  }
                </Button>
              </div>

              {jobs.length > 0 && (
                <div className="mt-2 space-y-2">
                  {allDone && (
                    <p className="text-sm font-medium text-foreground mb-3">
                      {doneCount} of {jobs.length} transcripts queued
                      {selectedFolderName && doneCount > 0 && (
                        <span className="text-muted-foreground font-normal ml-1.5">→ {selectedFolderName}</span>
                      )}
                      {failedCount > 0 && <span className="text-destructive ml-2">({failedCount} failed)</span>}
                    </p>
                  )}
                  <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
                    {jobs.map(job => (
                      <div key={job.url} className="flex items-start gap-2.5 text-sm rounded-lg border border-border/30 bg-background/40 px-3 py-2">
                        <span className="mt-0.5 shrink-0">
                          {job.status === "pending" && <Clock className="h-4 w-4 text-muted-foreground" />}
                          {job.status === "processing" && <Loader2 className="h-4 w-4 animate-spin text-primary" />}
                          {job.status === "done" && <CheckCircle2 className="h-4 w-4 text-green-500" />}
                          {job.status === "failed" && <XCircle className="h-4 w-4 text-destructive" />}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-mono text-xs text-muted-foreground">{job.url}</p>
                          {job.status === "failed" && job.error && (
                            <p className="text-xs text-destructive mt-0.5">{job.error}</p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                  {allDone && doneCount > 0 && (
                    <div className="flex justify-end pt-1">
                      <Button variant="outline" size="sm" onClick={() => setLocation("/app")}>
                        Go to Knowledge Base
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </TabsContent>

          {/* ── Web Article ── */}
          <TabsContent value="url" className="mt-0">
            <div className="space-y-2 mb-6">
              <h2 className="font-serif text-lg">Web Article</h2>
              <p className="font-sans text-sm text-muted-foreground">
                Provide a URL to extract and index an article or blog post.
              </p>
            </div>
            <Form {...urlForm}>
              <form onSubmit={urlForm.handleSubmit(onUrlSubmit)} className="space-y-5 font-sans">
                <FormField
                  control={urlForm.control}
                  name="url"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-sm">URL</FormLabel>
                      <FormControl>
                        <Input type="url" placeholder="https://…" className="bg-background/50 border-border/50" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={urlForm.control}
                  name="title"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-sm">Custom Title <span className="text-muted-foreground font-normal">(optional)</span></FormLabel>
                      <FormControl>
                        <Input placeholder="Leave blank to extract from page" className="bg-background/50 border-border/50" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <div className="flex justify-end pt-1">
                  <Button type="submit" disabled={ingestUrl.isPending || !mentorId}>
                    {ingestUrl.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Globe className="mr-2 h-4 w-4" />}
                    Extract Article
                  </Button>
                </div>
              </form>
            </Form>
          </TabsContent>

          {/* ── Text ── */}
          <TabsContent value="text" className="mt-0">
            <div className="space-y-2 mb-6">
              <h2 className="font-serif text-lg">Paste Text</h2>
              <p className="font-sans text-sm text-muted-foreground">
                Paste raw text — books, letters, speeches, notes, transcripts.
              </p>
            </div>
            <Form {...textForm}>
              <form onSubmit={textForm.handleSubmit(onTextSubmit)} className="space-y-5 font-sans">
                <FormField
                  control={textForm.control}
                  name="title"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-sm">Document Title</FormLabel>
                      <FormControl>
                        <Input placeholder="e.g. Meditations — Book I" className="bg-background/50 border-border/50" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={textForm.control}
                  name="content"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-sm">Content</FormLabel>
                      <FormControl>
                        <Textarea
                          placeholder="Paste the source text here…"
                          className="min-h-[280px] bg-background/50 border-border/50 resize-y font-mono text-sm"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <div className="flex justify-end pt-1">
                  <Button type="submit" disabled={ingestText.isPending || !mentorId}>
                    {ingestText.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileText className="mr-2 h-4 w-4" />}
                    Process Text
                  </Button>
                </div>
              </form>
            </Form>
          </TabsContent>
        </div>
      </Tabs>
    </div>
  );
}
