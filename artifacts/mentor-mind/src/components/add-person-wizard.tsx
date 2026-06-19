import { useState } from "react";
import { useLocation } from "wouter";
import {
  ArrowRight, ChevronLeft, User, Users,
  Youtube, Newspaper, BookOpen, MoreHorizontal, CheckCircle2,
  Loader2, Globe,
} from "lucide-react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useFolders } from "@/hooks/use-folders";
import { useDocumentFolders } from "@/hooks/use-document-folders";
import { useDocumentCategories } from "@/hooks/use-document-categories";
import { useAddPersonWizard } from "@/contexts/add-person-wizard-context";
import { cn } from "@/lib/utils";
import {
  type Category,
  TwitterXIcon,
  YouTubeUpload,
  TwitterUpload,
  OthersUpload,
  ContentUpload,
} from "@/components/upload-forms";
import { useToast } from "@/hooks/use-toast";
import { searchPeople, type PersonCandidate } from "@workspace/api-client-react";

// Step 1  → enter name
// Step 1b → disambiguate (sub-step, no dot change)
// Step 2  → pick content type
// Step 3  → upload
type Step = 1 | 2 | 3;
type DisambigState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "results"; candidates: PersonCandidate[] };

const CONTENT_TYPES: {
  id: Category;
  label: string;
  desc: string;
  icon: React.ReactNode;
  iconColor: string;
  hoverClasses: string;
}[] = [
  {
    id: "youtube",
    label: "YouTube",
    desc: "Paste video links — we extract the transcript automatically.",
    icon: <Youtube className="h-5 w-5" />,
    iconColor: "text-red-400",
    hoverClasses: "hover:border-red-500/40 hover:bg-red-500/5",
  },
  {
    id: "articles",
    label: "Articles",
    desc: "Paste article URLs or upload text from essays and interviews.",
    icon: <Newspaper className="h-5 w-5" />,
    iconColor: "text-blue-400",
    hoverClasses: "hover:border-blue-500/40 hover:bg-blue-500/5",
  },
  {
    id: "biographies",
    label: "Books",
    desc: "Upload biographies, memoirs, or any long-form writing.",
    icon: <BookOpen className="h-5 w-5" />,
    iconColor: "text-amber-400",
    hoverClasses: "hover:border-amber-500/40 hover:bg-amber-500/5",
  },
  {
    id: "twitter",
    label: "Twitter / X",
    desc: "Import tweets by handle or paste individual tweet URLs.",
    icon: <TwitterXIcon className="h-5 w-5" />,
    iconColor: "text-sky-400",
    hoverClasses: "hover:border-sky-500/40 hover:bg-sky-500/5",
  },
  {
    id: "others",
    label: "Notes & More",
    desc: "Record a voice note, paste raw text, or upload any file.",
    icon: <MoreHorizontal className="h-5 w-5" />,
    iconColor: "text-purple-400",
    hoverClasses: "hover:border-purple-500/40 hover:bg-purple-500/5",
  },
];

function StepDots({ step }: { step: Step }) {
  return (
    <div className="flex flex-col items-center gap-1 mt-5">
      <div className="flex items-center gap-2">
        {[1, 2, 3].map(n => (
          <div
            key={n}
            className={cn(
              "h-1.5 rounded-full transition-all",
              step === n ? "w-8 bg-primary" : "w-4 bg-muted"
            )}
          />
        ))}
      </div>
      <p className="text-[10px] font-sans text-muted-foreground/50">
        Step {step} of 3
      </p>
    </div>
  );
}

