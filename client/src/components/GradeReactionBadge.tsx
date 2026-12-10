import { useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';

interface GradeBand {
  emoji: string;
  label: string;
  tip: string;
  badgeCls: string;
}

export function getGradeBand(percentage: number): GradeBand {
  if (percentage >= 90) {
    return {
      emoji: '🤩',
      label: 'Outstanding!',
      tip: 'Exceptional mastery — keep sharing your momentum and challenging yourself!',
      badgeCls: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    };
  }
  if (percentage >= 75) {
    return {
      emoji: '😄',
      label: 'Great job!',
      tip: 'Strong work — review the few missed points and you are right at the top.',
      badgeCls: 'bg-teal-50 text-teal-800 border-teal-200',
    };
  }
  if (percentage >= 60) {
    return {
      emoji: '🙂',
      label: 'Solid progress!',
      tip: 'Steady foundation — 15 minutes of targeted practice will push this higher.',
      badgeCls: 'bg-sky-50 text-sky-800 border-sky-200',
    };
  }
  if (percentage >= 50) {
    return {
      emoji: '😅',
      label: 'Passed — room to grow!',
      tip: 'You cleared the mark — revisit the key examples before the next checkpoint.',
      badgeCls: 'bg-amber-50 text-amber-900 border-amber-200',
    };
  }
  return {
    emoji: '💪',
    label: "Let's bounce back!",
    tip: 'Every setback is temporary — ask your teacher for a quick review and come back stronger.',
    badgeCls: 'bg-orange-50 text-orange-900 border-orange-200',
  };
}

export function GradeReactionBadge({ percentage }: { percentage: number }) {
  const prefersReduced = useReducedMotion();
  const [open, setOpen] = useState(false);
  const band = getGradeBand(percentage);

  return (
    <div className="relative inline-block">
      <motion.button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={`${band.label} (${percentage.toFixed(1)}%) — show encouragement tip`}
        whileTap={prefersReduced ? undefined : { scale: 1.18 }}
        transition={prefersReduced ? { duration: 0 } : { type: 'spring', stiffness: 450, damping: 18 }}
        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold transition-colors ${band.badgeCls}`}
      >
        <span aria-hidden="true" className="text-sm leading-none">
          {band.emoji}
        </span>
        <span className="hidden sm:inline">{band.label}</span>
      </motion.button>

      {open && (
        <div
          role="status"
          className="no-print absolute z-20 mt-1.5 w-60 rounded-xl border border-slate-200 bg-white p-3 text-start text-xs text-slate-700 shadow-lg"
          style={{ insetInlineEnd: 0 }}
        >
          <p className="font-bold text-slate-900">
            {band.emoji} {band.label}
          </p>
          <p className="mt-1 leading-relaxed">{band.tip}</p>
        </div>
      )}
    </div>
  );
}
