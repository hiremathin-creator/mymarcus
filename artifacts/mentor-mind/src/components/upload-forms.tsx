import { useState, useRef, useEffect } from "react";
import {
  useIngestText,
  useIngestYoutube,
  useIngestTwitter,
  useIngestUrl,
  getListDocumentsQueryKey,
  getListFolderAssignmentsQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Youtube, Loader2, CheckCircle2, XCircle, Clock,
  Upload, BookOpen, Newspaper, MoreHorizontal,
  FileText, Mic, Square, Link,
} from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { useWorkspace } from "@/hooks/use-workspace";
import { cn } from "@/lib/utils";

export type Category = "youtube" | "biographies" | "articles" | "others" | "twitter";

export type JobStatus = "pending" | "processing" | "done" | "failed";
export interface Job { url: string; status: JobStatus; error?: string; }

export function TwitterXIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.74l7.73-8.835L1.254 2.25H8.08l4.259 5.629L18.244 2.25zm-1.161 17.52h1.833L7.084 4.126H5.117L17.083 19.77z" />
    </svg>
  );
}

export function isYoutubeUrl(raw: string): boolean {
  return /(?:youtube\.com\/watch|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/shorts\/)/i.test(raw);
}

export function extractUrls(text: string): string[] {
  return text.split(/[\n,]+/).map(s => s.trim()).filter(s => s.length > 0);
}

export const UPLOAD_CATEGORIES: {
  id: Category;
  label: string;
  description: string;
  icon: React.ReactNode;
  color: string;
}[] = [
  {
    id: "youtube",
    label: "YouTube",
    description: "Paste video links to extract transcripts",
    icon: <Youtube className="h-6 w-6" />,
    color: "hover:border-red-500/40 hover:bg-red-500/5 group-hover:text-red-400",
  },
  {
    id: "biographies",
    label: "Biographies",
    description: "Books, memoirs, life stories",
    icon: <BookOpen className="h-6 w-6" />,
    color: "hover:border-amber-500/40 hover:bg-amber-500/5 group-hover:text-amber-400",
  },
  {
    id: "articles",
    label: "Articles",
    description: "Essays, interviews, blog posts",
    icon: <Newspaper className="h-6 w-6" />,
    color: "hover:border-blue-500/40 hover:bg-blue-500/5 group-hover:text-blue-400",
  },
  {
    id: "others",
    label: "Others",
    description: "Record conversations, notes & anything else",
    icon: <MoreHorizontal className="h-6 w-6" />,
    color: "hover:border-purple-500/40 hover:bg-purple-500/5 group-hover:text-purple-400",
  },
  {
    id: "twitter",
    label: "Twitter / X",
    description: "Import tweets by pasting their URLs",
    icon: <TwitterXIcon className="h-6 w-6" />,
    color: "hover:border-sky-500/40 hover:bg-sky-500/5 group-hover:text-sky-400",
  },
];

