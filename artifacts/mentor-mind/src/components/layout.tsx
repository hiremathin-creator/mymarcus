import { ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";

export function Layout({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  const isConversation = location.startsWith("/conversations/");

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      <header className="border-b border-border/40 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 sticky top-0 z-50">
        <div className="container max-w-5xl mx-auto px-4 h-14 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5 transition-opacity hover:opacity-80">
            <div className="flex h-7 w-7 items-center justify-center rounded-sm bg-primary text-primary-foreground text-xs font-bold font-serif">
              M
            </div>
            <span className="font-serif text-base tracking-wide text-foreground">MyMarcus</span>
          </Link>
          {!isConversation && (
            <nav className="flex items-center gap-3">
              <Link href="/ingest">
                <Button size="sm" variant="outline" className="font-sans text-xs gap-1.5">
                  <Plus className="h-3.5 w-3.5" />
                  Add Content
                </Button>
              </Link>
            </nav>
          )}
        </div>
      </header>
      <main className="flex-1 w-full">
        {children}
      </main>
    </div>
  );
}
