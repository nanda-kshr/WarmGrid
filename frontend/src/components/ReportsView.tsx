import { useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  GitMerge,
  MoreHorizontal,
} from 'lucide-react';
import type { RescueRecord, Shelter } from '../types';
import { LiveMap } from './LiveMap';
import { PriorityBadge } from './PriorityBadge';

interface ReportsViewProps {
  reports: RescueRecord[];
  shelters: Shelter[];
  selectedReportId: string | null;
  onSelectReport: (id: string) => void;
  onVerify: (id: string) => Promise<void>;
  onReject: (id: string, reason: string) => Promise<void>;
  onRequestInfo: (id: string, note: string) => Promise<void>;
  onMerge: (sourceId: string, targetId: string) => Promise<void>;
  busy: boolean;
}

function formatAge(iso: string): string {
  const mins = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 60) return `${mins}m ago`;
  return `${Math.floor(mins / 60)}h ${mins % 60}m`;
}

const TERM_SHADES: Record<string, string> = {
  life: 'bg-cyan-400',
  vuln: 'bg-cyan-500',
  exposure: 'bg-cyan-600',
  weather: 'bg-sky-500',
  cred: 'bg-slate-400',
  crowd: 'bg-slate-500',
  age: 'bg-slate-600',
};

export function ReportsView({
  reports,
  shelters,
  selectedReportId,
  onSelectReport,
  onVerify,
  onReject,
  onRequestInfo,
  onMerge,
  busy,
}: ReportsViewProps) {
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
  const [showOriginal, setShowOriginal] = useState(false);
  const [showWhyScore, setShowWhyScore] = useState(false);
  const [showMergeList, setShowMergeList] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [showRejectModal, setShowRejectModal] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [showInfoModal, setShowInfoModal] = useState(false);
  const [infoNote, setInfoNote] = useState('');

  const selected = reports.find((r) => r.id === selectedReportId) || reports[0] || null;

  const openReport = (id: string) => {
    onSelectReport(id);
    setMobileDetailOpen(true);
    setShowOriginal(false);
    setShowWhyScore(false);
    setShowMergeList(false);
    setShowDetails(false);
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
      {/* PANE 1: Report Queue (hidden on mobile when detail is open) */}
      <div
        className={`${
          mobileDetailOpen ? 'hidden md:block' : 'block'
        } md:col-span-5 min-[1200px]:col-span-4 bg-slate-900 border border-slate-800 rounded-xl p-3 space-y-2`}
      >
        <div className="flex items-center justify-between px-1">
          <h2 className="text-base font-bold text-white">Incoming Reports ({reports.length})</h2>
          <span className="hidden md:inline text-sm font-mono text-slate-400">J/K • V • R</span>
        </div>

        {reports.length === 0 && (
          <p className="text-sm text-slate-400 p-4 text-center">No pending reports.</p>
        )}

        <div className="space-y-2">
          {reports.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => openReport(r.id)}
              className={`w-full min-h-[64px] text-left rounded-xl p-3 border transition space-y-1.5 ${
                selected?.id === r.id
                  ? 'bg-cyan-950/30 border-cyan-500'
                  : 'bg-slate-950 border-slate-800 hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <PriorityBadge band={r.priorityBand} score={r.priorityScore} />
                  <span className="text-sm font-mono text-slate-400">{r.trackingCode}</span>
                </div>
                <span className="text-sm text-slate-400 shrink-0">{formatAge(r.createdAt)}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm text-slate-100 truncate flex-1">{r.translatedText}</p>
                {r.possibleDuplicates?.length > 0 && (
                  <span className="px-2 py-0.5 rounded-xl bg-slate-800 border border-slate-700 text-cyan-300 text-sm font-semibold shrink-0">
                    {r.possibleDuplicates.length} dup
                  </span>
                )}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* PANE 2: Report Detail (hidden on mobile unless opened) */}
      <div
        className={`${
          mobileDetailOpen ? 'block' : 'hidden md:block'
        } md:col-span-7 min-[1200px]:col-span-5 bg-slate-900 border border-slate-800 rounded-xl p-4 pb-24 md:pb-4 space-y-4`}
      >
        {!selected ? (
          <div className="p-6 text-center text-sm text-slate-400">
            Select a report to review translation, score, and duplicates.
          </div>
        ) : (
          <>
            {/* Mobile Back button */}
            <button
              type="button"
              onClick={() => setMobileDetailOpen(false)}
              className="md:hidden min-h-[44px] inline-flex items-center gap-1.5 text-sm font-semibold text-cyan-400"
            >
              <ChevronLeft className="w-4 h-4" />
              Back to Reports
            </button>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <PriorityBadge band={selected.priorityBand} />
                <span className="font-mono text-sm text-slate-300">{selected.trackingCode}</span>
              </div>
              <span className="text-sm text-slate-400">n={selected.nReporters} reporter(s)</span>
            </div>

            {/* Translated Text + Original Toggle */}
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-2">
              <p className="text-base font-semibold text-white leading-relaxed">
                {selected.translatedText}
              </p>
              {selected.originalText !== selected.translatedText && (
                <div>
                  <button
                    type="button"
                    onClick={() => setShowOriginal((v) => !v)}
                    className="min-h-[44px] text-sm text-cyan-400 hover:text-cyan-300 font-semibold underline"
                  >
                    {showOriginal
                      ? 'Hide original text'
                      : `Show original (${selected.detectedLanguage})`}
                  </button>
                  {showOriginal && (
                    <p className="text-sm text-slate-300 mt-1 pt-2 border-t border-slate-800">
                      {selected.originalText} ({selected.translationSource})
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Big Score Number + Stacked Bar + Collapsed "Why this score?" */}
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-3">
              <div className="flex items-baseline justify-between">
                <span className="text-sm font-semibold text-slate-300">Priority Score</span>
                <span className="text-2xl font-bold text-white font-mono">
                  {selected.priorityScore.toFixed(1)}
                  <span className="text-sm text-slate-400 font-normal">/100</span>
                </span>
              </div>

              {/* Stacked Bar */}
              <div
                className="h-3 w-full rounded-xl bg-slate-900 overflow-hidden flex"
                aria-label="Priority score stacked breakdown"
              >
                {selected.breakdown.map((b) => (
                  <div
                    key={b.term}
                    style={{ width: `${Math.max(1, b.points)}%` }}
                    className={TERM_SHADES[b.term] || 'bg-slate-500'}
                    title={`${b.term}: +${b.points}`}
                  />
                ))}
              </div>

              <button
                type="button"
                onClick={() => setShowWhyScore((v) => !v)}
                className="w-full min-h-[44px] flex items-center justify-between text-sm font-semibold text-cyan-400"
              >
                <span>Why this score? (7 terms)</span>
                {showWhyScore ? (
                  <ChevronUp className="w-4 h-4" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
              </button>

              {showWhyScore && (
                <div className="space-y-2 pt-2 border-t border-slate-800">
                  {selected.breakdown.map((b) => (
                    <div
                      key={b.term}
                      className="flex items-center justify-between text-sm bg-slate-900 rounded-xl px-3 py-2"
                    >
                      <div>
                        <span className="uppercase font-semibold text-slate-200">{b.term}</span>{' '}
                        <span className="text-slate-400">({b.reason})</span>
                      </div>
                      <span className="font-mono font-semibold text-cyan-300">+{b.points}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Duplicate Banner -> Opens Merge List */}
            {selected.possibleDuplicates?.length > 0 && (
              <div className="bg-slate-950 border border-cyan-500/40 rounded-xl p-3 space-y-3">
                <button
                  type="button"
                  onClick={() => setShowMergeList((v) => !v)}
                  className="w-full min-h-[44px] flex items-center justify-between text-sm font-semibold text-cyan-300"
                >
                  <span className="inline-flex items-center gap-2">
                    <GitMerge className="w-4 h-4" />
                    {selected.possibleDuplicates.length} possible duplicate(s) within 300m
                  </span>
                  {showMergeList ? (
                    <ChevronUp className="w-4 h-4" />
                  ) : (
                    <ChevronDown className="w-4 h-4" />
                  )}
                </button>

                {showMergeList && (
                  <div className="space-y-2 pt-2 border-t border-slate-800">
                    {selected.possibleDuplicates.map((dup) => (
                      <div
                        key={dup.id}
                        className="flex items-center justify-between gap-2 bg-slate-900 rounded-xl p-3 text-sm"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-white">
                            {dup.trackingCode || dup.id} • {dup.distanceM}m
                          </div>
                          <div className="text-slate-400 truncate">{dup.summary}</div>
                        </div>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onMerge(dup.id, selected.id)}
                          className="min-h-[44px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-cyan-500/50 text-cyan-300 font-semibold shrink-0"
                        >
                          Merge
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Details Accordion (phone, coords, photo, mini map) */}
            <div className="bg-slate-950 border border-slate-800 rounded-xl">
              <button
                type="button"
                onClick={() => setShowDetails((v) => !v)}
                className="w-full min-h-[44px] px-3 flex items-center justify-between text-sm font-semibold text-slate-200"
              >
                <span>Details (phone, coords, photo, map)</span>
                {showDetails ? (
                  <ChevronUp className="w-4 h-4" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
              </button>
              {showDetails && (
                <div className="p-3 pt-2 border-t border-slate-800 space-y-3 text-sm">
                  <div className="text-slate-300">
                    Phone:{' '}
                    <span className="font-mono text-white">
                      {selected.phone || 'Not provided'}
                    </span>
                  </div>
                  <div className="text-slate-300">
                    Location: {selected.locationLabel} ({selected.lat.toFixed(4)},{' '}
                    {selected.lon.toFixed(4)})
                  </div>
                  {selected.photoUrl && (
                    <img
                      src={selected.photoUrl}
                      alt="Incident evidence"
                      className="max-h-40 rounded-xl border border-slate-800 object-cover"
                    />
                  )}
                  <LiveMap
                    items={[selected]}
                    shelters={shelters}
                    heightClass="h-[180px]"
                    selectedPin={{ lat: selected.lat, lon: selected.lon }}
                  />
                </div>
              )}
            </div>

            {/* Desktop inline sticky-style Action Bar (ONE primary: Verify) */}
            <div className="hidden md:flex items-center gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                disabled={busy}
                onClick={() => onVerify(selected.id)}
                className="flex-1 min-h-[44px] px-4 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-sm"
              >
                Verify (V)
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setShowRejectModal(true)}
                className="min-h-[44px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-semibold text-sm"
              >
                Reject (R)
              </button>
              <button
                type="button"
                aria-label="More report actions"
                disabled={busy}
                onClick={() => setShowInfoModal(true)}
                className="min-h-[44px] min-w-[44px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 inline-flex items-center justify-center gap-1 text-sm"
              >
                <MoreHorizontal className="w-4 h-4" />
                <span>Request info</span>
              </button>
            </div>
          </>
        )}
      </div>

      {/* PANE 3 (>=1200px Desktop Third Pane: Live Context & Pin) */}
      <div className="hidden min-[1200px]:block min-[1200px]:col-span-3 bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-4">
        <h3 className="text-base font-bold text-white">Location &amp; Context</h3>
        {selected ? (
          <>
            <LiveMap
              items={[selected]}
              shelters={shelters}
              heightClass="h-[240px]"
              selectedPin={{ lat: selected.lat, lon: selected.lon }}
            />
            <div className="space-y-2 text-sm">
              <div className="rounded-xl bg-slate-950 border border-slate-800 p-3">
                <div className="text-slate-400">Category</div>
                <div className="font-semibold text-white">{selected.category}</div>
              </div>
              <div className="rounded-xl bg-slate-950 border border-slate-800 p-3">
                <div className="text-slate-400">Reporter Phone</div>
                <div className="font-mono text-white">{selected.phone || 'Not provided'}</div>
              </div>
            </div>
          </>
        ) : (
          <p className="text-sm text-slate-400">No report selected.</p>
        )}
      </div>

      {/* Phone Sticky Bottom Bar */}
      {selected && mobileDetailOpen && (
        <div className="md:hidden fixed bottom-16 inset-x-0 z-20 bg-slate-950/95 backdrop-blur border-t border-slate-800 p-3 flex items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => onVerify(selected.id)}
            className="flex-1 min-h-[48px] rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-sm"
          >
            Verify
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => setShowRejectModal(true)}
            className="min-h-[48px] px-4 rounded-xl bg-slate-800 border border-slate-700 text-slate-200 font-semibold text-sm"
          >
            Reject
          </button>
          <button
            type="button"
            aria-label="Request info"
            onClick={() => setShowInfoModal(true)}
            className="min-h-[48px] min-w-[48px] rounded-xl bg-slate-800 border border-slate-700 text-slate-200 flex items-center justify-center"
          >
            <MoreHorizontal className="w-5 h-5" />
          </button>
        </div>
      )}

      {/* Reject Reason Modal */}
      {showRejectModal && selected && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-end sm:items-center justify-center p-4">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-4">
            <h3 className="text-base font-bold text-white">Reject {selected.trackingCode}</h3>
            <input
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Reason required (e.g. False alarm / Duplicate)"
              className="w-full min-h-[44px] rounded-xl bg-slate-950 border border-slate-700 px-3 text-sm text-white"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowRejectModal(false)}
                className="flex-1 min-h-[44px] rounded-xl bg-slate-800 border border-slate-700 text-sm font-semibold text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  await onReject(selected.id, rejectReason);
                  setRejectReason('');
                  setShowRejectModal(false);
                }}
                className="flex-1 min-h-[44px] rounded-xl bg-cyan-500 text-slate-950 text-sm font-bold"
              >
                Confirm Reject
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Request Info Modal */}
      {showInfoModal && selected && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-end sm:items-center justify-center p-4">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-4">
            <h3 className="text-base font-bold text-white">Request Info ({selected.trackingCode})</h3>
            <input
              value={infoNote}
              onChange={(e) => setInfoNote(e.target.value)}
              placeholder="What info is needed?"
              className="w-full min-h-[44px] rounded-xl bg-slate-950 border border-slate-700 px-3 text-sm text-white"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowInfoModal(false)}
                className="flex-1 min-h-[44px] rounded-xl bg-slate-800 border border-slate-700 text-sm font-semibold text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  await onRequestInfo(selected.id, infoNote);
                  setInfoNote('');
                  setShowInfoModal(false);
                }}
                className="flex-1 min-h-[44px] rounded-xl bg-cyan-500 text-slate-950 text-sm font-bold"
              >
                Send Request
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
