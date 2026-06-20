import { useEffect, useState } from "react";
import { Link } from "wouter";
import { ArrowRight, BookOpen } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { Button } from "@/components/ui/button";

function TypingDots() {
  return (
    <div className="flex items-center gap-1 px-4 py-3.5">
      {[0, 1, 2].map((i) => (
        <motion.span
          key={i}
          className="h-1.5 w-1.5 rounded-full bg-muted-foreground/40"
          animate={{ y: [0, -4, 0] }}
          transition={{ duration: 0.6, repeat: Infinity, delay: i * 0.15, ease: "easeInOut" }}
        />
      ))}
    </div>
  );
}

function DemoConversation() {
  const [phase, setPhase] = useState<"question" | "typing" | "answer">("question");

  useEffect(() => {
    const t1 = setTimeout(() => setPhase("typing"), 900);
    const t2 = setTimeout(() => setPhase("answer"), 2600);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, []);

  return (
    <div className="px-5 py-6 space-y-6">

      {/* User question — slides in from right */}
      <motion.div
        className="flex justify-end"
        initial={{ opacity: 0, x: 16 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.45, ease: "easeOut" }}
      >
        <div className="max-w-[88%] rounded-2xl rounded-tr-sm bg-primary/[0.12] border border-primary/20 px-4 py-3.5">
          <p className="font-sans text-sm text-foreground/90 leading-relaxed">
            I'm a second time founder determined to build something truly massive this time. But I don't think the ecosystem I live in supports outsized ambitions. What do I do?
          </p>
        </div>
      </motion.div>

      {/* Answer row */}
      <div className="flex gap-3 items-start">
        {/* PG avatar — always visible as placeholder */}
        <div className="shrink-0 h-8 w-8 rounded-full bg-amber-900/40 border border-amber-700/30 flex items-center justify-center text-[11px] font-serif font-bold text-amber-500/80 mt-0.5">
          PG
        </div>

        <div className="flex-1 space-y-3 min-w-0">
          {/* Typing indicator */}
          <AnimatePresence>
            {phase === "typing" && (
              <motion.div
                className="rounded-2xl rounded-tl-sm bg-card border border-border/50 w-fit"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.25 }}
              >
                <TypingDots />
              </motion.div>
            )}
          </AnimatePresence>

          {/* Answer + citations */}
          <AnimatePresence>
            {phase === "answer" && (
              <motion.div
                className="space-y-3"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, ease: "easeOut" }}
              >
                <div className="rounded-2xl rounded-tl-sm bg-card border border-border/50 px-4 py-4 space-y-3">
                  <p className="font-sans text-sm text-foreground/90 leading-relaxed">
                    Come to the valley. You already know the answer. The question is whether you're willing to act on it.
                  </p>
                  <p className="font-sans text-sm text-foreground/90 leading-relaxed">
                    In "Cities and Ambition" I wrote that every city sends an implicit ambient message — and most cities aren't sending yours. New York says make more money. LA says be more famous. The Valley says be more powerful, technically. That's a different kind of ambition, and it's in the air. The founders you bump into at coffee shops are working on the same scale of thing you want to work on. That stops feeling like ambition after a while — it starts feeling like the baseline.
                  </p>
                  <p className="font-sans text-sm text-foreground/90 leading-relaxed">
                    You can't manufacture that environment. You can only move to where it already exists. If the ecosystem you're in doesn't support outsized ambitions, it won't start. The compounding effect of being around the right people is the whole game at the early stage.
                  </p>
                </div>

                {/* Citation chips */}
                <motion.div
                  className="flex flex-wrap gap-2"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: 0.3, duration: 0.4 }}
                >
                  <div className="flex items-center gap-1.5 rounded-full border border-border/50 bg-background/60 px-3 py-1.5">
                    <BookOpen className="h-3 w-3 text-primary/50 shrink-0" />
                    <span className="font-sans text-[11px] text-muted-foreground/70 whitespace-nowrap">
                      Paul Graham — "Cities and Ambition" (2008)
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 rounded-full border border-border/50 bg-background/60 px-3 py-1.5">
                    <BookOpen className="h-3 w-3 text-primary/50 shrink-0" />
                    <span className="font-sans text-[11px] text-muted-foreground/70 whitespace-nowrap">
                      Paul Graham — "Why to Move to a Hub" (2009)
                    </span>
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

    </div>
  );
}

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

      <main className="flex-1 flex flex-col items-center px-4 py-16 sm:py-24">

        {/* Hero */}
        <div className="max-w-2xl w-full text-center space-y-5 mb-14">
          <p className="font-sans text-[11px] tracking-widest uppercase text-primary/60">
            For founders with outsized ambitions
          </p>
          <h1 className="text-4xl sm:text-[52px] font-serif text-foreground leading-[1.1] tracking-tight">
            Ask the founders<br />who've done it.
          </h1>
          <p className="text-base font-sans text-muted-foreground leading-relaxed max-w-sm mx-auto">
            Feed MyMarcus their essays, talks, and interviews.
            Get answers in their words — from their actual thinking, cited.
          </p>
        </div>

        {/* Demo conversation card */}
        <div className="max-w-2xl w-full">
          <div className="rounded-2xl border border-border/50 bg-card/60 overflow-hidden shadow-2xl shadow-black/30">

            {/* Card header */}
            <div className="px-5 py-3 border-b border-border/30 flex items-center gap-3 bg-card/40">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-amber-900/40 border border-amber-700/30 text-[11px] font-serif font-bold text-amber-500/80 shrink-0">
                PG
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-sans font-semibold text-foreground">Ask Paul Graham</p>
                <p className="text-[10px] font-sans text-muted-foreground/50">219 essays · 12 talks indexed</p>
              </div>
              <div className="flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500/70" />
                <span className="text-[10px] font-sans text-muted-foreground/40">Ready</span>
              </div>
            </div>

            <DemoConversation />
          </div>
        </div>

        {/* How it works */}
        <div className="max-w-2xl w-full mt-20 space-y-10">
          <div className="text-center space-y-1">
            <p className="font-sans text-[11px] tracking-widest uppercase text-muted-foreground/40">
              Works with any founder
            </p>
            <p className="font-sans text-sm text-muted-foreground/60">
              Sam Altman. Lenny Rachitsky. Naval Ravikant. Anyone whose thinking you want to learn from.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-8">
            {[
              {
                n: "01",
                title: "Add their content",
                desc: "Paste essays, add YouTube talks, or drop in articles. Takes two minutes.",
              },
              {
                n: "02",
                title: "Ask anything",
                desc: "Type the question you're stuck on. No keywords — just ask it naturally.",
              },
              {
                n: "03",
                title: "Get the answer, sourced",
                desc: "Answers come only from what you added. Every claim is linked to the source.",
              },
            ].map((s) => (
              <div key={s.n} className="space-y-2.5">
                <span className="block font-serif text-3xl text-primary/20 leading-none">{s.n}</span>
                <p className="font-sans text-sm font-medium text-foreground/80">{s.title}</p>
                <p className="font-sans text-xs text-muted-foreground/60 leading-relaxed">{s.desc}</p>
              </div>
            ))}
          </div>

          {/* CTA */}
          <div className="flex justify-center pt-2">
            <Link href="/sign-up">
              <Button size="lg" className="font-sans gap-2 px-8">
                Build yours — free
                <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
          </div>
        </div>

      </main>

      <footer className="border-t border-border/30 py-6 text-center">
        <p className="font-sans text-xs text-muted-foreground/40">© 2026 MyMarcus. Ask the founders who've done it.</p>
      </footer>
    </div>
  );
}
