import { useEffect, useState } from "react";
import { RoleGuideBanner } from "../components/RoleGuideBanner";
import type { AppState, Language, ScreenId, UrgencyTier } from "../types";

interface Props {
  state: AppState;
  busy: boolean;
  onNavigate: (screen: ScreenId) => void;
  onUpdateDemand: (payload: {
    shelter_id: string;
    new_demand_total: number;
    urgency: UrgencyTier;
    cold_exposure: boolean;
  }) => Promise<void>;
  onVerifyDelivery: (assignmentId: string, code: string, receivedQty: number) => Promise<{ disputedQty: number }>;
}

const COPY = {
  en: {
    title: "Site Manager",
    needHeader: "Tonight's need (warmth units)",
    rainToggle: "Rain or wet bedding",
    updateBtn: "Update",
    incomingHeader: "Incoming",
    confirmHeader: "Confirm receipt",
    codeLabel: "6-digit code",
    qtyLabel: "Qty received",
    confirmBtn: "Confirm receipt",
    noIncoming: "No incoming deliveries for this site.",
    updatedLabel: "Updated",
    minAgo: "min ago",
  },
  hi: {
    title: "शेल्टर प्रबंधक",
    needHeader: "आज रात की ज़रूरत (यूनिट्स)",
    rainToggle: "बारिश या गीले बिस्तर",
    updateBtn: "अपडेट करें",
    incomingHeader: "आने वाली डिलीवरी",
    confirmHeader: "प्राप्ति की पुष्टि करें",
    codeLabel: "6-अंकीय कोड",
    qtyLabel: "प्राप्त संख्या",
    confirmBtn: "पुष्टि करें",
    noIncoming: "इस साइट के लिए कोई डिलीवरी नहीं है।",
    updatedLabel: "अपडेट",
    minAgo: "मिनट पहले",
  },
};