// --- YOUTUBE UPLOAD ---
export function YouTubeUpload({ onDone }: { onDone: (docIds: number[]) => void }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const ingestYoutube = useIngestYoutube();
  const { mentorId } = useWorkspace();
  const [bulkInput, setBulkInput] = useState("");
  const [jobs, setJobs] = useState<Job[]>([]);
  const [running, setRunning] = useState(false);
  const collectedIds = useRef<number[]>([]);

  const validUrls = extractUrls(bulkInput).filter(isYoutubeUrl);
  const allDone = jobs.length > 0 && !running;
  const doneCount = jobs.filter(j => j.status === "done").length;
  const failedCount = jobs.filter(j => j.status === "failed").length;

  const handleStart = async () => {
    if (!validUrls.length) return;
    const initial: Job[] = validUrls.map(url => ({ url, status: "pending" }));
    setJobs(initial);
    setRunning(true);
    collectedIds.current = [];

    const updateJob = (url: string, patch: Partial<Job>) =>
      setJobs(prev => prev.map(j => j.url === url ? { ...j, ...patch } : j));

    await Promise.all(validUrls.map(async (url) => {
      updateJob(url, { status: "processing" });
      try {
        await new Promise<void>((resolve, reject) => {
          ingestYoutube.mutate(
            { id: mentorId ?? 0, data: { url, title: undefined } },
            {
              onSuccess: (data) => {
                updateJob(url, { status: "done" });
                collectedIds.current.push((data as { id: number }).id);
                resolve();
              },
              onError: (err) => { updateJob(url, { status: "failed", error: String(err) }); reject(err); },
            }
          );
        });
      } catch { /* captured above */ }
    }));

    setRunning(false);
    queryClient.invalidateQueries({ queryKey: getListDocumentsQueryKey(mentorId ?? 0) });
    queryClient.invalidateQueries({ queryKey: getListFolderAssignmentsQueryKey() });
    if (collectedIds.current.length > 0) {
      toast({ title: "Transcripts queued", description: "YouTube videos are being processed." });
      onDone(collectedIds.current);
    }
  };

  return (
    <div className="space-y-4">
      <Textarea
        placeholder={"https://youtube.com/watch?v=…\nhttps://youtu.be/…"}
        className="min-h-[160px] font-mono text-sm bg-background/50 border-border/50 resize-none placeholder:font-sans"
        value={bulkInput}
        onChange={e => setBulkInput(e.target.value)}
        disabled={running}
      />
      <p className="text-xs text-muted-foreground">{validUrls.length} valid YouTube link(s) detected</p>
      {jobs.length > 0 && (
        <div className="space-y-1.5 max-h-48 overflow-y-auto">
          {allDone && (
            <p className="text-sm font-medium mb-2">
              {doneCount} of {jobs.length} queued
              {failedCount > 0 && <span className="text-destructive ml-2">({failedCount} failed)</span>}
            </p>
          )}
          {jobs.map(job => (
            <div key={job.url} className="flex items-center gap-2 text-xs rounded-md border border-border/30 bg-background/40 px-3 py-2">
              {job.status === "pending" && <Clock className="h-3.5 w-3.5 text-muted-foreground shrink-0" />}
              {job.status === "processing" && <Loader2 className="h-3.5 w-3.5 animate-spin text-primary shrink-0" />}
              {job.status === "done" && <CheckCircle2 className="h-3.5 w-3.5 text-green-500 shrink-0" />}
              {job.status === "failed" && <XCircle className="h-3.5 w-3.5 text-destructive shrink-0" />}
              <span className="font-mono truncate text-muted-foreground">{job.url}</span>
            </div>
          ))}
        </div>
      )}
      <div className="flex justify-end gap-2">
        <Button onClick={handleStart} disabled={running || validUrls.length === 0}>
          {running
            ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Processing…</>
            : <><Youtube className="mr-2 h-4 w-4" />Extract Transcripts</>}
        </Button>
      </div>
    </div>
  );
}

