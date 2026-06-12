import { ReactNode, useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import { Plus, PanelLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sidebar } from "./sidebar";
import { useIsMobile } from "@/hooks/use-mobile";

function getInitialSidebarState(isMobile: boolean): boolean {
  if (isMobile) return false;
  try {
    const stored = localStorage.getItem("mymarcus-sidebar-open");
    if (stored !== null) return stored === "true";
  } catch {}
  return true;
}

export function Layout({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  const isMobile = useIsMobile();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Once we know if mobile, set the correct initial state
  useEffect(() => {
    setSidebarOpen(getInitialSidebarState(isMobile));
  }, [isMobile]);

  const toggleSidebar = () => {
    setSidebarOpen(prev => {
      const next = !prev;
      if (!isMobile) {
        try { localStorage.setItem("mymarcus-sidebar-open", String(next)); } catch {}
      }
      return next;
    });
  };

  // Auto-close sidebar on mobile when navigating
  useEffect(() => {
    if (isMobile) setSidebarOpen(false);
  }, [location, isMobile]);

  const isConversation = location.startsWith("/conversations/");

  return (
    <div className="h-[100dvh] flex flex-col bg-background text-foreground overflow-hidden">
      <header className="border-b border-border/40 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 sticky top-0 z-50 shrink-0">
        <div className="px-3 h-14 flex items-center justify-between">
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon"
              className={`h-8 w-8 transition-colors ${sidebarOpen ? "text-foreground bg-accent" : "text-muted-foreground hover:text-foreground"}`}
              onClick={toggleSidebar}
              title="Toggle library"
            >
              <PanelLeft className="h-4 w-4" />
            </Button>
            <Link href="/" className="flex items-center gap-2 ml-1 transition-opacity hover:opacity-80">
              <div className="flex h-7 w-7 items-center justify-center rounded-sm bg-primary text-primary-foreground text-xs font-bold font-serif">
                M
              </div>
              <span className="font-serif text-base tracking-wide text-foreground">MyMarcus</span>
            </Link>
          </div>

          {!isConversation && (
            <Link href="/ingest">
              <Button size="sm" variant="outline" className="font-sans text-xs gap-1.5">
                <Plus className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Add Content</span>
                <span className="sm:hidden">Add</span>
              </Button>
            </Link>
          )}
        </div>
      </header>

      <div className="flex flex-1 min-h-0 relative">
        {/* Mobile backdrop */}
        {isMobile && sidebarOpen && (
          <div
            className="fixed inset-0 z-40 bg-background/80 backdrop-blur-sm"
            onClick={() => setSidebarOpen(false)}
          />
        )}

        <Sidebar
          isOpen={sidebarOpen}
          isMobile={isMobile}
          onClose={() => setSidebarOpen(false)}
        />

        <main className="flex-1 overflow-auto min-w-0">
          {children}
        </main>
      </div>
    </div>
  );
}
