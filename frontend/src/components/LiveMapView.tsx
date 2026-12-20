import { useState } from 'react';
import { HelpCircle, X } from 'lucide-react';
import type { RescueRecord, Shelter, Volunteer, WeatherState } from '../types';
import { LiveMap, type SelectedMapTarget } from './LiveMap';
import { PriorityBadge } from './PriorityBadge';

interface LiveMapViewProps {
  items: RescueRecord[];
  volunteers: Volunteer[];
  shelters: Shelter[];
  weather: WeatherState;
  onOpenReport: (id: string) => void;
  onOpenCase: (id: string) => void;
  onOpenShelters: () => void;
  onOpenVolunteer: (id: string) => void;
}

export function LiveMapView({
  items,
  volunteers,
  shelters,
  weather,
  onOpenReport,
  onOpenCase,
  onOpenShelters,
  onOpenVolunteer,
}: LiveMapViewProps) {
  const [showCases, setShowCases] = useState(true);
  const [showVolunteers, setShowVolunteers] = useState(true);
  const [showShelters, setShowShelters] = useState(true);
  const [showLegend, setShowLegend] = useState(false);
  const [selected, setSelected] = useState<SelectedMapTarget | null>(null);

  return (
    <div className="relative w-full h-[calc(100vh-148px)] min-h-[420px]">
      <LiveMap
        items={items}
        volunteers={volunteers}
        shelters={shelters}
        weather={weather}
        heightClass="h-full"
        showCases={showCases}
        showVolunteers={showVolunteers}
        showShelters={showShelters}
        onMarkerSelect={setSelected}
      />

      {/* 3 Floating Filter Chips */}
      <div className="absolute top-3 left-3 right-16 z-[400] flex flex-wrap gap-2 pointer-events-none">
        {(
          [
            ['Cases', showCases, () => setShowCases((v) => !v)],
            ['Volunteers', showVolunteers, () => setShowVolunteers((v) => !v)],
            ['Shelters', showShelters, () => setShowShelters((v) => !v)],
          ] as const
        ).map(([label, active, toggle]) => (
          <button
            key={label}
            type="button"
            onClick={toggle}
            className={`pointer-events-auto min-h-[44px] px-3.5 rounded-xl border text-sm font-semibold shadow-lg transition ${
              active
                ? 'bg-cyan-500 border-cyan-400 text-slate-950'
                : 'bg-slate-900/95 border-slate-700 text-slate-300'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Legend behind "?" */}
      <button
        type="button"
        aria-label="Map legend"
        onClick={() => setShowLegend((v) => !v)}
        className="absolute top-3 right-3 z-[400] min-h-[44px] min-w-[44px] rounded-xl bg-slate-900/95 border border-slate-700 text-slate-100 flex items-center justify-center shadow-lg"
      >
        <HelpCircle className="w-5 h-5" />
      </button>

      {showLegend && (
        <div className="absolute top-16 right-3 z-[400] w-64 bg-slate-900/95 border border-slate-700 rounded-xl p-3 space-y-2 shadow-xl">
          <div className="flex items-center justify-between">
            <span className="text-sm font-bold text-white">Legend</span>
            <button
              type="button"
              onClick={() => setShowLegend(false)}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <PriorityBadge band="P0" />
            <PriorityBadge band="P1" />
            <PriorityBadge band="P2" />
            <PriorityBadge band="P3" />
          </div>
          <div className="text-sm text-slate-300">V: Volunteer (dimmed if &gt;5m stale)</div>
          <div className="text-sm text-slate-300">SHL / ANIM: Shelter free / cap</div>
        </div>
      )}

      {/* Marker Tap -> Bottom Sheet (phone) / Side Card (desktop) with ONE Action */}
      {selected && (
        <div className="fixed md:absolute bottom-16 md:bottom-4 left-3 right-3 md:left-auto md:right-4 md:w-80 z-[450] bg-slate-900 border border-slate-700 rounded-xl p-4 shadow-2xl space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              {selected.kind === 'RECORD' && (
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <PriorityBadge
                      band={selected.item.priorityBand}
                      score={selected.item.priorityScore}
                    />
                    <span className="text-sm font-mono text-slate-400">
                      {selected.item.trackingCode}
                    </span>
                  </div>
                  <p className="text-sm text-white">{selected.item.translatedText}</p>
                </div>
              )}
              {selected.kind === 'VOLUNTEER' && (
                <div className="space-y-1">
                  <div className="text-base font-bold text-white">{selected.item.name}</div>
                  <div className="text-sm text-slate-300">
                    {selected.item.status} • {selected.item.skills.join(', ')}
                  </div>
                </div>
              )}
              {selected.kind === 'SHELTER' && (
                <div className="space-y-1">
                  <div className="text-base font-bold text-white">{selected.item.name}</div>
                  <div className="text-sm text-slate-300">
                    {selected.item.shelterType === 'ANIMAL'
                      ? `${selected.item.animalFree}/${selected.item.animalCapacity} kennels free`
                      : `${selected.item.humanFree}/${selected.item.humanCapacity} beds free`}
                  </div>
                </div>
              )}
            </div>
            <button
              type="button"
              aria-label="Close map card"
              onClick={() => setSelected(null)}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-slate-800 text-slate-300 shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {selected.kind === 'RECORD' && (
            <button
              type="button"
              onClick={() =>
                selected.item.entityType === 'REPORT'
                  ? onOpenReport(selected.item.id)
                  : onOpenCase(selected.item.id)
              }
              className="w-full min-h-[44px] rounded-xl bg-cyan-500 text-slate-950 font-bold text-sm"
            >
              {selected.item.entityType === 'REPORT' ? 'Open in Reports' : 'Open Case'}
            </button>
          )}
          {selected.kind === 'VOLUNTEER' && (
            <button
              type="button"
              onClick={() => onOpenVolunteer(selected.item.id)}
              className="w-full min-h-[44px] rounded-xl bg-cyan-500 text-slate-950 font-bold text-sm"
            >
              Open Volunteer View
            </button>
          )}
          {selected.kind === 'SHELTER' && (
            <button
              type="button"
              onClick={onOpenShelters}
              className="w-full min-h-[44px] rounded-xl bg-cyan-500 text-slate-950 font-bold text-sm"
            >
              Open Shelters
            </button>
          )}
        </div>
      )}
    </div>
  );
}