// --- TWITTER UPLOAD ---
export function TwitterUpload({ onDone }: { onDone: (docIds: number[]) => void }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const ingestTwitter = useIngestTwitter();
  const { mentorId } = useWorkspace();
  const [tab, setTab] = useState<"handle" | "url">("handle");

  const [handle, setHandle] = useState("");
  const [maxTweets, setMaxTweets] = useState(200);
  const [urlsText, setUrlsText] = useState("");

  const [phase, setPhase] = useState<"idle" | "submitting" | "polling" | "done" | "failed">("idle");
  const [error, setError] = useState<string | null>(null);
  const [docId, setDocId] = useState<number | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const parsedUrls = urlsText
    .split(/[\n,]+/)
    .map(u => u.trim())
    .filter(u => /(?:twitter\.com|x\.com)\/[A-Za-z0-9_]+\/status\/\d+/.test(u));

  const cleanHandle = handle.replace(/^@/, "").trim();
  const isHandleValid = cleanHandle.length > 0 && /^[A-Za-z0-9_]{1,50}$/.test(cleanHandle);

  const stopPolling = () => {
    if (pollRef.current !== null) { clearInterval(pollRef.current); pollRef.current = null; }
  };

  useEffect(() => () => stopPolling(), []);

  const reset = () => {
    stopPolling();
    setPhase("idle");
    setError(null);
    setDocId(null);
  };

  const startPolling = (id: number, successMsg: string) => {
    pollRef.current = setInterval(async () => {
      try {
        const docs = await queryClient.fetchQuery({
          queryKey: getListDocumentsQueryKey(mentorId ?? 0),
          queryFn: () =>
            fetch(`/api/mentors/${mentorId ?? 0}/documents`)
              .then(r => r.json()) as Promise<{ id: number; status: string; chunkCount: number; errorMessage?: string | null }[]>,
          staleTime: 0,
        });
        const doc = docs.find(d => d.id === id);
        if (!doc) return;
        if (doc.status === "ready") {
          stopPolling();
          queryClient.invalidateQueries({ queryKey: getListDocumentsQueryKey(mentorId ?? 0) });
          queryClient.invalidateQueries({ queryKey: getListFolderAssignmentsQueryKey() });
          toast({ title: "Tweets indexed", description: successMsg });
          setPhase("done");
          onDone([id]);
        } else if (doc.status === "failed") {
          stopPolling();
          setError(doc.errorMessage ?? "Failed to import tweets.");
          setPhase("failed");
          queryClient.invalidateQueries({ queryKey: getListDocumentsQueryKey(mentorId ?? 0) });
          queryClient.invalidateQueries({ queryKey: getListFolderAssignmentsQueryKey() });
        }
      } catch { /* ignore poll errors */ }
    }, 3000);
  };

  const handleImport = () => {
    if (phase !== "idle") return;
    if (tab === "handle" && !isHandleValid) return;
    if (tab === "url" && parsedUrls.length === 0) return;

    setPhase("submitting");
    setError(null);

    const body: { handle?: string; maxTweets?: number; urls?: string[] } =
      tab === "handle"
        ? { handle: cleanHandle, maxTweets }
        : { urls: parsedUrls };

    const successMsg = tab === "handle"
      ? `@${cleanHandle} tweets are ready.`
      : `${parsedUrls.length} tweet${parsedUrls.length !== 1 ? "s" : ""} are ready.`;

    ingestTwitter.mutate(
      { id: mentorId ?? 0, data: body },
      {
        onSuccess: (data) => {
          const id = (data as { id: number }).id;
          setDocId(id);
          setPhase("polling");
          startPolling(id, successMsg);
        },
        onError: (err) => {
          const apiErr = err as { data?: { error?: string }; message?: string };
          setError(apiErr.data?.error ?? apiErr.message ?? String(err));
          setPhase("failed");
        },
      }
    );
  };

  const isLoading = phase === "submitting" || phase === "polling";
  const isDone = phase === "done";
  const isFailed = phase === "failed";
  const canSubmit = tab === "handle" ? isHandleValid : parsedUrls.length > 0;

  return (
    <div className="space-y-4">
      <div className="flex rounded-lg bg-background/40 border border-border/40 p-0.5 gap-0.5">
        {(["handle", "url"] as const).map(t => (
          <button
            key={t}
            onClick={() => { if (!isLoading && !isDone) { setTab(t); setError(null); } }}
            className={cn(
              "flex-1 py-1.5 text-xs font-sans rounded-md transition-colors",
              tab === t
                ? "bg-sky-600/80 text-white"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            {t === "handle" ? "By Handle" : "By URL"}
          </button>
        ))}
      </div>

      {tab === "handle" ? (
        <div className="space-y-3">
          <p className="text-xs font-sans text-muted-foreground">
            Fetch recent tweets from any public account. Requires a Twitter API Basic plan ($100/mo).
          </p>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-xs select-none">@</span>
              <input
                value={handle}
                onChange={e => { setHandle(e.target.value); setError(null); if (isFailed) setPhase("idle"); }}
                placeholder="naval"
                disabled={isLoading || isDone}
                className="w-full bg-background/50 border border-border/50 rounded-md pl-6 pr-3 py-2 text-sm font-mono outline-none focus:ring-1 focus:ring-sky-500/60 disabled:opacity-50"
              />
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="text-xs text-muted-foreground">Max</span>
              <input
                type="number"
                min={1}
                max={1000}
                value={maxTweets}
                onChange={e => setMaxTweets(Math.max(1, Math.min(1000, parseInt(e.target.value) || 200)))}
                disabled={isLoading || isDone}
                className="w-20 bg-background/50 border border-border/50 rounded-md px-2 py-2 text-sm text-center outline-none focus:ring-1 focus:ring-sky-500/60 disabled:opacity-50"
              />
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-xs font-sans text-muted-foreground">
            Paste tweet URLs — one per line. Works with twitter.com and x.com links.
          </p>
          <textarea
            value={urlsText}
            onChange={e => { setUrlsText(e.target.value); setError(null); if (isFailed) setPhase("idle"); }}
            placeholder={"https://twitter.com/naval/status/1002103360646823936\nhttps://x.com/naval/status/1003353497082535936"}
            disabled={isLoading || isDone}
            rows={5}
            className="w-full bg-background/50 border border-border/50 rounded-md px-3 py-2 text-xs font-mono outline-none focus:ring-1 focus:ring-sky-500/60 disabled:opacity-50 resize-none leading-relaxed"
          />
          {parsedUrls.length > 0 && (
            <p className="text-[11px] font-sans text-sky-400/80">
              {parsedUrls.length} valid tweet URL{parsedUrls.length !== 1 ? "s" : ""} detected
            </p>
          )}
        </div>
      )}

      {isFailed && error && (
        <div className="flex items-start gap-2 p-3 rounded-lg bg-destructive/10 border border-destructive/20">
          <XCircle className="h-4 w-4 text-destructive shrink-0 mt-0.5" />
          <p className="text-xs font-sans text-destructive leading-relaxed">{error}</p>
        </div>
      )}

      {isDone && (
        <div className="flex items-center gap-2 p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/20">
          <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
          <p className="text-xs font-sans text-emerald-500">Tweets imported. Find them in the person's Twitter folder.</p>
        </div>
      )}

      <div className="flex justify-end gap-2">
        {isFailed && (
          <Button variant="outline" size="sm" onClick={reset}>
            Try again
          </Button>
        )}
        <Button
          onClick={handleImport}
          disabled={isLoading || !canSubmit || isDone}
          className="bg-sky-600 hover:bg-sky-700 text-white"
        >
          {isLoading
            ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />{phase === "submitting" ? "Queuing…" : "Importing…"}</>
            : <><TwitterXIcon className="mr-2 h-4 w-4" />Import Tweets</>}
        </Button>
      </div>
    </div>
  );
}

// --- OTHERS UPLOAD (record + notes + url) ---
export function OthersUpload({ onDone }: { onDone: (docIds: number[]) => void }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const ingestText = useIngestText();
  const ingestUrlMut = useIngestUrl();
  const { mentorId } = useWorkspace();

  const [urlInput, setUrlInput] = useState("");
  const [urlTitle, setUrlTitle] = useState("");

  const [recPhase, setRecPhase] = useState<"idle" | "recording" | "uploading" | "done" | "failed">("idle");
  const [recTitle, setRecTitle] = useState("");
  const [recSeconds, setRecSeconds] = useState(0);
  const [recError, setRecError] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const [noteTitle, setNoteTitle] = useState("");
  const [noteContent, setNoteContent] = useState("");

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: getListDocumentsQueryKey(mentorId ?? 0) });
    queryClient.invalidateQueries({ queryKey: getListFolderAssignmentsQueryKey() });
  };

  const handleUrlSubmit = () => {
    const url = urlInput.trim();
    if (!url) return;
    ingestUrlMut.mutate(
      { id: mentorId ?? 0, data: { url, title: urlTitle.trim() || undefined } },
      {
        onSuccess: (data) => {
          invalidate();
          toast({ title: "URL queued", description: "Scraping and indexing the page…" });
          onDone([(data as { id: number }).id]);
        },
        onError: () => toast({ variant: "destructive", title: "Failed", description: "Could not scrape that URL. Make sure it's a public article page." }),
      }
    );
  };

  const formatTime = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

  const startRecording = async () => {
    setRecError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream, { mimeType: MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" : "audio/mp4" });
      chunksRef.current = [];
      mr.ondataavailable = e => { if (e.data.size > 0) chunksRef.current.push(e.data); };
      mr.onstop = () => stream.getTracks().forEach(t => t.stop());
      mr.start(250);
      mediaRecorderRef.current = mr;
      setRecSeconds(0);
      setRecPhase("recording");
      timerRef.current = setInterval(() => setRecSeconds(s => s + 1), 1000);
    } catch {
      setRecError("Microphone access denied. Please allow microphone access and try again.");
    }
  };

  const stopRecording = () => {
    if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
    mediaRecorderRef.current?.stop();
    setRecPhase("uploading");
    setTimeout(() => uploadAudio(), 400);
  };

  const uploadAudio = async () => {
    const blob = new Blob(chunksRef.current, { type: chunksRef.current[0]?.type || "audio/webm" });
    if (blob.size < 1000) {
      setRecError("Recording too short — please record at least a few seconds.");
      setRecPhase("idle");
      return;
    }
    const ext = blob.type.includes("mp4") ? "mp4" : "webm";
    const formData = new FormData();
    formData.append("audio", blob, `recording.${ext}`);
    const title = recTitle.trim() || `Recording ${new Date().toLocaleDateString()}`;
    formData.append("title", title);
    try {
      const res = await fetch(`/api/mentors/${mentorId ?? 0}/ingest/audio`, { method: "POST", body: formData });
      if (!res.ok) throw new Error(await res.text());
      const doc = await res.json() as { id: number };
      invalidate();
      toast({ title: "Transcribing…", description: "Your recording is being transcribed and indexed." });
      setRecPhase("done");
      onDone([doc.id]);
    } catch (err) {
      setRecError(String(err));
      setRecPhase("failed");
    }
  };

  const handleNoteSubmit = () => {
    if (!noteTitle.trim() || noteContent.trim().length < 10) return;
    ingestText.mutate(
      { id: mentorId ?? 0, data: { title: noteTitle.trim(), content: noteContent.trim() } },
      {
        onSuccess: (data) => {
          invalidate();
          toast({ title: "Note saved", description: "Your note is being indexed." });
          onDone([(data as { id: number }).id]);
        },
        onError: () => toast({ variant: "destructive", title: "Failed", description: "Could not save the note." }),
      }
    );
  };

  return (
    <Tabs defaultValue="record" className="w-full">
      <TabsList className="grid grid-cols-3 h-9 bg-card border border-border/50 font-sans p-0.5 mb-5">
        <TabsTrigger value="record" className="text-xs data-[state=active]:bg-background h-7">
          <Mic className="mr-1.5 h-3.5 w-3.5" /> Record
        </TabsTrigger>
        <TabsTrigger value="notes" className="text-xs data-[state=active]:bg-background h-7">
          <FileText className="mr-1.5 h-3.5 w-3.5" /> Notes
        </TabsTrigger>
        <TabsTrigger value="url" className="text-xs data-[state=active]:bg-background h-7">
          <Link className="mr-1.5 h-3.5 w-3.5" /> URL
        </TabsTrigger>
      </TabsList>

      <TabsContent value="record" className="mt-0 space-y-4">
        <input
          value={recTitle}
          onChange={e => setRecTitle(e.target.value)}
          placeholder="Conversation title (optional)"
          disabled={recPhase === "recording" || recPhase === "uploading"}
          className="w-full bg-background/50 border border-border/50 rounded-md px-3 py-2 text-sm font-sans outline-none focus:ring-1 focus:ring-primary/60 disabled:opacity-50"
        />
        <div className="flex flex-col items-center gap-4 py-6">
          {recPhase === "idle" || recPhase === "failed" ? (
            <button
              onClick={startRecording}
              className="w-20 h-20 rounded-full bg-primary/10 border-2 border-primary/40 flex items-center justify-center hover:bg-primary/20 transition-all hover:scale-105 active:scale-95"
            >
              <Mic className="h-8 w-8 text-primary" />
            </button>
          ) : recPhase === "recording" ? (
            <button
              onClick={stopRecording}
              className="w-20 h-20 rounded-full bg-destructive/10 border-2 border-destructive/50 flex items-center justify-center hover:bg-destructive/20 transition-all relative"
            >
              <span className="absolute inset-0 rounded-full bg-destructive/20 animate-ping" />
              <Square className="h-7 w-7 text-destructive fill-destructive" />
            </button>
          ) : recPhase === "uploading" ? (
            <div className="w-20 h-20 rounded-full bg-muted/30 border-2 border-border/50 flex items-center justify-center">
              <Loader2 className="h-8 w-8 text-muted-foreground animate-spin" />
            </div>
          ) : (
            <div className="w-20 h-20 rounded-full bg-emerald-500/10 border-2 border-emerald-500/30 flex items-center justify-center">
              <CheckCircle2 className="h-8 w-8 text-emerald-500" />
            </div>
          )}
          <div className="text-center space-y-1">
            {recPhase === "idle" && <p className="text-sm font-sans text-muted-foreground">Tap to start recording</p>}
            {recPhase === "recording" && (
              <>
                <p className="font-mono text-2xl text-foreground tabular-nums">{formatTime(recSeconds)}</p>
                <p className="text-xs font-sans text-muted-foreground">Tap the stop button when done</p>
              </>
            )}
            {recPhase === "uploading" && <p className="text-sm font-sans text-muted-foreground">Transcribing…</p>}
            {recPhase === "done" && <p className="text-sm font-sans text-emerald-500">Transcription complete!</p>}
            {recPhase === "failed" && <p className="text-xs font-sans text-muted-foreground">Try again</p>}
          </div>
        </div>
        {recError && (
          <div className="flex items-start gap-2 p-3 rounded-lg bg-destructive/10 border border-destructive/20">
            <XCircle className="h-4 w-4 text-destructive shrink-0 mt-0.5" />
            <p className="text-xs font-sans text-destructive leading-relaxed">{recError}</p>
          </div>
        )}
        <p className="text-[10px] font-sans text-muted-foreground text-center leading-relaxed">
          Conversation will be transcribed and indexed into your knowledge base
        </p>
      </TabsContent>

      <TabsContent value="notes" className="mt-0 space-y-4">
        <input
          value={noteTitle}
          onChange={e => setNoteTitle(e.target.value)}
          placeholder="Note title *"
          className="w-full bg-background/50 border border-border/50 rounded-md px-3 py-2 text-sm font-sans outline-none focus:ring-1 focus:ring-primary/60"
        />
        <Textarea
          value={noteContent}
          onChange={e => setNoteContent(e.target.value)}
          placeholder="Paste or type your notes here…"
          className="min-h-[140px] resize-none bg-background/50 border-border/50 text-sm font-sans"
        />
        <div className="flex justify-end">
          <Button
            size="sm"
            className="font-sans text-xs"
            onClick={handleNoteSubmit}
            disabled={!noteTitle.trim() || noteContent.trim().length < 10 || ingestText.isPending}
          >
            {ingestText.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : null}
            Save Note
          </Button>
        </div>
      </TabsContent>

      <TabsContent value="url" className="mt-0 space-y-3">
        <input
          value={urlInput}
          onChange={e => setUrlInput(e.target.value)}
          placeholder="https://example.com/article"
          type="url"
          className="w-full bg-background/50 border border-border/50 rounded-md px-3 py-2 text-sm font-sans outline-none focus:ring-1 focus:ring-primary/60"
        />
        <input
          value={urlTitle}
          onChange={e => setUrlTitle(e.target.value)}
          placeholder="Custom title (optional — we'll detect it automatically)"
          className="w-full bg-background/50 border border-border/50 rounded-md px-3 py-2 text-sm font-sans outline-none focus:ring-1 focus:ring-primary/60"
        />
        <p className="text-xs text-muted-foreground">Works best on articles, blog posts, and interviews. Paywalled or JavaScript-heavy pages may not scrape correctly.</p>
        <div className="flex justify-end">
          <Button
            size="sm"
            className="font-sans text-xs"
            onClick={handleUrlSubmit}
            disabled={ingestUrlMut.isPending || !urlInput.trim()}
          >
            {ingestUrlMut.isPending
              ? <><Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />Scraping…</>
              : <><Link className="h-3.5 w-3.5 mr-1.5" />Scrape URL</>}
          </Button>
        </div>
      </TabsContent>
    </Tabs>
  );
}

