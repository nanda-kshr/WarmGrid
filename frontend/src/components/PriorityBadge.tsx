import type { PriorityBand } from '../types';

const CONFIG: Record<
  PriorityBand,
  { label: string; classes: string; shape: 'triangle' | 'diamond' | 'circle' | 'ring' }
> = {
  P0: {
    label: 'P0 CRITICAL',
    classes: 'bg-red-950/90 text-red-200 border-red-500/80',
    shape: 'triangle',
  },
  P1: {
    label: 'P1 HIGH',
    classes: 'bg-orange-950/90 text-orange-200 border-orange-500/80',
    shape: 'diamond',
  },
  P2: {
    label: 'P2 MEDIUM',
    classes: 'bg-amber-950/90 text-amber-200 border-amber-500/80',
    shape: 'circle',
  },
  P3: {
    label: 'P3 LOW',
    classes: 'bg-sky-950/90 text-sky-200 border-sky-500/80',
    shape: 'ring',
  },
};

export function PriorityBadge({ band, score }: { band: PriorityBand; score?: number }) {
  const cfg = CONFIG[band] || CONFIG.P3;
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border text-xs font-bold tracking-wide ${cfg.classes}`}
    >
      <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" className="shrink-0">
        {cfg.shape === 'triangle' && <polygon points="6,1 11,11 1,11" fill="currentColor" />}
        {cfg.shape === 'diamond' && <polygon points="6,1 11,6 6,11 1,6" fill="currentColor" />}
        {cfg.shape === 'circle' && <circle cx="6" cy="6" r="4.5" fill="currentColor" />}
        {cfg.shape === 'ring' && (
          <circle cx="6" cy="6" r="4" fill="none" stroke="currentColor" strokeWidth="2" />
        )}
      </svg>
      <span>{cfg.label}</span>
      {typeof score === 'number' && <span className="opacity-80">({score.toFixed(1)})</span>}
    </span>
  );
}