export function ShelterScreen({ state, busy, onNavigate, onUpdateDemand, onVerifyDelivery }: Props) {
  const [shelterId, setShelterId] = useState(state.shelters[0]?.shelter_id || "SH-SARAI");
  const [lang, setLang] = useState<Language>("en");
  const shelter = state.shelters.find((s) => s.shelter_id === shelterId) || state.shelters[0];

  const [needQty, setNeedQty] = useState<number>(shelter?.demand_total ?? 40);
  const [urgency, setUrgency] = useState<UrgencyTier>(shelter?.urgency ?? "CRITICAL");
  const [wetBedding, setWetBedding] = useState<boolean>(Boolean(shelter?.cold_exposure));
  const [codeInputs, setCodeInputs] = useState<Record<string, string>>({});
  const [qtyInputs, setQtyInputs] = useState<Record<string, number>>({});
  const [feedback, setFeedback] = useState<{ tone: "green" | "amber"; text: string } | null>(null);

  const t = COPY[lang];

  useEffect(() => {
    if (!shelter) return;
    setNeedQty(shelter.demand_total);
    setUrgency(shelter.urgency);
    setWetBedding(Boolean(shelter.cold_exposure));
  }, [shelterId, shelter?.demand_total, shelter?.urgency, shelter?.cold_exposure]);

  const incoming = state.assignments.filter(
    (a) => a.shelter_id === shelterId && ["RESERVED", "IN_TRANSIT", "PARTIAL_DISPUTED"].includes(a.status)
  );

  const handleUpdate = async () => {
    setFeedback(null);
    await onUpdateDemand({
      shelter_id: shelterId,
      new_demand_total: needQty,
      urgency,
      cold_exposure: wetBedding,
    });
    setFeedback({ tone: "green", text: `Updated ${shelter?.name}: ${needQty} units (${urgency}).` });
  };

  const handleConfirm = async (assignmentId: string, dispatchedQty: number) => {
    setFeedback(null);
    const code = codeInputs[assignmentId] ?? shelter?.handoff_code ?? "";
    const rec = qtyInputs[assignmentId] ?? dispatchedQty;
    const res = await onVerifyDelivery(assignmentId, code, rec);
    if (res.disputedQty > 0) {
      setFeedback({ tone: "amber", text: `${res.disputedQty} units marked disputed.` });
    } else {
      setFeedback({ tone: "green", text: `${rec} units confirmed received.` });
    }
  };

  return (
    <div className="ledger-page">
      <RoleGuideBanner
        stepLabel="STEP 3 OF 4"
        role="Shelter Manager View"
        who="Night Shelter Lead / Caretaker (Hindi or English)"
        why="Keep blanket demand fresh (especially after rain) and confirm exact delivered counts with a 6-digit code so missing items get flagged immediately."
        nextAction="Update tonight's blanket count below, or enter your 6-digit code & actual quantity received to confirm an incoming drop."
        nextScreen={{ id: "proof", label: "Next: Step 4 · Judge Proof Lab" }}
        onNavigate={onNavigate}
      />

      <section className="field-phone-wrap" aria-label="Shelter Manager Page">
        <div className="field-phone">
        <div className="field-top">
          <div>
            <h2>{t.title}</h2>
            <span className="mono muted">
              {t.updatedLabel} {shelter?.last_confirmed_minutes_ago ?? 0} {t.minAgo}
            </span>
          </div>
          <div className="row-gap">
            <select
              aria-label="Select Shelter"
              value={shelterId}
              onChange={(e) => {
                setShelterId(e.target.value);
                setFeedback(null);
              }}
            >
              {state.shelters.map((s) => (
                <option key={s.shelter_id} value={s.shelter_id}>
                  {s.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn btn-sm"
              aria-label="Toggle Shelter Language"
              onClick={() => setLang((l) => (l === "en" ? "hi" : "en"))}
            >
              {lang === "en" ? "हिं" : "EN"}
            </button>
          </div>
        </div>

        {shelter && (
          <div className="mono muted" style={{ fontSize: "0.78rem" }}>
            Site code (for volunteer handoff): <b>{shelter.handoff_code || "847291"}</b>
          </div>
        )}

        {feedback && (
          <div
            className="field-block"
            style={{ borderColor: feedback.tone === "amber" ? "var(--status-amber)" : "var(--status-green)" }}
            role="status"
          >
            <span className={feedback.tone === "amber" ? "text-amber" : "text-green"}>{feedback.text}</span>
          </div>
        )}

        {/* Block 1: Tonight's Need */}
        <div className="field-block">
          <h3>{t.needHeader}</h3>
          <div className="row-gap">
            <button type="button" className="btn" onClick={() => setNeedQty((q) => Math.max(0, q - 5))}>
              -5
            </button>
            <input
              aria-label="Tonight Need Quantity"
              className="mono"
              style={{ flex: 1, textAlign: "center", fontSize: "1.2rem", fontWeight: 700 }}
              type="number"
              min={0}
              value={needQty}
              onChange={(e) => setNeedQty(Math.max(0, Number(e.target.value)))}
            />
            <button type="button" className="btn" onClick={() => setNeedQty((q) => q + 5)}>
              +5
            </button>
          </div>

          <div className="row-gap" role="group" aria-label="Urgency Selector">
            {(
              [
                { val: "MEDIUM", label: "Normal" },
                { val: "HIGH", label: "Urgent" },
                { val: "CRITICAL", label: "Critical" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.val}
                type="button"
                className={`btn btn-sm ${urgency === opt.val ? "btn-ember" : ""}`}
                onClick={() => setUrgency(opt.val)}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <label style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span>{t.rainToggle}</span>
            <input
              aria-label="Rain or wet bedding"
              type="checkbox"
              checked={wetBedding}
              onChange={(e) => setWetBedding(e.target.checked)}
            />
          </label>

          <button type="button" className="btn btn-ember btn-thumb" disabled={busy} onClick={handleUpdate}>
            {t.updateBtn}
          </button>
        </div>

        {/* Block 2 & 3: Incoming + Confirm Receipt */}
        <div className="field-block" aria-label="Incoming Deliveries">
          <h3>{t.incomingHeader} ({incoming.length})</h3>
          {incoming.length === 0 ? (
            <div className="muted">{t.noIncoming}</div>
          ) : (
            incoming.map((a) => {
              const codeVal = codeInputs[a.assignment_id] ?? shelter?.handoff_code ?? "";
              const qtyVal = qtyInputs[a.assignment_id] ?? a.qty;
              return (
                <div
                  key={a.assignment_id}
                  style={{ borderTop: "1px solid var(--border-color)", paddingTop: "8px", display: "flex", flexDirection: "column", gap: "8px" }}
                >
                  <div className="field-top mono">
                    <b>{a.volunteer_id} · {a.qty} units</b>
                    <span className="chip chip-amber">{a.status}</span>
                  </div>
                  <div className="mono muted">Ref {a.assignment_id} · ETA ~22 min</div>

                  {a.status === "IN_TRANSIT" && (
                    <>
                      <div className="row-gap">
                        <label style={{ flex: 1 }}>
                          <span className="muted">{t.codeLabel}</span>
                          <input
                            aria-label={`Code for ${a.assignment_id}`}
                            className="mono"
                            maxLength={6}
                            value={codeVal}
                            onChange={(e) => setCodeInputs((p) => ({ ...p, [a.assignment_id]: e.target.value }))}
                          />
                        </label>
                        <label style={{ width: "110px" }}>
                          <span className="muted">{t.qtyLabel}</span>
                          <input
                            aria-label={`Qty received for ${a.assignment_id}`}
                            className="mono"
                            type="number"
                            min={0}
                            max={a.qty}
                            value={qtyVal}
                            onChange={(e) =>
                              setQtyInputs((p) => ({
                                ...p,
                                [a.assignment_id]: Math.min(a.qty, Math.max(0, Number(e.target.value))),
                              }))
                            }
                          />
                        </label>
                      </div>
                      <button
                        type="button"
                        className="btn btn-ember btn-thumb"
                        disabled={busy}
                        onClick={() => handleConfirm(a.assignment_id, a.qty)}
                      >
                        {t.confirmBtn}
                      </button>
                    </>
                  )}

                  {a.status === "PARTIAL_DISPUTED" && (
                    <div className="mono text-amber">{a.disputed_qty} units marked disputed.</div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
      </section>
    </div>
  );
}