// --- CONTENT UPLOAD (url / text / file) ---
export function ContentUpload({
  category,
  onDone,
}: {
  category: Exclude<Category, "youtube" | "twitter">;
  onDone: (docIds: number[]) => void;
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const ingestText = useIngestText();
  const ingestUrlMut = useIngestUrl();
  const { mentorId } = useWorkspace();
  const [urlInput, setUrlInput] = useState("");
  const [urlTitle, setUrlTitle] = useState("");
  const [textTitle, setTextTitle] = useState("");
  const [textContent, setTextContent] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [fileTitle, setFileTitle] = useState("");
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: getListDocumentsQueryKey(mentorId ?? 0) });
    queryClient.invalidateQueries({ queryKey: getListFolderAssignmentsQueryKey() });
  };

  const handleUrlSubmit = () => {
    const url = urlInput.trim();
    if (!url) return;
    ingestUrlMut.mutate(
      { id: mentorId ?? 0, data: { url, title: urlTitle.trim() || undefined } },
      {
        onSuccess: (data) => {
          invalidate();
          toast({ title: "URL queued", description: "Scraping and indexing the page…" });
          onDone([(data as { id: number }).id]);
        },
        onError: () => toast({ variant: "destructive", title: "Failed", description: "Could not scrape that URL. Make sure it's a public article page." }),
      }
    );
  };

  const handleTextSubmit = () => {
    if (!textTitle.trim() || textContent.trim().length < 50) return;
    ingestText.mutate(
      { id: mentorId ?? 0, data: { title: textTitle.trim(), content: textContent.trim() } },
      {
        onSuccess: (data) => {
          invalidate();
          toast({ title: "Text queued", description: "Your content is being indexed." });
          onDone([(data as { id: number }).id]);
        },
        onError: () => toast({ variant: "destructive", title: "Failed", description: "Could not process the text." }),
      }
    );
  };

  const handleFileUpload = async () => {
    if (!file) return;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      if (fileTitle.trim()) formData.append("title", fileTitle.trim());
      const res = await fetch(`/api/mentors/${mentorId ?? 0}/ingest/file`, {
        method: "POST",
        body: formData,
      });
      if (!res.ok) throw new Error(await res.text());
      const doc = await res.json() as { id: number };
      invalidate();
      toast({ title: "File queued", description: `${file.name} is being processed.` });
      onDone([doc.id]);
    } catch (err) {
      toast({ variant: "destructive", title: "Upload failed", description: String(err) });
    } finally {
      setUploading(false);
    }
  };

  const label = UPLOAD_CATEGORIES.find(c => c.id === category)?.label ?? category;

  return (
    <Tabs defaultValue="url" className="w-full">
      <TabsList className="grid grid-cols-3 h-9 bg-card border border-border/50 font-sans p-0.5 mb-5">
        <TabsTrigger value="url" className="text-xs data-[state=active]:bg-background h-7">
          <Link className="mr-1.5 h-3.5 w-3.5" /> URL
        </TabsTrigger>
        <TabsTrigger value="file" className="text-xs data-[state=active]:bg-background h-7">
          <Upload className="mr-1.5 h-3.5 w-3.5" /> Upload File
        </TabsTrigger>
        <TabsTrigger value="text" className="text-xs data-[state=active]:bg-background h-7">
          <FileText className="mr-1.5 h-3.5 w-3.5" /> Paste Text
        </TabsTrigger>
      </TabsList>
      <TabsContent value="url" className="mt-0 space-y-3">
        <input
          value={urlInput}
          onChange={e => setUrlInput(e.target.value)}
          placeholder="https://example.com/article"
          type="url"
          className="w-full bg-background/50 border border-border/50 rounded-md px-3 py-2 text-sm font-sans outline-none focus:ring-1 focus:ring-primary/60"
        />
        <input
          value={urlTitle}
          onChange={e => setUrlTitle(e.target.value)}
          placeholder="Custom title (optional — we'll detect it automatically)"
          className="w-full bg-background/50 border border-border/50 rounded-md px-3 py-2 text-sm font-sans outline-none focus:ring-1 focus:ring-primary/60"
        />
        <p className="text-xs text-muted-foreground">Works best on articles, blog posts, and interviews. Paywalled or JavaScript-heavy pages may not scrape correctly.</p>
        <div className="flex justify-end">
          <Button
            onClick={handleUrlSubmit}
            disabled={ingestUrlMut.isPending || !urlInput.trim()}
          >
            {ingestUrlMut.isPending
              ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Scraping…</>
              : <><Link className="mr-2 h-4 w-4" />Scrape URL</>}
          </Button>
        </div>
      </TabsContent>
      <TabsContent value="file" className="mt-0 space-y-4">
        <div
          onClick={() => fileRef.current?.click()}
          className="border-2 border-dashed border-border/50 hover:border-primary/40 rounded-xl p-8 text-center cursor-pointer transition-colors group"
        >
          <Upload className="h-8 w-8 text-muted-foreground mx-auto mb-3 group-hover:text-primary/60 transition-colors" />
          {file
            ? <p className="text-sm font-medium text-foreground">{file.name}</p>
            : <>
                <p className="text-sm font-medium text-foreground">Click to upload a file</p>
                <p className="text-xs text-muted-foreground mt-1">PDF, TXT, DOCX, MD supported · up to 50 MB</p>
              </>
          }
          <input
            ref={fileRef}
            type="file"
            accept=".pdf,.txt,.md,.docx,.doc,.csv"
            className="hidden"
            onChange={e => {
              const f = e.target.files?.[0];
              if (f) { setFile(f); setFileTitle(f.name.replace(/\.[^.]+$/, "")); }
            }}
          />
        </div>
        {file && (
          <input
            value={fileTitle}
            onChange={e => setFileTitle(e.target.value)}
            placeholder="Document title (optional)"
            className="w-full bg-background/50 border border-border/50 rounded-md px-3 py-2 text-sm font-sans outline-none focus:ring-1 focus:ring-primary/60"
          />
        )}
        <div className="flex justify-end">
          <Button onClick={handleFileUpload} disabled={!file || uploading}>
            {uploading
              ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Uploading…</>
              : <><Upload className="mr-2 h-4 w-4" />Upload to {label}</>}
          </Button>
        </div>
      </TabsContent>
      <TabsContent value="text" className="mt-0 space-y-4">
        <input
          value={textTitle}
          onChange={e => setTextTitle(e.target.value)}
          placeholder="Document title (required)"
          className="w-full bg-background/50 border border-border/50 rounded-md px-3 py-2 text-sm font-sans outline-none focus:ring-1 focus:ring-primary/60"
        />
        <Textarea
          value={textContent}
          onChange={e => setTextContent(e.target.value)}
          placeholder="Paste the text content here…"
          className="min-h-[200px] font-mono text-sm bg-background/50 border-border/50 resize-none"
        />
        <p className="text-xs text-muted-foreground">Minimum 50 characters required</p>
        <div className="flex justify-end">
          <Button
            onClick={handleTextSubmit}
            disabled={ingestText.isPending || !textTitle.trim() || textContent.trim().length < 50}
          >
            {ingestText.isPending
              ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Processing…</>
              : <><FileText className="mr-2 h-4 w-4" />Add to {label}</>}
          </Button>
        </div>
      </TabsContent>
    </Tabs>
  );
}