export function AddPersonWizard() {
  const { isOpen, close } = useAddPersonWizard();
  const { addFolder } = useFolders();
  const { assignToFolder } = useDocumentFolders();
  const { saveCategory } = useDocumentCategories();
  const { toast } = useToast();
  const [, setLocation] = useLocation();

  const [step, setStep] = useState<Step>(1);
  const [name, setName] = useState("");
  const [disambig, setDisambig] = useState<DisambigState>({ status: "idle" });
  const [createdFolderId, setCreatedFolderId] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<Category | null>(null);
  const [uploadedDocIds, setUploadedDocIds] = useState<number[]>([]);

  const resetWizard = () => {
    setStep(1);
    setName("");
    setDisambig({ status: "idle" });
    setCreatedFolderId(null);
    setSelectedCategory(null);
    setUploadedDocIds([]);
  };

  const handleClose = () => {
    close();
    resetWizard();
  };

  const handleOpenChange = (open: boolean) => {
    if (!open) handleClose();
  };

  const handleDone = () => {
    const folderId = createdFolderId;
    handleClose();
    if (folderId) {
      setLocation(`/app?view=people&folder=${encodeURIComponent(folderId)}`);
    }
  };

  const handleSkip = () => {
    const folderId = createdFolderId;
    handleClose();
    if (folderId) {
      setLocation(`/app?view=people&folder=${encodeURIComponent(folderId)}`);
    }
  };

  /** Create folder and advance, optionally with a context string to anchor research */
  const confirmPerson = async (context?: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const id = await addFolder(trimmed, context);
    setCreatedFolderId(id);
    setDisambig({ status: "idle" });
    setStep(2);
  };

  const handleStep1Submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;

    setDisambig({ status: "loading" });

    try {
      const candidates = await searchPeople({ query: trimmed });
      if (candidates.length > 0) {
        setDisambig({ status: "results", candidates });
      } else {
        // No candidates — just proceed
        await confirmPerson(undefined);
      }
    } catch {
      // Search failed — skip disambiguation and proceed
      await confirmPerson(undefined);
    }
  };

  const handlePickCandidate = async (candidate: PersonCandidate) => {
    // Build a context string from title + description to anchor the Exa queries
    const context = [candidate.title, candidate.description]
      .filter(Boolean)
      .join(" — ")
      .slice(0, 300);
    await confirmPerson(context);
  };

  const handlePickType = (category: Category) => {
    setSelectedCategory(category);
    setUploadedDocIds([]);
    setStep(3);
  };

  const handleUploadDone = (docIds: number[]) => {
    if (!createdFolderId || !selectedCategory || docIds.length === 0) return;
    assignToFolder(docIds, createdFolderId);
    saveCategory(docIds, selectedCategory);
    toast({
      title: `Added to ${name.trim()}`,
      description: `${docIds.length} item${docIds.length !== 1 ? "s" : ""} queued for indexing.`,
    });
    setUploadedDocIds(prev => [...prev, ...docIds]);
  };

  const personName = name.trim();
  const selectedType = CONTENT_TYPES.find(t => t.id === selectedCategory);
  const isDisambigLoading = disambig.status === "loading";
  const isDisambigResults = disambig.status === "results";

  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-md p-0 gap-0 overflow-hidden [&>button:first-of-type]:hidden">
        <div className="p-7">

          {/* ── STEP 1: Name (+ inline disambiguation) ── */}
          {step === 1 && (
            <div>
              {/* Name input phase */}
              {!isDisambigResults && (
                <>
                  <div className="flex justify-center mb-6">
                    <div className="h-11 w-11 rounded-full bg-primary/10 flex items-center justify-center">
                      <Users className="h-5 w-5 text-primary/60" />
                    </div>
                  </div>

                  <h2 className="font-serif text-xl text-foreground text-center mb-1">
                    Who are you adding?
                  </h2>
                  <p className="text-sm text-muted-foreground text-center font-sans mb-7">
                    A mentor, founder, thinker — or anyone you want to learn from.
                  </p>

                  <form onSubmit={handleStep1Submit} className="space-y-3">
                    <input
                      autoFocus
                      value={name}
                      onChange={e => setName(e.target.value)}
                      placeholder="e.g. Paul Graham, my dad, myself…"
                      disabled={isDisambigLoading}
                      className="w-full bg-background border border-border focus:border-primary/50 rounded-lg px-4 py-3 text-foreground placeholder:text-muted-foreground/40 font-sans text-sm outline-none transition-colors focus:ring-1 focus:ring-primary/30 disabled:opacity-50"
                    />
                    <Button
                      type="submit"
                      disabled={!name.trim() || isDisambigLoading}
                      className="w-full gap-2"
                    >
                      {isDisambigLoading ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Looking up…
                        </>
                      ) : (
                        <>
                          Continue
                          <ArrowRight className="h-4 w-4" />
                        </>
                      )}
                    </Button>
                  </form>

                  <div className="flex justify-center mt-4">
                    <button
                      type="button"
                      onClick={handleClose}
                      className="text-xs font-sans text-muted-foreground/50 hover:text-muted-foreground transition-colors"
                    >
                      Cancel
                    </button>
                  </div>
                </>
              )}

              {/* Disambiguation phase */}
              {isDisambigResults && disambig.status === "results" && (
                <>
                  <div className="flex items-center gap-3 mb-5">
                    <button
                      type="button"
                      onClick={() => setDisambig({ status: "idle" })}
                      className="p-1.5 -ml-1 rounded-lg text-muted-foreground hover:text-foreground hover:bg-accent transition-colors shrink-0"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <div>
                      <p className="font-serif text-base text-foreground leading-tight">
                        Which {personName}?
                      </p>
                      <p className="text-xs font-sans text-muted-foreground mt-0.5">
                        Pick the right person so we fetch the right content
                      </p>
                    </div>
                  </div>

                  <div className="space-y-2 max-h-72 overflow-y-auto pr-0.5">
                    {disambig.candidates.map((c, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => handlePickCandidate(c)}
                        className="group w-full text-left px-4 py-3 rounded-xl border border-border/50 bg-card/30 hover:border-primary/40 hover:bg-primary/5 transition-all"
                      >
                        <div className="flex items-start gap-3">
                          <div className="h-7 w-7 rounded-lg bg-muted/50 flex items-center justify-center shrink-0 mt-0.5">
                            <Globe className="h-3.5 w-3.5 text-muted-foreground/50" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="font-serif text-sm text-foreground leading-snug line-clamp-1">
                              {c.title}
                            </p>
                            {c.description && (
                              <p className="text-xs font-sans text-muted-foreground mt-0.5 leading-snug line-clamp-2">
                                {c.description}
                              </p>
                            )}
                            <p className="text-[10px] font-sans text-muted-foreground/50 mt-1">
                              {c.domain}
                            </p>
                          </div>
                          <ArrowRight className="h-3.5 w-3.5 text-muted-foreground/30 shrink-0 mt-1 opacity-0 group-hover:opacity-100 transition-opacity" />
                        </div>
                      </button>
                    ))}
                  </div>

                  <div className="flex justify-center mt-4">
                    <button
                      type="button"
                      onClick={() => confirmPerson(undefined)}
                      className="text-xs font-sans text-muted-foreground/50 hover:text-muted-foreground transition-colors underline underline-offset-2"
                    >
                      None of these — just search by name
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          {/* ── STEP 2: Pick content type ── */}
          {step === 2 && (
            <div>
              <div className="flex items-center gap-3 mb-6">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="p-1.5 -ml-1 rounded-lg text-muted-foreground hover:text-foreground hover:bg-accent transition-colors shrink-0"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="h-7 w-7 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                    <User className="h-3.5 w-3.5 text-primary/60" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-serif text-base text-foreground leading-tight truncate">
                      What do you have for {personName}?
                    </p>
                    <p className="text-xs font-sans text-muted-foreground mt-0.5">
                      Pick a content type to upload
                    </p>
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                {CONTENT_TYPES.map(t => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => handlePickType(t.id)}
                    className={cn(
                      "group flex items-center gap-4 w-full text-left px-4 py-3 rounded-xl border border-border/50 bg-card/30 transition-all cursor-pointer",
                      t.hoverClasses
                    )}
                  >
                    <div className={cn("shrink-0 transition-colors text-muted-foreground/50 group-hover:opacity-100", t.iconColor, "opacity-70")}>
                      {t.icon}
                    </div>
                    <div className="min-w-0">
                      <p className="font-serif text-sm font-medium text-foreground">{t.label}</p>
                      <p className="text-xs font-sans text-muted-foreground mt-0.5 leading-snug">{t.desc}</p>
                    </div>
                    <ArrowRight className="h-3.5 w-3.5 text-muted-foreground/30 shrink-0 ml-auto opacity-0 group-hover:opacity-100 transition-opacity" />
                  </button>
                ))}
              </div>

              <div className="flex justify-center mt-5">
                <button
                  type="button"
                  onClick={handleSkip}
                  className="text-xs font-sans text-muted-foreground/50 hover:text-muted-foreground transition-colors underline underline-offset-2"
                >
                  Skip — I'll add content later
                </button>
              </div>
            </div>
          )}

          {/* ── STEP 3: Upload UI ── */}
          {step === 3 && selectedCategory && createdFolderId && (
            <div>
              <div className="flex items-center gap-3 mb-6">
                <button
                  type="button"
                  onClick={() => { setStep(2); setUploadedDocIds([]); }}
                  className="p-1.5 -ml-1 rounded-lg text-muted-foreground hover:text-foreground hover:bg-accent transition-colors shrink-0"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className={cn("h-7 w-7 rounded-lg flex items-center justify-center shrink-0 text-muted-foreground/60", selectedType?.iconColor)}>
                    {selectedType?.icon}
                  </div>
                  <div className="min-w-0">
                    <p className="font-serif text-base text-foreground leading-tight">
                      {selectedType?.label} for {personName}
                    </p>
                    <p className="text-xs font-sans text-muted-foreground mt-0.5">
                      Upload content, then click Done
                    </p>
                  </div>
                </div>
              </div>

              <div className="overflow-y-auto max-h-[55vh] pr-0.5">
                {selectedCategory === "youtube" && (
                  <YouTubeUpload onDone={handleUploadDone} />
                )}
                {selectedCategory === "twitter" && (
                  <TwitterUpload onDone={handleUploadDone} />
                )}
                {selectedCategory === "others" && (
                  <OthersUpload onDone={handleUploadDone} />
                )}
                {(selectedCategory === "articles" || selectedCategory === "biographies") && (
                  <ContentUpload category={selectedCategory} onDone={handleUploadDone} />
                )}
              </div>

              <div className="flex items-center justify-between mt-5 pt-4 border-t border-border/30">
                <button
                  type="button"
                  onClick={handleSkip}
                  className="text-xs font-sans text-muted-foreground/50 hover:text-muted-foreground transition-colors underline underline-offset-2"
                >
                  I'll add more later
                </button>
                <Button
                  size="sm"
                  className="gap-1.5"
                  onClick={handleDone}
                >
                  {uploadedDocIds.length > 0
                    ? <><CheckCircle2 className="h-3.5 w-3.5" />Done</>
                    : <>Done</>}
                </Button>
              </div>
            </div>
          )}
        </div>

        <div className="border-t border-border/30 px-7 pb-5 pt-1">
          <StepDots step={step} />
        </div>
      </DialogContent>
    </Dialog>
  );
}
