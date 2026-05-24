import { useState } from "react";
import { useLocation } from "wouter";
import {
  useIngestText,
  useIngestUrl,
  useIngestYoutube,
  getListDocumentsQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { Link } from "wouter";
import { ArrowLeft, FileText, Globe, Youtube, Loader2 } from "lucide-react";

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

const WORKSPACE_MENTOR_ID = 1;

const textSchema = z.object({
  title: z.string().min(3, "Title is required"),
  content: z.string().min(50, "Content must be at least 50 characters long."),
});

const urlSchema = z.object({
  title: z.string().optional(),
  url: z.string().url("Please enter a valid URL"),
});

const youtubeSchema = z.object({
  title: z.string().optional(),
  url: z.string().url("Please enter a valid YouTube URL"),
});

export default function Ingest() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const ingestText = useIngestText();
  const ingestUrl = useIngestUrl();
  const ingestYoutube = useIngestYoutube();

  const handleSuccess = (source: string) => {
    queryClient.invalidateQueries({ queryKey: getListDocumentsQueryKey(WORKSPACE_MENTOR_ID) });
    toast({
      title: "Document queued",
      description: `${source} is being processed and will be ready shortly.`,
    });
    setLocation("/");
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

  const youtubeForm = useForm<z.infer<typeof youtubeSchema>>({
    resolver: zodResolver(youtubeSchema),
    defaultValues: { title: "", url: "" },
  });

  const onTextSubmit = (data: z.infer<typeof textSchema>) => {
    ingestText.mutate(
      { id: WORKSPACE_MENTOR_ID, data: { title: data.title, content: data.content } },
      { onSuccess: () => handleSuccess("Text document"), onError: handleError }
    );
  };

  const onUrlSubmit = (data: z.infer<typeof urlSchema>) => {
    ingestUrl.mutate(
      { id: WORKSPACE_MENTOR_ID, data: { url: data.url, title: data.title } },
      { onSuccess: () => handleSuccess("Web article"), onError: handleError }
    );
  };

  const onYoutubeSubmit = (data: z.infer<typeof youtubeSchema>) => {
    ingestYoutube.mutate(
      { id: WORKSPACE_MENTOR_ID, data: { url: data.url, title: data.title } },
      { onSuccess: () => handleSuccess("YouTube transcript"), onError: handleError }
    );
  };

  return (
    <div className="max-w-3xl mx-auto px-4 py-10 space-y-8">
      <div className="space-y-3">
        <Link href="/" className="inline-flex items-center text-sm font-sans text-muted-foreground hover:text-foreground transition-colors">
          <ArrowLeft className="h-3.5 w-3.5 mr-1.5" />
          Back
        </Link>
        <h1 className="text-3xl font-serif text-foreground">Add Content</h1>
        <p className="text-muted-foreground font-sans text-sm leading-relaxed">
          Upload documents to your knowledge base. Questions will be answered strictly from this material.
        </p>
      </div>

      <Tabs defaultValue="text" className="w-full">
        <TabsList className="grid grid-cols-3 h-11 bg-card border border-border/50 font-sans p-1">
          <TabsTrigger value="text" className="data-[state=active]:bg-background text-xs">
            <FileText className="mr-1.5 h-3.5 w-3.5" /> Text
          </TabsTrigger>
          <TabsTrigger value="url" className="data-[state=active]:bg-background text-xs">
            <Globe className="mr-1.5 h-3.5 w-3.5" /> Web Article
          </TabsTrigger>
          <TabsTrigger value="youtube" className="data-[state=active]:bg-background text-xs">
            <Youtube className="mr-1.5 h-3.5 w-3.5" /> YouTube
          </TabsTrigger>
        </TabsList>

        <div className="mt-5 border border-border/40 rounded-xl bg-card/30 p-6 md:p-8">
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
                  <Button type="submit" disabled={ingestText.isPending}>
                    {ingestText.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileText className="mr-2 h-4 w-4" />}
                    Process Text
                  </Button>
                </div>
              </form>
            </Form>
          </TabsContent>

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
                  <Button type="submit" disabled={ingestUrl.isPending}>
                    {ingestUrl.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Globe className="mr-2 h-4 w-4" />}
                    Extract Article
                  </Button>
                </div>
              </form>
            </Form>
          </TabsContent>

          <TabsContent value="youtube" className="mt-0">
            <div className="space-y-2 mb-6">
              <h2 className="font-serif text-lg">YouTube Transcript</h2>
              <p className="font-sans text-sm text-muted-foreground">
                Extract the transcript from a YouTube video (requires closed captions).
              </p>
            </div>
            <Form {...youtubeForm}>
              <form onSubmit={youtubeForm.handleSubmit(onYoutubeSubmit)} className="space-y-5 font-sans">
                <FormField
                  control={youtubeForm.control}
                  name="url"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-sm">YouTube URL</FormLabel>
                      <FormControl>
                        <Input type="url" placeholder="https://youtube.com/watch?v=…" className="bg-background/50 border-border/50" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={youtubeForm.control}
                  name="title"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-sm">Custom Title <span className="text-muted-foreground font-normal">(optional)</span></FormLabel>
                      <FormControl>
                        <Input placeholder="Leave blank to use video title" className="bg-background/50 border-border/50" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <div className="flex justify-end pt-1">
                  <Button type="submit" disabled={ingestYoutube.isPending}>
                    {ingestYoutube.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Youtube className="mr-2 h-4 w-4" />}
                    Extract Transcript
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
