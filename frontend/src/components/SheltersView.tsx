import { useEffect, useState } from 'react';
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

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [segment]);

  const filteredShelters = shelters.filter((s) =>
    segment === 'HUMAN' ? s.humanCapacity > 0 : segment === 'ANIMAL' ? s.animalCapacity > 0 : true
  );

  const totalBlankets = shelters.reduce((sum, s) => sum + (s.inventory?.BLANKET || 0), 0);
  const totalFood = shelters.reduce((sum, s) => sum + (s.inventory?.FOOD_PACKET || 0), 0);

  return (
    <div className="space-y-4">
      {/* Segmented Control: Human | Animal | Supplies */}
      <div className="grid grid-cols-3 gap-2 bg-[#F3EDE0] p-1 rounded-xl border border-[#E7DFCF] max-w-md">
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
            className={`min-h-[44px] rounded-xl text-[13px] font-semibold transition ${
              segment === val ? 'bg-[#0F766E] text-[#FFFDF8]' : 'text-[#2B2620]'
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
            const barColor =
              usedPct > 90 ? '#DC2626' : usedPct > 70 ? '#CA8A04' : '#0F766E';
            const isOpen = expandedId === s.id;

            return (
              <div key={s.id} className="wr-card p-4 space-y-3">
                <button
                  type="button"
                  onClick={() => setExpandedId(isOpen ? null : s.id)}
                  className="w-full min-h-[44px] text-left flex items-start justify-between gap-2"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="text-[18px] font-semibold text-[#2B2620] truncate">
                      {s.name}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[13px]">
                      <span className="text-[#0F766E] font-semibold tabular-nums">
                        {free} free / {cap}
                      </span>
                      {s.isStale && (
                        <span className="px-2 py-0.5 rounded-xl bg-[#F3EDE0] border border-dashed border-[#A8A092] text-[#2B2620] font-semibold">
                          STALE
                        </span>
                      )}
                      {s.lowStock && (
                        <span className="px-2 py-0.5 rounded-xl bg-[#FCE9D4] border border-[#F0C896] text-[#7C3A06] font-semibold">
                          LOW
                        </span>
                      )}
                    </div>
                  </div>
                  {isOpen ? (
                    <ChevronUp className="w-5 h-5 text-[#7A7164] shrink-0" />
                  ) : (
                    <ChevronDown className="w-5 h-5 text-[#7A7164] shrink-0" />
                  )}
                </button>

                {/* Occupancy Bar (teal, amber >70%, red >90%) */}
                <div className="h-2.5 w-full rounded-xl bg-[#F3EDE0] overflow-hidden border border-[#E7DFCF]">
                  <div
                    className="h-full transition-all"
                    style={{ width: `${usedPct}%`, backgroundColor: barColor }}
                  />
                </div>

                {isOpen && (
                  <div className="pt-2 border-t border-[#E7DFCF] space-y-3">
                    <div className="flex flex-wrap gap-1.5">
                      {s.facilities.map((f) => (
                        <span
                          key={f}
                          className="px-2.5 py-1 rounded-xl bg-[#F3EDE0] border border-[#E7DFCF] text-[13px] text-[#2B2620]"
                        >
                          {f}
                        </span>
                      ))}
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[13px]">
                      <span className="text-[#7A7164] tabular-nums">
                        Occupied: <strong className="text-[#2B2620] font-semibold">{occ}</strong> •
                        Reserved: <strong className="text-[#2B2620] font-semibold">{res}</strong>
                      </span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onAdjustOccupancy(s.id, segment, -1)}
                          className="min-h-[44px] min-w-[44px] rounded-xl bg-[#FFFDF8] border border-[#E7DFCF] font-semibold text-[#2B2620]"
                        >
                          -
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onAdjustOccupancy(s.id, segment, 1)}
                          className="min-h-[44px] min-w-[44px] rounded-xl bg-[#FFFDF8] border border-[#E7DFCF] font-semibold text-[#2B2620]"
                        >
                          +
                        </button>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={busy || free <= 0}
                      onClick={() => onReserveBed(s.id, segment)}
                      className="w-full min-h-[44px] rounded-xl bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-40 text-[#FFFDF8] font-semibold text-[15px]"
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

      {/* SUPPLIES TAB */}
      {segment === 'SUPPLIES' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="wr-card p-4">
              <div className="text-[13px] text-[#7A7164]">Blankets in Stock</div>
              <div className="text-[28px] font-semibold text-[#0F766E] mt-1 tabular-nums leading-tight">
                {totalBlankets}
              </div>
            </div>
            <div className="wr-card p-4">
              <div className="text-[13px] text-[#7A7164]">Food Packets</div>
              <div className="text-[28px] font-semibold text-[#2B2620] mt-1 tabular-nums leading-tight">
                {totalFood}
              </div>
            </div>
          </div>

          <div className="space-y-2">
            {shelters.map((s) => (
              <div
                key={s.id}
                className="wr-card p-3 flex flex-wrap items-center justify-between gap-3 text-[13px]"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-[#2B2620] text-[15px] truncate">{s.name}</div>
                  {s.lowStock && (
                    <span className="text-[#7C3A06] bg-[#FCE9D4] px-2 py-0.5 rounded-xl font-semibold">
                      LOW STOCK
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[#7A7164]">Blankets:</span>
                    <strong className="text-[#2B2620] font-semibold w-7 text-center tabular-nums">
                      {s.inventory.BLANKET}
                    </strong>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onAdjustInventory(s.id, -1, 0)}
                      className="min-h-[44px] min-w-[44px] rounded-xl bg-[#FFFDF8] border border-[#E7DFCF] font-semibold text-[#2B2620]"
                    >
                      -1
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onAdjustInventory(s.id, 1, 0)}
                      className="min-h-[44px] min-w-[44px] rounded-xl bg-[#FFFDF8] border border-[#E7DFCF] font-semibold text-[#2B2620]"
                    >
                      +1
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[#7A7164]">Food:</span>
                    <strong className="text-[#2B2620] font-semibold w-7 text-center tabular-nums">
                      {s.inventory.FOOD_PACKET}
                    </strong>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onAdjustInventory(s.id, 0, -1)}
                      className="min-h-[44px] min-w-[44px] rounded-xl bg-[#FFFDF8] border border-[#E7DFCF] font-semibold text-[#2B2620]"
                    >
                      -1
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onAdjustInventory(s.id, 0, 1)}
                      className="min-h-[44px] min-w-[44px] rounded-xl bg-[#FFFDF8] border border-[#E7DFCF] font-semibold text-[#2B2620]"
                    >
                      +1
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
