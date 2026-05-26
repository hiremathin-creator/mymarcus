import { Globe, Youtube, FileText, X, Loader2, CheckCircle2, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useListDocuments, getListDocumentsQueryKey } from "@workspace/api-client-react";

const WORKSPACE_MENTOR_ID = 1;

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
}

function getSourceIcon(type: string) {
  switch (type) {
    case "url": return <Globe className="h-3.5 w-3.5 shrink-0" />;
    case "youtube": return <Youtube className="h-3.5 w-3.5 shrink-0" />;
    default: return <FileText className="h-3.5 w-3.5 shrink-0" />;
  }
}

function getStatusIcon(status: string) {
  switch (status) {
    case "processing": return <Loader2 className="h-3 w-3 animate-spin text-amber-500 shrink-0" />;
    case "ready": return <CheckCircle2 className="h-3 w-3 text-emerald-500 shrink-0" />;
    case "failed": return <AlertCircle className="h-3 w-3 text-destructive shrink-0" />;
    default: return null;
  }
}

export function Sidebar({ isOpen, onClose }: SidebarProps) {
  const { data: documents, isLoading } = useListDocuments(WORKSPACE_MENTOR_ID, {
    query: { queryKey: getListDocumentsQueryKey(WORKSPACE_MENTOR_ID) }
  });

  return (
    <aside
      className={cn(
        "shrink-0 border-r border-border/40 bg-card/20 flex flex-col overflow-hidden transition-all duration-200 ease-in-out",
        isOpen ? "w-60" : "w-0"
      )}
    >
      {isOpen && (
        <>
          <div className="flex items-center justify-between px-3 h-10 border-b border-border/30 shrink-0">
            <span className="text-[10px] font-sans font-semibold uppercase tracking-widest text-muted-foreground">
              Library
            </span>
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6 text-muted-foreground hover:text-foreground"
              onClick={onClose}
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>

          <div className="flex-1 overflow-y-auto py-2 min-h-0">
            {isLoading ? (
              <div className="px-3 py-4 space-y-2">
                {[1, 2, 3].map(i => (
                  <div key={i} className="h-8 bg-accent/30 rounded-md animate-pulse" />
                ))}
              </div>
            ) : !documents || documents.length === 0 ? (
              <div className="px-4 py-6 text-center">
                <FileText className="h-6 w-6 text-muted-foreground/40 mx-auto mb-2" />
                <p className="text-xs font-sans text-muted-foreground/60 leading-relaxed">
                  No documents yet.<br />Add content from the home page.
                </p>
              </div>
            ) : (
              <div className="px-2 space-y-0.5">
                {documents.map(doc => (
                  <div
                    key={doc.id}
                    className="flex items-center gap-2 px-2 py-[6px] rounded-md hover:bg-accent/50 transition-colors group"
                    title={doc.title}
                  >
                    <span className="text-muted-foreground/60 group-hover:text-muted-foreground transition-colors">
                      {getSourceIcon(doc.sourceType)}
                    </span>
                    <span className="flex-1 min-w-0 text-xs font-sans text-foreground/80 truncate">
                      {doc.title}
                    </span>
                    {getStatusIcon(doc.status)}
                  </div>
                ))}
              </div>
            )}
          </div>

          {documents && documents.length > 0 && (
            <div className="px-3 py-2 border-t border-border/30 shrink-0">
              <p className="text-[10px] font-sans text-muted-foreground/60">
                {documents.filter(d => d.status === "ready").length} of {documents.length} ready
              </p>
            </div>
          )}
        </>
      )}
    </aside>
  );
}
