import { useId, useState, type FormEvent } from "react";
import { CornerDownLeft, Pin, Sparkles } from "lucide-react";

interface QuickCaptureProps {
  onCapture: (content: string, pinned: boolean) => Promise<void>;
  placeholder?: string;
}

export function QuickCapture({
  onCapture,
  placeholder = "Capture a note, link, or widget spark — press Enter to save...",
}: QuickCaptureProps) {
  const [content, setContent] = useState("");
  const [pinned, setPinned] = useState(false);
  const [saving, setSaving] = useState(false);
  const inputId = useId();

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = content.trim();
    if (!trimmed || saving) return;
    setSaving(true);
    try {
      await onCapture(trimmed, pinned);
      setContent("");
      setPinned(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-24 sm:px-6">
      <form
        onSubmit={handleSubmit}
        className="glass-panel-strong mx-auto flex w-full max-w-3xl items-center gap-2 rounded-2xl p-2 shadow-[0_14px_40px_rgba(0,0,0,0.55),0_0_0_1px_rgba(34,211,238,0.16)]"
      >
        <span
          aria-hidden="true"
          className="ml-2 hidden h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-cyan-400/14 text-cyan-300 sm:flex"
        >
          <Sparkles className="h-4 w-4" />
        </span>

        <label htmlFor={inputId} className="visually-hidden">
          Quick capture note to Memory Vault
        </label>
        <input
          id={inputId}
          type="text"
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder={placeholder}
          disabled={saving}
          className="min-h-10 min-w-0 flex-1 bg-transparent px-2 text-sm text-slate-100 placeholder:text-slate-400 focus:outline-none"
        />

        <button
          type="button"
          onClick={() => setPinned((prev) => !prev)}
          aria-pressed={pinned}
          aria-label={pinned ? "Unpin captured note" : "Pin captured note"}
          title={pinned ? "Will save pinned" : "Pin this memory"}
          className={`inline-flex min-h-9 min-w-9 shrink-0 items-center justify-center rounded-xl border ${
            pinned
              ? "border-amber-400/55 bg-amber-400/18 text-amber-200"
              : "border-slate-700/80 bg-slate-900/70 text-slate-300 hover:border-slate-500 hover:text-white"
          }`}
        >
          <Pin className="h-4 w-4" aria-hidden="true" />
        </button>

        <button
          type="submit"
          disabled={!content.trim() || saving}
          className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-xl border border-cyan-300/45 bg-cyan-400/20 px-3.5 py-2 text-xs font-semibold text-cyan-100 hover:bg-cyan-400/30 disabled:opacity-40"
        >
          <span>{saving ? "Saving..." : "Save"}</span>
          <CornerDownLeft className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </form>
    </div>
  );
}
