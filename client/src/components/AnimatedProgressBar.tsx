import { motion, useReducedMotion } from 'framer-motion';

interface AnimatedProgressBarProps {
  label: string;
  valuePercent: number;
  targetPercent?: number;
  tone?: 'teal' | 'emerald' | 'amber' | 'rose' | 'slate';
  subtitle?: string;
}

const TONE_CLASSES: Record<NonNullable<AnimatedProgressBarProps['tone']>, string> = {
  teal: 'bg-teal-700',
  emerald: 'bg-emerald-600',
  amber: 'bg-amber-500',
  rose: 'bg-rose-600',
  slate: 'bg-slate-800',
};

/**
 * GPU-accelerated progress bar (scaleX + opacity only, 200ms ease-out, prefers-reduced-motion compliant)
 * with optional personal target marker line and tabular numerals.
 */
export function AnimatedProgressBar({
  label,
  valuePercent,
  targetPercent,
  tone = 'teal',
  subtitle,
}: AnimatedProgressBarProps) {
  const prefersReduced = useReducedMotion();
  const clamped = Math.max(0, Math.min(100, valuePercent));
  const clampedTarget =
    targetPercent !== undefined ? Math.max(0, Math.min(100, targetPercent)) : undefined;

  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-medium text-slate-800">{label}</span>
        <div className="flex items-baseline gap-2 tabular-nums">
          <span className="text-sm font-bold text-slate-900">{clamped.toFixed(1)}%</span>
          {clampedTarget !== undefined && (
            <span className="text-xs text-slate-500">/ {clampedTarget.toFixed(0)}% goal</span>
          )}
        </div>
      </div>
      <div
        className="relative h-2.5 w-full overflow-hidden rounded-full bg-slate-200/90"
        role="progressbar"
        aria-valuenow={Math.round(clamped)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={label}
      >
        <motion.div
          className={`h-full w-full origin-left rounded-full ${TONE_CLASSES[tone]}`}
          initial={prefersReduced ? { scaleX: clamped / 100, opacity: 1 } : { scaleX: 0, opacity: 0.6 }}
          animate={{ scaleX: clamped / 100, opacity: 1 }}
          transition={prefersReduced ? { duration: 0 } : { duration: 0.2, ease: 'easeOut' }}
        />
        {clampedTarget !== undefined && (
          <div
            aria-hidden="true"
            title={`Personal goal: ${clampedTarget}%`}
            className="absolute top-0 bottom-0 w-0.5 bg-slate-900/70"
            style={{ insetInlineStart: `${clampedTarget}%` }}
          />
        )}
      </div>
      {subtitle && <p className="text-xs text-slate-600 tabular-nums">{subtitle}</p>}
    </div>
  );
}
