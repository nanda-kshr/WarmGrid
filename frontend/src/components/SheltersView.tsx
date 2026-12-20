import { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { Shelter } from '../types';

interface SheltersViewProps {
  shelters: Shelter[];
  onAdjustOccupancy: (id: string, subjectType: 'HUMAN' | 'ANIMAL', delta: number) => Promise<void>;
  onReserveBed: (id: string, subjectType: 'HUMAN' | 'ANIMAL') => Promise<void>;
  onAdjustInventory: (id: string, blanketDelta: number, foodDelta: number) => Promise<void>;
  busy: boolean;
}

export function SheltersView({
  shelters,
  onAdjustOccupancy,
  onReserveBed,
  onAdjustInventory,
  busy,
}: SheltersViewProps) {
  const [segment, setSegment] = useState<'HUMAN' | 'ANIMAL' | 'SUPPLIES'>('HUMAN');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const filteredShelters = shelters.filter((s) =>
    segment === 'HUMAN' ? s.humanCapacity > 0 : segment === 'ANIMAL' ? s.animalCapacity > 0 : true
  );

  const totalBlankets = shelters.reduce((sum, s) => sum + (s.inventory?.BLANKET || 0), 0);
  const totalFood = shelters.reduce((sum, s) => sum + (s.inventory?.FOOD_PACKET || 0), 0);

  return (
    <div className="space-y-4">
      {/* Segmented Control: Human | Animal | Supplies */}
      <div className="grid grid-cols-3 gap-2 bg-slate-900 p-1 rounded-xl border border-slate-800 max-w-md">
        {(
          [
            ['HUMAN', 'Human'],
            ['ANIMAL', 'Animal'],
            ['SUPPLIES', 'Supplies'],
          ] as const
        ).map(([val, label]) => (
          <button
            key={val}
            type="button"
            onClick={() => setSegment(val)}
            className={`min-h-[44px] rounded-xl text-sm font-semibold transition ${
              segment === val ? 'bg-cyan-500 text-slate-950' : 'text-slate-300'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* HUMAN / ANIMAL COMPACT CARDS */}
      {segment !== 'SUPPLIES' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filteredShelters.map((s) => {
            const isAnimal = segment === 'ANIMAL';
            const cap = isAnimal ? s.animalCapacity : s.humanCapacity;
            const occ = isAnimal ? s.animalOccupied : s.humanOccupied;
            const res = isAnimal ? s.animalReserved : s.humanReserved;
            const free = isAnimal ? s.animalFree : s.humanFree;
            const usedPct = cap > 0 ? Math.min(100, Math.round(((occ + res) / cap) * 100)) : 0;
            const isOpen = expandedId === s.id;

            return (
              <div
                key={s.id}
                className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3"
              >
                <button
                  type="button"
                  onClick={() => setExpandedId(isOpen ? null : s.id)}
                  className="w-full min-h-[44px] text-left flex items-start justify-between gap-2"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="text-base font-bold text-white truncate">{s.name}</div>
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="text-cyan-400 font-semibold">
                        {free} free / {cap}
                      </span>
                      {s.isStale && (
                        <span className="px-2 py-0.5 rounded-xl bg-slate-800 border border-slate-700 text-slate-200 font-semibold">
                          STALE
                        </span>
                      )}
                      {s.lowStock && (
                        <span className="px-2 py-0.5 rounded-xl bg-slate-800 border border-cyan-500/50 text-cyan-300 font-semibold">
                          LOW
                        </span>
                      )}
                    </div>
                  </div>
                  {isOpen ? (
                    <ChevronUp className="w-5 h-5 text-slate-400 shrink-0" />
                  ) : (
                    <ChevronDown className="w-5 h-5 text-slate-400 shrink-0" />
                  )}
                </button>

                {/* Occupancy Bar */}
                <div className="h-2.5 w-full rounded-xl bg-slate-950 overflow-hidden border border-slate-800">
                  <div
                    className="h-full bg-cyan-500 transition-all"
                    style={{ width: `${usedPct}%` }}
                  />
                </div>

                {isOpen && (
                  <div className="pt-2 border-t border-slate-800 space-y-3">
                    <div className="flex flex-wrap gap-1.5">
                      {s.facilities.map((f) => (
                        <span
                          key={f}
                          className="px-2.5 py-1 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-300"
                        >
                          {f}
                        </span>
                      ))}
                    </div>

                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="text-slate-300">
                        Occupied: <strong className="text-white">{occ}</strong> • Reserved:{' '}
                        <strong className="text-white">{res}</strong>
                      </span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onAdjustOccupancy(s.id, segment, -1)}
                          className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-800 border border-slate-700 font-bold text-white"
                        >
                          -
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onAdjustOccupancy(s.id, segment, 1)}
                          className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-800 border border-slate-700 font-bold text-white"
                        >
                          +
                        </button>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={busy || free <= 0}
                      onClick={() => onReserveBed(s.id, segment)}
                      className="w-full min-h-[44px] rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-slate-950 font-bold text-sm"
                    >
                      Reserve bed (45m)
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* SUPPLIES TAB: Two Big Counters */}
      {segment === 'SUPPLIES' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
              <div className="text-sm text-slate-400">Blankets in Stock</div>
              <div className="text-2xl font-bold text-cyan-400 mt-1">{totalBlankets}</div>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
              <div className="text-sm text-slate-400">Food Packets</div>
              <div className="text-2xl font-bold text-white mt-1">{totalFood}</div>
            </div>
          </div>

          <div className="space-y-2">
            {shelters.map((s) => (
              <div
                key={s.id}
                className="bg-slate-900 border border-slate-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 text-sm"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-white truncate">{s.name}</div>
                  {s.lowStock && <span className="text-cyan-300 font-semibold">LOW STOCK</span>}
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-1.5">
                    <span className="text-slate-400">Blankets:</span>
                    <strong className="text-white w-7 text-center">{s.inventory.BLANKET}</strong>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onAdjustInventory(s.id, -1, 0)}
                      className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-800 border border-slate-700 font-bold"
                    >
                      -1
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onAdjustInventory(s.id, 5, 0)}
                      className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-800 border border-slate-700 font-bold"
                    >
                      +5
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-slate-400">Food:</span>
                    <strong className="text-white w-7 text-center">
                      {s.inventory.FOOD_PACKET}
                    </strong>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onAdjustInventory(s.id, 0, -1)}
                      className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-800 border border-slate-700 font-bold"
                    >
                      -1
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onAdjustInventory(s.id, 0, 5)}
                      className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-800 border border-slate-700 font-bold"
                    >
                      +5
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
