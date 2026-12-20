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
            className={`pointer-events-auto min-h-[44px] px-4 rounded-xl border text-[13px] font-semibold shadow-sm transition ${
              active
                ? 'bg-[#0F766E] border-[#0F766E] text-[#FFFDF8]'
                : 'bg-[#FFFDF8] border-[#E7DFCF] text-[#2B2620]'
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
        className="absolute top-3 right-3 z-[400] min-h-[44px] min-w-[44px] rounded-xl bg-[#FFFDF8] border border-[#E7DFCF] text-[#2B2620] flex items-center justify-center shadow-sm"
      >
        <HelpCircle className="w-5 h-5" />
      </button>

      {showLegend && (
        <div className="absolute top-16 right-3 z-[400] w-64 wr-card p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[15px] font-semibold text-[#2B2620]">Legend</span>
            <button
              type="button"
              aria-label="Close legend"
              onClick={() => setShowLegend(false)}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center text-[#7A7164]"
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
          <div className="text-[13px] text-[#2B2620]">
            V: Volunteer (dashed #A8A092 if &gt;5m stale)
          </div>
          <div className="text-[13px] text-[#2B2620]">SHL / ANIM: Shelter free / capacity</div>
        </div>
      )}

      {/* Marker Tap -> Bottom Sheet (phone) / Side Card (desktop) with ONE Action */}
      {selected && (
        <div className="fixed md:absolute bottom-16 md:bottom-4 left-3 right-3 md:left-auto md:right-4 md:w-80 z-[450] wr-card p-4 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              {selected.kind === 'RECORD' && (
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <PriorityBadge
                      band={selected.item.priorityBand}
                      score={selected.item.priorityScore}
                    />
                    <span className="text-[13px] text-[#7A7164] tabular-nums">
                      {selected.item.trackingCode}
                    </span>
                  </div>
                  <p className="text-[15px] text-[#2B2620]">{selected.item.translatedText}</p>
                </div>
              )}
              {selected.kind === 'VOLUNTEER' && (
                <div className="space-y-1">
                  <div className="text-[18px] font-semibold text-[#2B2620]">
                    {selected.item.name}
                  </div>
                  <div className="text-[13px] text-[#7A7164]">
                    {selected.item.status} • {selected.item.skills.join(', ')}
                  </div>
                </div>
              )}
              {selected.kind === 'SHELTER' && (
                <div className="space-y-1">
                  <div className="text-[18px] font-semibold text-[#2B2620]">
                    {selected.item.name}
                  </div>
                  <div className="text-[13px] text-[#7A7164] tabular-nums">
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
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-[#F3EDE0] border border-[#E7DFCF] text-[#2B2620] shrink-0"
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
              className="w-full min-h-[44px] rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-[#FFFDF8] font-semibold text-[15px]"
            >
              {selected.item.entityType === 'REPORT' ? 'Open in Reports' : 'Open Case'}
            </button>
          )}
          {selected.kind === 'VOLUNTEER' && (
            <button
              type="button"
              onClick={() => onOpenVolunteer(selected.item.id)}
              className="w-full min-h-[44px] rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-[#FFFDF8] font-semibold text-[15px]"
            >
              Open Volunteer View
            </button>
          )}
          {selected.kind === 'SHELTER' && (
            <button
              type="button"
              onClick={onOpenShelters}
              className="w-full min-h-[44px] rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-[#FFFDF8] font-semibold text-[15px]"
            >
              Open Shelters
            </button>
          )}
        </div>
      )}
    </div>
  );
}
