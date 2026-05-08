import { useState } from "react";
import { useParams, useLocation } from "wouter";
import { 
  useGetMentor, 
  useIngestText, 
  useIngestUrl, 
  useIngestYoutube,
  getGetMentorQueryKey,
  getListDocumentsQueryKey,
  getGetMentorStatsQueryKey
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { ArrowLeft, FileText, Globe, Youtube, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";

const textSchema = z.object({
  title: z.string().min(3, "Title is required"),
  content: z.string().min(50, "Content must be at least 50 characters long for meaningful extraction."),
});

const urlSchema = z.object({
  title: z.string().optional(),
  url: z.string().url("Please enter a valid URL"),
});

const youtubeSchema = z.object({
  title: z.string().optional(),
  url: z.string().url("Please enter a valid YouTube URL"),
});

export default function MentorIngest() {
  const params = useParams();
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const mentorId = Number(params.id);

  const { data: mentor, isLoading } = useGetMentor(mentorId, {
    query: { enabled: !!mentorId, queryKey: getGetMentorQueryKey(mentorId) }
  });

  const ingestText = useIngestText();
  const ingestUrl = useIngestUrl();
  const ingestYoutube = useIngestYoutube();

  const handleSuccess = (source: string) => {
    queryClient.invalidateQueries({ queryKey: getListDocumentsQueryKey(mentorId) });
    queryClient.invalidateQueries({ queryKey: getGetMentorQueryKey(mentorId) });
    queryClient.invalidateQueries({ queryKey: getGetMentorStatsQueryKey(mentorId) });
    toast({
      title: "Document queued",
      description: `${source} has been added to the processing queue.`,
    });
    setLocation(`/mentors/${mentorId}`);
  };

  const handleError = () => {
    toast({
      variant: "destructive",
      title: "Ingestion failed",
      description: "Could not process this content. Please check the inputs and try again.",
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
      { id: mentorId, data: { title: data.title, content: data.content } },
      { onSuccess: () => handleSuccess("Text document"), onError: handleError }
    );
  };

  const onUrlSubmit = (data: z.infer<typeof urlSchema>) => {
    ingestUrl.mutate(
      { id: mentorId, data: { url: data.url, title: data.title } },
      { onSuccess: () => handleSuccess("Web article"), onError: handleError }
    );
  };

  const onYoutubeSubmit = (data: z.infer<typeof youtubeSchema>) => {
    ingestYoutube.mutate(
      { id: mentorId, data: { url: data.url, title: data.title } },
      { onSuccess: () => handleSuccess("YouTube transcript"), onError: handleError }
    );
  };

  if (isLoading) {
    return <div className="flex justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div>;
  }

  if (!mentor) return <div>Mentor not found</div>;

  return (
    <div className="max-w-3xl mx-auto space-y-8">
      <div className="space-y-4">
        <Link href={`/mentors/${mentor.id}`} className="inline-flex items-center text-sm font-sans text-muted-foreground hover:text-foreground transition-colors mb-2">
          <ArrowLeft className="h-3.5 w-3.5 mr-1" />
          Back to {mentor.name}
        </Link>
        <h1 className="text-3xl font-serif text-foreground">Impart Knowledge</h1>
        <p className="text-muted-foreground font-sans">
          Provide source material to shape {mentor.name}'s perspective and ground their answers.
        </p>
      </div>

      <Tabs defaultValue="text" className="w-full">
        <TabsList className="grid grid-cols-3 h-12 bg-card border border-border/50 font-sans p-1">
          <TabsTrigger value="text" className="data-[state=active]:bg-background">
            <FileText className="mr-2 h-4 w-4" /> Text
          </TabsTrigger>
          <TabsTrigger value="url" className="data-[state=active]:bg-background">
            <Globe className="mr-2 h-4 w-4" /> Web Article
          </TabsTrigger>
          <TabsTrigger value="youtube" className="data-[state=active]:bg-background">
            <Youtube className="mr-2 h-4 w-4" /> YouTube
          </TabsTrigger>
        </TabsList>

        <div className="mt-6 border border-border/40 rounded-lg bg-card/30 p-6 md:p-8">
          <TabsContent value="text" className="mt-0">
            <div className="space-y-4 mb-6">
              <h2 className="font-serif text-xl">Direct Text Input</h2>
              <p className="font-sans text-sm text-muted-foreground">
                Paste raw text from books, letters, speeches, or private notes.
              </p>
            </div>
            <Form {...textForm}>
              <form onSubmit={textForm.handleSubmit(onTextSubmit)} className="space-y-6 font-sans">
                <FormField
                  control={textForm.control}
                  name="title"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Document Title</FormLabel>
                      <FormControl>
                        <Input placeholder="e.g. Meditations - Book I" className="bg-background/50 border-border/50" {...field} />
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
                      <FormLabel>Content</FormLabel>
                      <FormControl>
                        <Textarea 
                          placeholder="Paste the source text here..."
                          className="min-h-[300px] bg-background/50 border-border/50 resize-y font-mono text-sm"
                          {...field} 
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <div className="flex justify-end pt-2">
                  <Button type="submit" disabled={ingestText.isPending}>
                    {ingestText.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileText className="mr-2 h-4 w-4" />}
                    Process Text
                  </Button>
                </div>
              </form>
            </Form>
          </TabsContent>

          <TabsContent value="url" className="mt-0">
            <div className="space-y-4 mb-6">
              <h2 className="font-serif text-xl">Web Extraction</h2>
              <p className="font-sans text-sm text-muted-foreground">
                Provide a URL to scrape an article, blog post, or public essay.
              </p>
            </div>
            <Form {...urlForm}>
              <form onSubmit={urlForm.handleSubmit(onUrlSubmit)} className="space-y-6 font-sans">
                <FormField
                  control={urlForm.control}
                  name="url"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Article URL</FormLabel>
                      <FormControl>
                        <Input type="url" placeholder="https://..." className="bg-background/50 border-border/50" {...field} />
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
                      <FormLabel>Custom Title (Optional)</FormLabel>
                      <FormControl>
                        <Input placeholder="Leave blank to extract from page" className="bg-background/50 border-border/50" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <div className="flex justify-end pt-2">
                  <Button type="submit" disabled={ingestUrl.isPending}>
                    {ingestUrl.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Globe className="mr-2 h-4 w-4" />}
                    Extract Article
                  </Button>
                </div>
              </form>
            </Form>
          </TabsContent>

          <TabsContent value="youtube" className="mt-0">
            <div className="space-y-4 mb-6">
              <h2 className="font-serif text-xl">YouTube Transcript</h2>
              <p className="font-sans text-sm text-muted-foreground">
                Extract the transcript from a YouTube video (must have closed captions available).
              </p>
            </div>
            <Form {...youtubeForm}>
              <form onSubmit={youtubeForm.handleSubmit(onYoutubeSubmit)} className="space-y-6 font-sans">
                <FormField
                  control={youtubeForm.control}
                  name="url"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>YouTube Video URL</FormLabel>
                      <FormControl>
                        <Input type="url" placeholder="https://youtube.com/watch?v=..." className="bg-background/50 border-border/50" {...field} />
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
                      <FormLabel>Custom Title (Optional)</FormLabel>
                      <FormControl>
                        <Input placeholder="Leave blank to use video title" className="bg-background/50 border-border/50" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <div className="flex justify-end pt-2">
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
