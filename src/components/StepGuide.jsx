import { useState } from "react";
import { ArrowRight, Check, ChevronDown, Clock } from "lucide-react";

const THEMES = {
  light: {
    card: "#fff", border: "rgba(0,0,0,.05)", text: "var(--ink)", muted: "var(--ink-muted)",
    todo: "rgba(0,0,0,.1)", panel: "#F5F4F0", line: "rgba(0,0,0,.06)", glow: "var(--coral-glow)",
  },
  dark: {
    card: "rgba(255,255,255,.04)", border: "rgba(255,255,255,.07)", text: "#fff", muted: "rgba(255,255,255,.45)",
    todo: "rgba(255,255,255,.14)", panel: "rgba(255,255,255,.04)", line: "rgba(255,255,255,.07)", glow: "rgba(232,101,74,.2)",
  },
};

/**
 * A linear "how it works" guide that highlights the next step.
 *
 * steps: [{ key, short, title, desc, done, waiting?, action?: { label, onClick } }]
 *  - a step also counts as done when any later step is done (flows only move forward)
 *  - `waiting` is shown instead of the action when someone else has to act
 */
export default function StepGuide({ eyebrow, title, steps, theme = "light", doneTitle, doneText, doneAction }) {
  const t = THEMES[theme];
  const [expanded, setExpanded] = useState(false);

  const done = steps.map((_, i) => steps.slice(i).some(s => s.done));
  const currentIdx = done.indexOf(false);
  const allDone = currentIdx === -1;
  const current = steps[currentIdx];
  const doneCount = done.filter(Boolean).length;

  return (
    <div style={{ background: t.card, border: `1px solid ${t.border}`, borderRadius: 20, padding: "22px 24px", marginBottom: 24 }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, marginBottom: 18, flexWrap: "wrap" }}>
        <div>
          <div style={{ fontFamily: "var(--font-b)", fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: 1.5, color: "var(--coral)", marginBottom: 4 }}>{eyebrow}</div>
          <div style={{ fontFamily: "var(--font-d)", fontSize: 19, fontWeight: 700, color: t.text, letterSpacing: "-0.4px" }}>{title}</div>
        </div>
        <span style={{ fontFamily: "var(--font-b)", fontSize: 12, fontWeight: 700, color: allDone ? "#1f9d55" : t.muted, padding: "4px 11px", borderRadius: 100, background: t.panel }}>
          {doneCount}/{steps.length} done
        </span>
      </div>

      {/* Stepper */}
      <div style={{ display: "flex", overflowX: "auto", paddingBottom: 4, marginBottom: 18 }}>
        {steps.map((s, i) => {
          const isDone = done[i];
          const isCurrent = i === currentIdx;
          return (
            <div key={s.key} style={{ flex: 1, minWidth: 84, display: "flex", flexDirection: "column", alignItems: "center", position: "relative" }}>
              {i > 0 && (
                <div style={{ position: "absolute", top: 13, right: "50%", width: "100%", height: 2, background: isDone || isCurrent ? "var(--coral)" : t.todo }} />
              )}
              <div style={{
                position: "relative", width: 28, height: 28, borderRadius: "50%",
                background: isDone ? "var(--coral)" : t.card === "#fff" ? "#fff" : "#1a1a18",
                border: `2px solid ${isDone || isCurrent ? "var(--coral)" : t.todo}`,
                boxShadow: isCurrent ? `0 0 0 5px ${t.glow}` : "none",
                display: "flex", alignItems: "center", justifyContent: "center",
                fontFamily: "var(--font-b)", fontSize: 12, fontWeight: 700, color: isCurrent ? "var(--coral)" : t.muted,
              }}>
                {isDone ? <Check size={14} color="#fff" strokeWidth={3} /> : i + 1}
              </div>
              <div style={{ marginTop: 7, textAlign: "center", fontFamily: "var(--font-b)", fontSize: 11, lineHeight: 1.3, padding: "0 4px", fontWeight: isCurrent ? 700 : 500, color: isCurrent || isDone ? t.text : t.muted }}>
                {s.short}
              </div>
            </div>
          );
        })}
      </div>

      {/* Current step */}
      {allDone ? (
        <div style={{ display: "flex", alignItems: "center", gap: 14, padding: "14px 16px", borderRadius: 14, background: "rgba(31,157,85,.08)", border: "1px solid rgba(31,157,85,.2)", flexWrap: "wrap" }}>
          <div style={{ flex: 1, minWidth: 200 }}>
            <div style={{ fontFamily: "var(--font-d)", fontSize: 15, fontWeight: 700, color: t.text, marginBottom: 2 }}>{doneTitle}</div>
            <div style={{ fontFamily: "var(--font-b)", fontSize: 13, color: t.muted, lineHeight: 1.55 }}>{doneText}</div>
          </div>
          {doneAction && <ActionButton action={doneAction} />}
        </div>
      ) : (
        <div style={{ display: "flex", alignItems: "center", gap: 14, padding: "14px 16px", borderRadius: 14, background: t.panel, borderLeft: "3px solid var(--coral)", flexWrap: "wrap" }}>
          <div style={{ flex: 1, minWidth: 220 }}>
            <div style={{ fontFamily: "var(--font-b)", fontSize: 10, fontWeight: 700, textTransform: "uppercase", letterSpacing: 1.2, color: t.muted, marginBottom: 3 }}>
              Next step · {currentIdx + 1} of {steps.length}
            </div>
            <div style={{ fontFamily: "var(--font-d)", fontSize: 16, fontWeight: 700, color: t.text, marginBottom: 3 }}>{current.title}</div>
            <div style={{ fontFamily: "var(--font-b)", fontSize: 13, color: t.muted, lineHeight: 1.55 }}>{current.desc}</div>
            {current.waiting && (
              <div style={{ display: "inline-flex", alignItems: "center", gap: 6, marginTop: 8, padding: "5px 11px", borderRadius: 100, background: "rgba(229,161,0,.12)", color: "#b07800", fontFamily: "var(--font-b)", fontSize: 12, fontWeight: 600 }}>
                <Clock size={12} /> {current.waiting}
              </div>
            )}
          </div>
          {current.action && <ActionButton action={current.action} />}
        </div>
      )}

      {/* Full explanation */}
      <button onClick={() => setExpanded(e => !e)}
        style={{ display: "inline-flex", alignItems: "center", gap: 5, marginTop: 14, padding: 0, background: "none", border: "none", cursor: "pointer", fontFamily: "var(--font-b)", fontSize: 12, fontWeight: 600, color: t.muted }}>
        {expanded ? "Hide" : "How does it work?"}
        <ChevronDown size={13} style={{ transform: expanded ? "rotate(180deg)" : "none", transition: "transform .2s" }} />
      </button>
      {expanded && (
        <ol style={{ listStyle: "none", marginTop: 12, display: "flex", flexDirection: "column", gap: 12 }}>
          {steps.map((s, i) => (
            <li key={s.key} style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
              <div style={{ width: 22, height: 22, borderRadius: "50%", flexShrink: 0, background: done[i] ? "var(--coral)" : t.panel, color: done[i] ? "#fff" : t.muted, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "var(--font-b)", fontSize: 11, fontWeight: 700 }}>
                {done[i] ? <Check size={12} strokeWidth={3} /> : i + 1}
              </div>
              <div>
                <div style={{ fontFamily: "var(--font-b)", fontSize: 13, fontWeight: 700, color: t.text }}>{s.title}</div>
                <div style={{ fontFamily: "var(--font-b)", fontSize: 12, color: t.muted, lineHeight: 1.55 }}>{s.desc}</div>
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function ActionButton({ action }) {
  return (
    <button onClick={action.onClick}
      style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "10px 18px", borderRadius: 100, border: "none", background: "var(--coral)", color: "#fff", fontFamily: "var(--font-b)", fontSize: 13, fontWeight: 600, cursor: "pointer", whiteSpace: "nowrap", flexShrink: 0 }}
      onMouseEnter={e => e.currentTarget.style.background = "var(--coral-deep)"}
      onMouseLeave={e => e.currentTarget.style.background = "var(--coral)"}>
      {action.label} <ArrowRight size={14} />
    </button>
  );
}
