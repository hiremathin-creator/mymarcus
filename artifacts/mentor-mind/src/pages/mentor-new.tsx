import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useLocation } from "wouter";
import { useCreateMentor, getListMentorsQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Loader2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { Link } from "wouter";

import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const formSchema = z.object({
  name: z.string().min(2, "Name must be at least 2 characters."),
  description: z.string().min(10, "Provide a meaningful description (at least 10 characters)."),
  imageUrl: z.string().url("Must be a valid URL").optional().or(z.literal("")),
});

export default function MentorNew() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const createMentor = useCreateMentor();

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      name: "",
      description: "",
      imageUrl: "",
    },
  });

  function onSubmit(values: z.infer<typeof formSchema>) {
    createMentor.mutate(
      {
        data: {
          name: values.name,
          description: values.description,
          imageUrl: values.imageUrl || null,
        },
      },
      {
        onSuccess: (mentor) => {
          queryClient.invalidateQueries({ queryKey: getListMentorsQueryKey() });
          toast({
            title: "Mentor added",
            description: `${mentor.name} has been added to your study.`,
          });
          setLocation(`/mentors/${mentor.id}`);
        },
        onError: () => {
          toast({
            variant: "destructive",
            title: "Failed to add mentor",
            description: "An error occurred while creating this profile.",
          });
        },
      }
    );
  }

  return (
    <div className="max-w-2xl mx-auto space-y-8">
      <div className="flex items-center gap-4">
        <Link href="/" className="inline-flex items-center justify-center rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 hover:bg-accent hover:text-accent-foreground h-9 w-9">
          <ArrowLeft className="h-4 w-4" />
          <span className="sr-only">Back</span>
        </Link>
        <div className="space-y-1">
          <h1 className="text-3xl font-serif text-foreground">Summon a Mind</h1>
          <p className="text-muted-foreground font-sans">Establish the identity of your new mentor.</p>
        </div>
      </div>

      <Card className="bg-card/50 border-border/50 shadow-none">
        <CardHeader>
          <CardTitle className="font-serif">Identity Profile</CardTitle>
          <CardDescription className="font-sans">
            This information will be used to contextualize the persona during consultations.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6 font-sans">
              <FormField
                control={form.control}
                name="name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Name</FormLabel>
                    <FormControl>
                      <Input placeholder="e.g. Marcus Aurelius" className="bg-background/50 border-border/50" {...field} />
                    </FormControl>
                    <FormDescription>
                      The recognized name of the individual.
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="description"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Description</FormLabel>
                    <FormControl>
                      <Textarea 
                        placeholder="Roman Emperor and Stoic philosopher. Author of Meditations..."
                        className="min-h-[120px] bg-background/50 border-border/50 resize-y"
                        {...field} 
                      />
                    </FormControl>
                    <FormDescription>
                      A brief overview of their background, domain expertise, and core philosophy.
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="imageUrl"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Portrait URL (Optional)</FormLabel>
                    <FormControl>
                      <Input placeholder="https://example.com/portrait.jpg" className="bg-background/50 border-border/50" {...field} />
                    </FormControl>
                    <FormDescription>
                      A link to an image of the mentor.
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <div className="flex justify-end gap-4 pt-4">
                <Link href="/" className="inline-flex items-center justify-center rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 hover:bg-accent hover:text-accent-foreground h-9 px-4 py-2">
                  Cancel
                </Link>
                <Button type="submit" disabled={createMentor.isPending}>
                  {createMentor.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Create Profile
                </Button>
              </div>
            </form>
          </Form>
        </CardContent>
      </Card>
    </div>
  );
}
