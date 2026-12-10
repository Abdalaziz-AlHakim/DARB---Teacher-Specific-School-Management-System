import { useEffect, useRef } from 'react';
import { X, RotateCcw, Accessibility, Eye, BookOpen, Keyboard, Shield } from 'lucide-react';
import {
  useThemeAccessibility,
  type AccessibilityPreset,
} from '../context/ThemeAccessibilityContext';

const PRESETS: Array<{
  id: AccessibilityPreset;
  label: string;
  desc: string;
  icon: typeof Eye;
}> = [
  { id: 'standard', label: 'Standard', desc: 'Balanced defaults (WCAG 2.2 AA)', icon: Accessibility },
  {
    id: 'low-vision',
    label: 'Low Vision / High Contrast',
    desc: 'AAA contrast, 112.5% text, bold focus rings',
    icon: Eye,
  },
  {
    id: 'dyslexia',
    label: 'Dyslexia-Friendly Reading',
    desc: 'Wider letter & word spacing, 1.75 line height',
    icon: BookOpen,
  },
  {
    id: 'motor',
    label: 'Motor / Keyboard-First',
    desc: '44×44px tap targets, persistent focus outlines',
    icon: Keyboard,
  },
  {
    id: 'motion-safe',
    label: 'Motion & Seizure Safe',
    desc: 'Disables all transitions, pulses & animations',
    icon: Shield,
  },
];

export function AccessibilityDrawer({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { a11y, applyPreset, updateA11y, resetA11y } = useThemeAccessibility();
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    closeBtnRef.current?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="a11y-drawer-title"
    >
      <div className="fixed inset-0 bg-slate-950/60" onClick={onClose} aria-hidden="true" />

      <aside
        className="relative z-10 flex h-full w-full max-w-md flex-col bg-white border-s border-slate-200 shadow-2xl overflow-y-auto"
        style={{ insetInlineEnd: 0 }}
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 p-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-teal-700">
              WCAG 2.2 AA &amp; EN 301 549
            </p>
            <h2 id="a11y-drawer-title" className="text-lg font-bold text-slate-900">
              Accessibility &amp; Display
            </h2>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close accessibility settings"
            className="rounded-lg p-2 text-slate-600 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5 space-y-6 flex-1">
          {/* Preset Profiles */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Accessibility Profiles
            </h3>
            <div className="space-y-2">
              {PRESETS.map((p) => {
                const Icon = p.icon;
                const active = a11y.preset === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => applyPreset(p.id)}
                    className={`w-full flex items-start gap-3 rounded-xl border p-3 text-start transition-colors ${
                      active
                        ? 'border-teal-700 bg-teal-50/70'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <Icon className="h-5 w-5 text-teal-700 shrink-0 mt-0.5" strokeWidth={1.75} />
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{p.label}</p>
                      <p className="text-xs text-slate-600">{p.desc}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Font Size Scaler */}
          <section className="space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Text Size Scale
            </h3>
            <div className="grid grid-cols-3 gap-2">
              {([100, 112.5, 125] as const).map((scale) => (
                <button
                  key={scale}
                  type="button"
                  aria-pressed={a11y.fontScale === scale}
                  onClick={() => updateA11y({ fontScale: scale })}
                  className={`rounded-lg border py-2 text-xs font-bold tabular-nums ${
                    a11y.fontScale === scale
                      ? 'border-teal-700 bg-teal-700 text-white'
                      : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100'
                  }`}
                >
                  {scale}%
                </button>
              ))}
            </div>
          </section>

          {/* Granular Toggles */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Granular Controls
            </h3>
            {(
              [
                ['highContrast', 'High Contrast Mode (AAA)'],
                ['dyslexiaSpacing', 'Dyslexia-Friendly Spacing'],
                ['largeTargets', 'Large Click Targets (44×44px)'],
                ['reducedMotion', 'Reduce Motion & Animations'],
                ['underlineLinks', 'Underline All Links & Nav'],
                ['colorBlindSafe', 'Color-Blind Safe Status Symbols (✓ ✕ ◷ ◆)'],
              ] as const
            ).map(([key, label]) => (
              <label
                key={key}
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 cursor-pointer"
              >
                <span className="text-xs font-medium text-slate-800">{label}</span>
                <input
                  type="checkbox"
                  checked={a11y[key]}
                  onChange={(e) => updateA11y({ [key]: e.target.checked })}
                  className="h-4 w-4 accent-teal-700"
                />
              </label>
            ))}
          </section>
        </div>

        <div className="border-t border-slate-200 p-4 flex items-center justify-between">
          <button
            type="button"
            onClick={resetA11y}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reset Defaults
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
          >
            Done
          </button>
        </div>
      </aside>
    </div>
  );
}
