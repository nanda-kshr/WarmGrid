import type { PriorityBand } from '../types';

const CONFIG: Record<
  PriorityBand,
  { label: string; fill: string; fg: string; shape: 'triangle' | 'diamond' | 'circle' | 'ring' }
> = {
  P0: {
    label: 'P0 CRITICAL',
    fill: '#FBE4E0',
    fg: '#B42318',
    shape: 'triangle',
  },
  P1: {
    label: 'P1 HIGH',
    fill: '#FCE9D4',
    fg: '#B54708',
    shape: 'diamond',
  },
  P2: {
    label: 'P2 MEDIUM',
    fill: '#F8F0C8',
    fg: '#8A6A05',
    shape: 'circle',
  },
  P3: {
    label: 'P3 LOW',
    fill: '#E1ECF7',
    fg: '#1D4E89',
    shape: 'ring',
  },
};

export function PriorityBadge({ band, score }: { band: PriorityBand; score?: number }) {
  const cfg = CONFIG[band] || CONFIG.P3;
  return (
    <span
      style={{ backgroundColor: cfg.fill, borderColor: cfg.fg, color: cfg.fg }}
      className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-xl border text-[13px] font-semibold tabular-nums"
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
      {typeof score === 'number' && <span>({score.toFixed(1)})</span>}
    </span>
  );
}
