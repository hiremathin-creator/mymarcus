import { ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { BookOpen } from "lucide-react";

export function Layout({ children }: { children: ReactNode }) {
  const [location] = useLocation();

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      <header className="border-b border-border/40 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 sticky top-0 z-50">
        <div className="container max-w-5xl mx-auto px-4 h-16 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-3 transition-opacity hover:opacity-80">
            <div className="flex h-8 w-8 items-center justify-center rounded-sm bg-primary/10 border border-primary/20">
              <BookOpen className="h-4 w-4 text-primary" />
            </div>
            <span className="font-serif text-lg tracking-wide text-foreground">MentorMind</span>
          </Link>
          <nav className="flex items-center gap-6">
            <Link 
              href="/" 
              className={`text-sm font-sans tracking-wide transition-colors ${
                location === "/" ? "text-primary" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Study
            </Link>
          </nav>
        </div>
      </header>
      <main className="flex-1 w-full max-w-5xl mx-auto px-4 py-8">
        {children}
      </main>
      <footer className="border-t border-border/40 py-8 mt-12">
        <div className="container max-w-5xl mx-auto px-4 text-center">
          <p className="text-xs font-sans text-muted-foreground uppercase tracking-widest">
            Wisdom through conversation
          </p>
        </div>
      </footer>
    </div>
  );
}
