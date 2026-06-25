import { ReactNode, useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import { Plus, PanelLeft, LogOut, Trash2, ChevronDown } from "lucide-react";
import { FoldersProvider } from "@/hooks/use-folders";
import { AddPersonWizardProvider } from "@/contexts/add-person-wizard-context";
import { AddPersonWizard } from "./add-person-wizard";
import { Button } from "@/components/ui/button";
import { Sidebar } from "./sidebar";
import { useIsMobile } from "@/hooks/use-mobile";
import { useUser, useClerk } from "@clerk/react";
import { posthog } from "@/lib/posthog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";

const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

function getInitialSidebarState(isMobile: boolean): boolean {
  if (isMobile) return false;
  try {
    const stored = localStorage.getItem("mymarcus-sidebar-open");
    if (stored !== null) return stored === "true";
  } catch {}
  return true;
}

function UserMenu() {
  const { user } = useUser();
  const { signOut } = useClerk();
  const { toast } = useToast();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const handleSignOut = () => {
    signOut({ redirectUrl: basePath || "/" });
  };

  const handleDeleteAccount = async () => {
    setDeleting(true);
    try {
      const res = await fetch("/api/me", { method: "DELETE" });
      if (!res.ok) throw new Error("Failed");
      await signOut({ redirectUrl: basePath || "/" });
    } catch {
      toast({ variant: "destructive", title: "Error", description: "Could not delete account. Please try again." });
      setDeleting(false);
    }
  };

  const displayName = user?.firstName || user?.emailAddresses?.[0]?.emailAddress?.split("@")[0] || "Account";
  const email = user?.emailAddresses?.[0]?.emailAddress;
  const initials = (user?.firstName?.[0] ?? user?.emailAddresses?.[0]?.emailAddress?.[0] ?? "U").toUpperCase();

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            className="h-8 gap-1.5 text-muted-foreground hover:text-foreground px-2"
          >
            <div className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/20 text-primary text-[10px] font-bold shrink-0">
              {initials}
            </div>
            <span className="hidden sm:inline text-xs font-sans truncate max-w-[120px]">{displayName}</span>
            <ChevronDown className="h-3 w-3 opacity-60 shrink-0" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52 font-sans">
          {email && (
            <div className="px-2 py-1.5 text-xs text-muted-foreground truncate">{email}</div>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            className="gap-2 text-xs cursor-pointer"
            onClick={handleSignOut}
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            className="gap-2 text-xs text-destructive focus:text-destructive cursor-pointer"
            onClick={() => setDeleteOpen(true)}
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete account
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="font-serif">Delete your account?</AlertDialogTitle>
            <AlertDialogDescription className="font-sans text-sm">
              This will permanently delete your account, all uploaded documents, conversations, and messages. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="font-sans">
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteAccount}
              disabled={deleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleting ? "Deleting…" : "Delete account"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function PostHogIdentifier() {
  const { user, isSignedIn } = useUser();
  useEffect(() => {
    if (isSignedIn && user) {
      posthog.identify(user.id, {
        email: user.primaryEmailAddress?.emailAddress,
        name: user.fullName ?? user.firstName,
      });
    } else if (isSignedIn === false) {
      posthog.reset();
    }
  }, [isSignedIn, user?.id]);
  return null;
}

export function Layout({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  const isMobile = useIsMobile();
  const [sidebarOpen, setSidebarOpen] = useState(false);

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

  useEffect(() => {
    if (isMobile) setSidebarOpen(false);
  }, [location, isMobile]);

  const isConversation = location.startsWith("/conversations/");

  return (
    <FoldersProvider>
    <AddPersonWizardProvider>
    <PostHogIdentifier />
    <AddPersonWizard />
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
            <Link href="/app" className="flex items-center gap-2 ml-1 transition-opacity hover:opacity-80">
              <div className="flex h-7 w-7 items-center justify-center rounded-sm bg-primary text-primary-foreground text-xs font-bold font-serif">
                M
              </div>
              <span className="font-serif text-base tracking-wide text-foreground">MyMarcus</span>
            </Link>
          </div>

          <div className="flex items-center gap-2">
            {!isConversation && (
              <Link href="/ingest">
                <Button size="sm" variant="outline" className="font-sans text-xs gap-1.5">
                  <Plus className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Add Content</span>
                  <span className="sm:hidden">Add</span>
                </Button>
              </Link>
            )}
            <UserMenu />
          </div>
        </div>
      </header>

      <div className="flex flex-1 min-h-0 relative">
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
    </AddPersonWizardProvider>
    </FoldersProvider>
  );
}
