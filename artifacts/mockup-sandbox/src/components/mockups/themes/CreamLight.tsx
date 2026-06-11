export function CreamLight() {
  const people = ["Steve Jobs", "Elon Musk", "Naval Ravikant", "Gokul Rajaram"];
  const steps = [
    {
      n: "01",
      title: "Add People",
      desc: "Create a folder for each person — a mentor, a thinker, a founder, or yourself.",
      icon: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} className="h-5 w-5">
          <circle cx="12" cy="8" r="4" /><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7" />
          <path d="M19 8h2M21 8l-2 2M21 8l-2-2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ),
    },
    {
      n: "02",
      title: "Upload Their Content",
      desc: "Add YouTube videos, articles, tweets, or paste raw text into each folder.",
      icon: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} className="h-5 w-5">
          <path d="M12 3v12M8 11l4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M4 17v1a2 2 0 002 2h12a2 2 0 002-2v-1" strokeLinecap="round" />
        </svg>
      ),
    },
    {
      n: "03",
      title: "Ask Anything",
      desc: "Get answers grounded strictly in what you've uploaded — no filler, no hallucination.",
      icon: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} className="h-5 w-5">
          <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M8 10h8M8 14h5" strokeLinecap="round" />
        </svg>
      ),
    },
  ];

  const cats = [
    { label: "YouTube", desc: "Paste video links to extract transcripts", accent: "#dc2626" },
    { label: "Biographies", desc: "Books, memoirs, life stories", accent: "#7c3aed" },
    { label: "Articles", desc: "Essays, interviews, blog posts", accent: "#0369a1" },
    { label: "Twitter / X", desc: "Import tweets by pasting their URLs", accent: "#0284c7" },
  ];

  return (
    <div className="min-h-screen flex" style={{ background: "#faf8f4", color: "#1c1a17", fontFamily: "Inter, sans-serif" }}>
      {/* Sidebar */}
      <aside style={{ width: 220, background: "#f5f2ec", borderRight: "1px solid #e8e0d0", padding: "16px 0", flexShrink: 0 }}>
        <div style={{ padding: "0 16px 16px", borderBottom: "1px solid #e8e0d0", marginBottom: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <div style={{ width: 28, height: 28, borderRadius: 8, background: "#1c1a17", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700, fontSize: 13, color: "#faf8f4" }}>M</div>
            <span style={{ fontWeight: 600, fontSize: 14, color: "#1c1a17" }}>MyMarcus</span>
          </div>
        </div>
        <p style={{ fontSize: 10, fontWeight: 600, letterSpacing: "0.08em", color: "#a09888", textTransform: "uppercase", padding: "0 16px", marginBottom: 8 }}>People</p>
        {people.map(p => (
          <div key={p} style={{ display: "flex", alignItems: "center", gap: 8, padding: "7px 16px", cursor: "pointer", color: "#5a5248" }}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} style={{ width: 14, height: 14, flexShrink: 0 }}>
              <circle cx="12" cy="8" r="4" /><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7" />
            </svg>
            <span style={{ fontSize: 13 }}>{p}</span>
          </div>
        ))}
        <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "7px 16px", color: "#b0a898", cursor: "pointer" }}>
          <span style={{ fontSize: 18, lineHeight: 1 }}>+</span>
          <span style={{ fontSize: 13 }}>Add person</span>
        </div>
      </aside>

      {/* Main */}
      <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "auto" }}>
        {/* Navbar */}
        <nav style={{ borderBottom: "1px solid #e8e0d0", padding: "0 24px", height: 56, display: "flex", alignItems: "center", justifyContent: "space-between", background: "#f5f2ec" }}>
          <span style={{ fontSize: 15, fontWeight: 600, color: "#1c1a17" }}>MyMarcus</span>
          <button style={{ display: "flex", alignItems: "center", gap: 6, padding: "7px 14px", borderRadius: 8, background: "#1c1a17", color: "#faf8f4", border: "none", fontSize: 13, fontWeight: 500, cursor: "pointer" }}>
            + Add Content
          </button>
        </nav>

        <div style={{ padding: "48px 32px 32px", maxWidth: 700, margin: "0 auto", width: "100%" }}>
          {/* Hero */}
          <div style={{ textAlign: "center", marginBottom: 40 }}>
            <h1 style={{ fontFamily: "'Playfair Display', Georgia, serif", fontSize: 44, fontWeight: 600, color: "#1c1a17", lineHeight: 1.15, marginBottom: 10 }}>
              Ask your Inner Council
            </h1>
            <p style={{ fontSize: 15, color: "#8a8278", marginBottom: 24 }}>
              Your curated knowledge group. Go ahead, prompt in!
            </p>
            <div style={{ position: "relative" }}>
              <textarea
                readOnly
                placeholder="What would you like to know?"
                style={{ width: "100%", minHeight: 80, borderRadius: 12, border: "1px solid #ddd5c8", background: "#ffffff", color: "#1c1a17", fontSize: 15, padding: "16px 52px 16px 18px", resize: "none", outline: "none", fontFamily: "Inter, sans-serif", boxSizing: "border-box", boxShadow: "0 1px 3px rgba(0,0,0,0.06)" }}
              />
              <div style={{ position: "absolute", right: 12, bottom: 12, width: 36, height: 36, borderRadius: 8, background: "#1c1a17", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <svg viewBox="0 0 24 24" fill="none" stroke="#faf8f4" strokeWidth={2.5} style={{ width: 16, height: 16 }}>
                  <path d="M5 12h14M12 5l7 7-7 7" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </div>
            </div>
            <p style={{ fontSize: 10, letterSpacing: "0.1em", textTransform: "uppercase", color: "#c0b8b0", marginTop: 12 }}>
              Answers are grounded strictly in your uploaded content
            </p>
          </div>

          {/* How it works */}
          <p style={{ fontSize: 10, fontWeight: 600, letterSpacing: "0.1em", textTransform: "uppercase", color: "#a09888", marginBottom: 14 }}>How it works</p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12, marginBottom: 32 }}>
            {steps.map(s => (
              <div key={s.n} style={{ padding: 16, borderRadius: 12, border: "1px solid #e8e0d0", background: "#ffffff", boxShadow: "0 1px 3px rgba(0,0,0,0.04)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12 }}>
                  <div style={{ padding: 8, borderRadius: 8, border: "1px solid #e8e0d0", background: "#f5f2ec", color: "#6a6258" }}>{s.icon}</div>
                  <span style={{ fontSize: 28, fontFamily: "'Playfair Display', serif", color: "#e8e0d0", lineHeight: 1 }}>{s.n}</span>
                </div>
                <p style={{ fontSize: 13, fontWeight: 500, color: "#1c1a17", marginBottom: 4, fontFamily: "'Playfair Display', serif" }}>{s.title}</p>
                <p style={{ fontSize: 11, color: "#9a9288", lineHeight: 1.5 }}>{s.desc}</p>
              </div>
            ))}
          </div>

          {/* Add to knowledge base */}
          <p style={{ fontSize: 10, fontWeight: 600, letterSpacing: "0.1em", textTransform: "uppercase", color: "#a09888", marginBottom: 14 }}>Add to knowledge base</p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 10 }}>
            {cats.map(c => (
              <div key={c.label} style={{ padding: 16, borderRadius: 12, border: "1px solid #e8e0d0", background: "#ffffff", cursor: "pointer", boxShadow: "0 1px 2px rgba(0,0,0,0.03)" }}>
                <div style={{ width: 20, height: 20, borderRadius: 4, background: c.accent + "18", display: "flex", alignItems: "center", justifyContent: "center", marginBottom: 10 }}>
                  <div style={{ width: 8, height: 8, borderRadius: 2, background: c.accent }} />
                </div>
                <p style={{ fontSize: 12, fontWeight: 500, color: "#1c1a17", fontFamily: "'Playfair Display', serif", marginBottom: 4 }}>{c.label}</p>
                <p style={{ fontSize: 10, color: "#a09888", lineHeight: 1.4 }}>{c.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
