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
  life: 'bg-[#0F766E]',
  vuln: 'bg-[#115E59]',
  exposure: 'bg-[#15803D]',
  weather: 'bg-[#7A7164]',
  cred: 'bg-[#A8A092]',
  crowd: 'bg-[#D7EFEA]',
  age: 'bg-[#E7DFCF]',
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
      {/* PANE 1: Report Queue */}
      <div
        className={`${
          mobileDetailOpen ? 'hidden md:block' : 'block'
        } md:col-span-5 min-[1200px]:col-span-4 wr-card p-3 space-y-2`}
      >
        <div className="flex items-center justify-between px-1">
          <h2 className="text-[18px] font-semibold text-[#2B2620] tabular-nums">
            Incoming Reports ({reports.length})
          </h2>
          <span className="hidden md:inline text-[13px] text-[#7A7164]">J/K • V • R</span>
        </div>

        {reports.length === 0 && (
          <p className="text-[15px] text-[#7A7164] p-4 text-center">No pending reports.</p>
        )}

        <div className="space-y-2">
          {reports.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => openReport(r.id)}
              className={`w-full min-h-[64px] text-left rounded-xl p-3 border transition space-y-1.5 ${
                selected?.id === r.id
                  ? 'bg-[#D7EFEA] border-[#0F766E]'
                  : 'bg-[#FFFDF8] border-[#E7DFCF] hover:bg-[#F3EDE0]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <PriorityBadge band={r.priorityBand} score={r.priorityScore} />
                  <span className="text-[13px] text-[#2B2620] tabular-nums">{r.trackingCode}</span>
                </div>
                <span className="text-[13px] text-[#2B2620] shrink-0 tabular-nums">
                  {formatAge(r.createdAt)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <p className="text-[15px] text-[#2B2620] truncate flex-1">{r.translatedText}</p>
                {r.possibleDuplicates?.length > 0 && (
                  <span className="px-2 py-0.5 rounded-xl bg-[#F3EDE0] border border-[#E7DFCF] text-[#0F766E] text-[13px] font-semibold shrink-0 tabular-nums">
                    {r.possibleDuplicates.length} dup
                  </span>
                )}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* PANE 2: Report Detail */}
      <div
        className={`${
          mobileDetailOpen ? 'block' : 'hidden md:block'
        } md:col-span-7 min-[1200px]:col-span-5 wr-card p-4 pb-24 md:pb-4 space-y-4`}
      >
        {!selected ? (
          <div className="p-6 text-center text-[15px] text-[#7A7164]">
            Select a report to review translation, score, and duplicates.
          </div>
        ) : (
          <>
            <button
              type="button"
              onClick={() => setMobileDetailOpen(false)}
              className="md:hidden min-h-[44px] inline-flex items-center gap-1.5 text-[15px] font-semibold text-[#0F766E]"
            >
              <ChevronLeft className="w-4 h-4" />
              Back to Reports
            </button>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <PriorityBadge band={selected.priorityBand} />
                <span className="text-[13px] text-[#7A7164] tabular-nums">
                  {selected.trackingCode}
                </span>
              </div>
              <span className="text-[13px] text-[#7A7164] tabular-nums">
                n={selected.nReporters} reporter(s)
              </span>
            </div>

            {/* Translated Text + Original Toggle */}
            <div className="bg-[#FAF6EE] border border-[#E7DFCF] rounded-xl p-4 space-y-2">
              <p className="text-[15px] font-semibold text-[#2B2620] leading-relaxed">
                {selected.translatedText}
              </p>
              {selected.originalText !== selected.translatedText && (
                <div>
                  <button
                    type="button"
                    onClick={() => setShowOriginal((v) => !v)}
                    className="min-h-[44px] text-[13px] text-[#0F766E] hover:text-[#115E59] font-semibold underline"
                  >
                    {showOriginal
                      ? 'Hide original text'
                      : `Show original (${selected.detectedLanguage})`}
                  </button>
                  {showOriginal && (
                    <p className="text-[15px] text-[#2B2620] mt-1 pt-2 border-t border-[#E7DFCF]">
                      {selected.originalText} ({selected.translationSource})
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Big Score Number + Stacked Bar + Collapsed "Why this score?" */}
            <div className="bg-[#FFFDF8] border border-[#E7DFCF] rounded-xl p-4 space-y-3">
              <div className="flex items-baseline justify-between">
                <span className="text-[15px] font-semibold text-[#2B2620]">Priority Score</span>
                <span className="text-[28px] font-semibold text-[#2B2620] tabular-nums leading-none">
                  {selected.priorityScore.toFixed(1)}
                  <span className="text-[13px] text-[#7A7164] font-normal">/100</span>
                </span>
              </div>

              <div
                className="h-3 w-full rounded-xl bg-[#F3EDE0] overflow-hidden flex border border-[#E7DFCF]"
                aria-label="Priority score stacked breakdown"
              >
                {selected.breakdown.map((b) => (
                  <div
                    key={b.term}
                    style={{ width: `${Math.max(1, b.points)}%` }}
                    className={TERM_SHADES[b.term] || 'bg-[#7A7164]'}
                    title={`${b.term}: +${b.points}`}
                  />
                ))}
              </div>

              <button
                type="button"
                onClick={() => setShowWhyScore((v) => !v)}
                className="w-full min-h-[44px] flex items-center justify-between text-[15px] font-semibold text-[#0F766E]"
              >
                <span>Why this score? (7 terms)</span>
                {showWhyScore ? (
                  <ChevronUp className="w-4 h-4" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
              </button>

              {showWhyScore && (
                <div className="space-y-2 pt-2 border-t border-[#E7DFCF]">
                  {selected.breakdown.map((b) => (
                    <div
                      key={b.term}
                      className="flex items-center justify-between text-[13px] bg-[#FAF6EE] rounded-xl px-3 py-2 border border-[#E7DFCF]"
                    >
                      <div>
                        <span className="uppercase font-semibold text-[#2B2620]">{b.term}</span>{' '}
                        <span className="text-[#2B2620]">({b.reason})</span>
                      </div>
                      <span className="font-semibold text-[#0F766E] tabular-nums">+{b.points}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Duplicate Banner -> Opens Merge List */}
            {selected.possibleDuplicates?.length > 0 && (
              <div className="bg-[#D7EFEA] border border-[#0F766E] rounded-xl p-3 space-y-3">
                <button
                  type="button"
                  onClick={() => setShowMergeList((v) => !v)}
                  className="w-full min-h-[44px] flex items-center justify-between text-[15px] font-semibold text-[#0F766E]"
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
                  <div className="space-y-2 pt-2 border-t border-[#E7DFCF]">
                    {selected.possibleDuplicates.map((dup) => (
                      <div
                        key={dup.id}
                        className="flex items-center justify-between gap-2 bg-[#FFFDF8] rounded-xl p-3 border border-[#E7DFCF] text-[13px]"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-[#2B2620] tabular-nums flex flex-wrap items-center gap-1.5">
                            <span>
                              {dup.trackingCode || dup.id} • {dup.distanceM}m
                            </span>
                            {typeof dup.imageSimilarity === 'number' && dup.imageSimilarity >= 0.78 && (
                              <span className="px-2 py-0.5 rounded-xl bg-[#D7EFEA] text-[#0F766E] text-[13px] font-semibold">
                                Visual {Math.round(dup.imageSimilarity * 100)}%
                              </span>
                            )}
                            {dup.matchType === 'rekognition-labels' && (
                              <span className="px-2 py-0.5 rounded-xl bg-[#D7EFEA] text-[#0F766E] text-[13px] font-semibold">
                                Label match
                              </span>
                            )}
                          </div>
                          <div className="text-[#7A7164] truncate">{dup.summary}</div>
                        </div>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onMerge(dup.id, selected.id)}
                          className="min-h-[44px] px-3 rounded-xl bg-[#FFFDF8] hover:bg-[#F3EDE0] border border-[#E7DFCF] text-[#0F766E] font-semibold shrink-0"
                        >
                          Merge
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Details Accordion */}
            <div className="bg-[#FFFDF8] border border-[#E7DFCF] rounded-xl">
              <button
                type="button"
                onClick={() => setShowDetails((v) => !v)}
                className="w-full min-h-[44px] px-3 flex items-center justify-between text-[15px] font-semibold text-[#2B2620]"
              >
                <span>Details (phone, coords, photo, map)</span>
                {showDetails ? (
                  <ChevronUp className="w-4 h-4" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
              </button>
              {showDetails && (
                <div className="p-3 pt-2 border-t border-[#E7DFCF] space-y-3 text-[13px]">
                  <div className="text-[#7A7164]">
                    Phone:{' '}
                    <span className="text-[#2B2620] font-semibold tabular-nums">
                      {selected.phone || 'Not provided'}
                    </span>
                  </div>
                  <div className="text-[#7A7164] tabular-nums">
                    Location: {selected.locationLabel} ({selected.lat.toFixed(4)},{' '}
                    {selected.lon.toFixed(4)})
                  </div>
                  {selected.photoUrl && (
                    <img
                      src={selected.photoUrl}
                      alt="Incident evidence"
                      className="max-h-40 rounded-xl border border-[#E7DFCF] object-cover"
                    />
                  )}
                  {selected.imageLabels && selected.imageLabels.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[#7A7164]">
                        Rekognition Labels ({selected.imageAnalysisSource})
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {selected.imageLabels.map((lbl) => (
                          <span
                            key={lbl}
                            className="px-2 py-0.5 rounded-xl bg-[#D7EFEA] text-[#0F766E] text-[13px] font-semibold"
                          >
                            {lbl}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                  {selected.categoryCheck?.matched === false && (
                    <div className="rounded-xl bg-[#FCE9D4] border border-[#F0C896] p-2.5 text-[#7C3A06] font-semibold">
                      {selected.categoryCheck.note}
                    </div>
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

            {/* Desktop Action Bar: Verify (primary teal), Reject (muted text with red), Request info (secondary cream) */}
            <div className="hidden md:flex items-center gap-2 pt-2 border-t border-[#E7DFCF]">
              <button
                type="button"
                disabled={busy}
                onClick={() => onVerify(selected.id)}
                className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-[#FFFDF8] font-semibold text-[15px]"
              >
                Verify (V)
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setShowRejectModal(true)}
                className="min-h-[44px] px-4 rounded-xl bg-[#FFFDF8] hover:bg-[#F3EDE0] border border-[#E7DFCF] text-[#B42318] font-semibold text-[15px]"
              >
                Reject (R)
              </button>
              <button
                type="button"
                aria-label="More report actions"
                disabled={busy}
                onClick={() => setShowInfoModal(true)}
                className="min-h-[44px] min-w-[44px] px-3 rounded-xl bg-[#FFFDF8] hover:bg-[#F3EDE0] border border-[#E7DFCF] text-[#2B2620] inline-flex items-center justify-center gap-1 text-[13px] font-semibold"
              >
                <MoreHorizontal className="w-4 h-4" />
                <span>Request info</span>
              </button>
            </div>
          </>
        )}
      </div>

      {/* PANE 3 (>=1200px Desktop Third Pane) */}
      <div className="hidden min-[1200px]:block min-[1200px]:col-span-3 wr-card p-4 space-y-4">
        <h3 className="text-[18px] font-semibold text-[#2B2620]">Location &amp; Context</h3>
        {selected ? (
          <>
            <LiveMap
              items={[selected]}
              shelters={shelters}
              heightClass="h-[240px]"
              selectedPin={{ lat: selected.lat, lon: selected.lon }}
            />
            <div className="space-y-2 text-[13px]">
              <div className="rounded-xl bg-[#FAF6EE] border border-[#E7DFCF] p-3">
                <div className="text-[#2B2620]">Category</div>
                <div className="font-semibold text-[#2B2620]">{selected.category}</div>
              </div>
              <div className="rounded-xl bg-[#FAF6EE] border border-[#E7DFCF] p-3">
                <div className="text-[#2B2620]">Reporter Phone</div>
                <div className="font-semibold text-[#2B2620] tabular-nums">
                  {selected.phone || 'Not provided'}
                </div>
              </div>
            </div>
          </>
        ) : (
          <p className="text-[15px] text-[#7A7164]">No report selected.</p>
        )}
      </div>

      {/* Phone Sticky Bottom Bar */}
      {selected && mobileDetailOpen && (
        <div className="md:hidden fixed bottom-16 inset-x-0 z-20 bg-[#FAF6EE] border-t border-[#E7DFCF] p-3 flex items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => onVerify(selected.id)}
            className="flex-1 min-h-[48px] rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-[#FFFDF8] font-semibold text-[15px]"
          >
            Verify
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => setShowRejectModal(true)}
            className="min-h-[48px] px-4 rounded-xl bg-[#FFFDF8] border border-[#E7DFCF] text-[#B42318] font-semibold text-[15px]"
          >
            Reject
          </button>
          <button
            type="button"
            aria-label="Request info"
            onClick={() => setShowInfoModal(true)}
            className="min-h-[48px] min-w-[48px] rounded-xl bg-[#FFFDF8] border border-[#E7DFCF] text-[#2B2620] flex items-center justify-center"
          >
            <MoreHorizontal className="w-5 h-5" />
          </button>
        </div>
      )}

      {/* Reject Reason Modal */}
      {showRejectModal && selected && (
        <div className="fixed inset-0 z-50 bg-[#2B2620]/40 flex items-end sm:items-center justify-center p-4">
          <div className="w-full max-w-md wr-card p-4 space-y-4">
            <h3 className="text-[18px] font-semibold text-[#2B2620]">
              Reject {selected.trackingCode}
            </h3>
            <input
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Reason required (e.g. False alarm / Duplicate)"
              className="w-full min-h-[44px] rounded-xl bg-[#FFFDF8] border border-[#E7DFCF] px-3 text-[15px] text-[#2B2620]"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowRejectModal(false)}
                className="flex-1 min-h-[44px] rounded-xl bg-[#FFFDF8] border border-[#E7DFCF] text-[15px] font-semibold text-[#2B2620]"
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
                className="flex-1 min-h-[44px] rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-[#FFFDF8] text-[15px] font-semibold"
              >
                Confirm Reject
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Request Info Modal */}
      {showInfoModal && selected && (
        <div className="fixed inset-0 z-50 bg-[#2B2620]/40 flex items-end sm:items-center justify-center p-4">
          <div className="w-full max-w-md wr-card p-4 space-y-4">
            <h3 className="text-[18px] font-semibold text-[#2B2620]">
              Request Info ({selected.trackingCode})
            </h3>
            <input
              value={infoNote}
              onChange={(e) => setInfoNote(e.target.value)}
              placeholder="What info is needed?"
              className="w-full min-h-[44px] rounded-xl bg-[#FFFDF8] border border-[#E7DFCF] px-3 text-[15px] text-[#2B2620]"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowInfoModal(false)}
                className="flex-1 min-h-[44px] rounded-xl bg-[#FFFDF8] border border-[#E7DFCF] text-[15px] font-semibold text-[#2B2620]"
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
                className="flex-1 min-h-[44px] rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-[#FFFDF8] text-[15px] font-semibold"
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
