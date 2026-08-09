"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Viewing options for readers who need them — larger text, higher contrast,
 * stiller pages. Choices live on <html> data attributes (CSS reads them) and
 * persist in localStorage; an inline script in the layout re-applies them
 * before first paint.
 */

export type DisplaySettings = {
  text: "std" | "lg" | "xl";
  contrast: "std" | "high";
  motion: "std" | "reduce";
};

const DEFAULTS: DisplaySettings = { text: "std", contrast: "std", motion: "std" };
const STORAGE_KEY = "mm-display";

function apply(s: DisplaySettings) {
  const el = document.documentElement;
  el.dataset.text = s.text;
  el.dataset.contrast = s.contrast;
  el.dataset.motion = s.motion;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {}
}

function load(): DisplaySettings {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") };
  } catch {
    return DEFAULTS;
  }
}

export function DisplayOptions() {
  const [open, setOpen] = useState(false);
  const [settings, setSettings] = useState<DisplaySettings>(DEFAULTS);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // One-time hydration from localStorage; can't run during render because
    // the server markup must match the first client render.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSettings(load());
  }, []);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    function onClick(e: MouseEvent) {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClick);
    };
  }, [open]);

  function update(patch: Partial<DisplaySettings>) {
    const next = { ...settings, ...patch };
    setSettings(next);
    apply(next);
  }

  return (
    <div ref={panelRef} className="absolute top-4 right-4 z-40 sm:top-5 sm:right-6">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-controls="display-options"
        className="eyebrow flex cursor-pointer items-center gap-2 rounded-full border border-[var(--hairline)] bg-[var(--paper-raised)] px-3.5 py-2 transition-colors hover:border-[var(--river)]"
      >
        <span aria-hidden="true" className="display text-[0.95rem] leading-none">
          Aa
        </span>
        Display
      </button>

      {open && (
        <div
          id="display-options"
          className="mt-2 w-64 rounded-lg border border-[var(--hairline)] bg-[var(--paper-raised)] p-4 text-left shadow-[0_10px_30px_rgba(34,52,58,0.14)]"
        >
          <Group label="Text size">
            <Segment
              options={[
                ["std", "Standard"],
                ["lg", "Large"],
                ["xl", "Largest"],
              ]}
              value={settings.text}
              onChange={(v) => update({ text: v as DisplaySettings["text"] })}
            />
          </Group>
          <Group label="Contrast">
            <Segment
              options={[
                ["std", "Standard"],
                ["high", "High"],
              ]}
              value={settings.contrast}
              onChange={(v) => update({ contrast: v as DisplaySettings["contrast"] })}
            />
          </Group>
          <Group label="Motion">
            <Segment
              options={[
                ["std", "Standard"],
                ["reduce", "Reduced"],
              ]}
              value={settings.motion}
              onChange={(v) => update({ motion: v as DisplaySettings["motion"] })}
            />
          </Group>
          <p className="pt-1 text-[0.8rem] leading-snug text-[var(--ink-soft)]">
            Your choices are remembered on this device.
          </p>
        </div>
      )}
    </div>
  );
}

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="pb-3">
      <p className="eyebrow pb-1.5">{label}</p>
      {children}
    </div>
  );
}

function Segment({
  options,
  value,
  onChange,
}: {
  options: [string, string][];
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="flex gap-1.5" role="group">
      {options.map(([v, label]) => (
        <button
          key={v}
          type="button"
          aria-pressed={value === v}
          onClick={() => onChange(v)}
          className={`cursor-pointer rounded-full border px-3 py-1.5 text-[0.85rem] transition-colors ${
            value === v
              ? "border-[var(--river)] bg-[var(--river)] text-[var(--paper-raised)]"
              : "border-[var(--hairline)] bg-transparent hover:border-[var(--river)]"
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
