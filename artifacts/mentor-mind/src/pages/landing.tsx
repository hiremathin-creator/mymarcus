import { Link } from "wouter";
import { BookOpen, Brain, Shield, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function Landing() {
  return (
    <div className="min-h-[100dvh] bg-background flex flex-col">
      {/* Nav */}
      <header className="border-b border-border/40 bg-background/95 backdrop-blur sticky top-0 z-50">
        <div className="max-w-5xl mx-auto px-4 h-14 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-sm bg-primary text-primary-foreground text-xs font-bold font-serif">
              M
            </div>
            <span className="font-serif text-base tracking-wide text-foreground">MyMarcus</span>
          </div>
          <div className="flex items-center gap-2">
            <Link href="/sign-in">
              <Button variant="ghost" size="sm" className="font-sans text-xs text-muted-foreground hover:text-foreground">
                Sign in
              </Button>
            </Link>
            <Link href="/sign-up">
              <Button size="sm" className="font-sans text-xs">
                Get started
              </Button>
            </Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <main className="flex-1 flex flex-col items-center justify-center px-4 py-20 text-center">
        <div className="max-w-2xl space-y-6">
          <div className="flex justify-center mb-8">
            <div className="flex h-16 w-16 items-center justify-center rounded-xl bg-primary/10 border border-primary/20">
              <Brain className="h-8 w-8 text-primary" />
            </div>
          </div>
          <h1 className="text-4xl sm:text-5xl font-serif text-foreground leading-tight">
            Your personal AI knowledge base
          </h1>
          <p className="text-lg font-sans text-muted-foreground leading-relaxed max-w-lg mx-auto">
            Upload articles, YouTube videos, books, and notes. Ask questions and get answers
            drawn strictly from your own content — no hallucinations, no guessing.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 justify-center pt-4">
            <Link href="/sign-up">
              <Button size="lg" className="font-sans gap-2 w-full sm:w-auto">
                Start for free
                <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
            <Link href="/sign-in">
              <Button size="lg" variant="outline" className="font-sans w-full sm:w-auto">
                Sign in
              </Button>
            </Link>
          </div>
        </div>

        {/* Features */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 max-w-3xl w-full mt-20">
          {[
            {
              icon: <BookOpen className="h-5 w-5" />,
              title: "Upload anything",
              desc: "Text, YouTube transcripts, web articles, PDFs, voice recordings.",
            },
            {
              icon: <Brain className="h-5 w-5" />,
              title: "Ask in natural language",
              desc: "Conversational Q&A powered by your content, not the open internet.",
            },
            {
              icon: <Shield className="h-5 w-5" />,
              title: "Strictly your content",
              desc: "Answers only come from what you uploaded. Sources always cited.",
            },
          ].map((f) => (
            <div
              key={f.title}
              className="p-5 rounded-xl border border-border/40 bg-card/40 text-left space-y-3"
            >
              <div className="text-primary">{f.icon}</div>
              <h3 className="font-serif text-sm font-medium text-foreground">{f.title}</h3>
              <p className="font-sans text-xs text-muted-foreground leading-relaxed">{f.desc}</p>
            </div>
          ))}
        </div>
      </main>

      <footer className="border-t border-border/30 py-6 text-center">
        <p className="font-sans text-xs text-muted-foreground/50">© 2026 MyMarcus. Your knowledge, your AI.</p>
      </footer>
    </div>
  );
}
