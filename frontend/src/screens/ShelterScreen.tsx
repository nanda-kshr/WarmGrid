import { useEffect, useState } from "react";
import { KeyRound, CheckCircle2, AlertTriangle } from "lucide-react";
import type { AppState, UrgencyTier } from "../types";

interface Props {
  state: AppState;
  busy: boolean;
  onUpdateDemand: (payload: {
    shelter_id: string;
    new_demand_total: number;
    urgency: UrgencyTier;
    cold_exposure: boolean;
  }) => Promise<void>;
  onVerifyDelivery: (assignmentId: string, code: string, receivedQty: number) => Promise<{ disputedQty: number }>;
}

export function ShelterScreen({ state, busy, onUpdateDemand, onVerifyDelivery }: Props) {
  const [shelterId, setShelterId] = useState(() => state.shelters[0]?.shelter_id || "SH-OKHLA");
  const shelter = state.shelters.find((s) => s.shelter_id === shelterId) || state.shelters[0];

  const [needQty, setNeedQty] = useState<number>(shelter?.demand_total ?? 30);
  const [urgency, setUrgency] = useState<UrgencyTier>(shelter?.urgency ?? "CRITICAL");
  const [coldExposure, setColdExposure] = useState<boolean>(Boolean(shelter?.cold_exposure));

  const [codeInputs, setCodeInputs] = useState<Record<string, string>>({});
  const [qtyInputs, setQtyInputs] = useState<Record<string, number>>({});
  const [feedback, setFeedback] = useState<{ tone: "green" | "amber"; text: string } | null>(null);

  useEffect(() => {
    if (!shelter) return;
    setNeedQty(shelter.demand_total);
    setUrgency(shelter.urgency);
    setColdExposure(Boolean(shelter.cold_exposure));
  }, [shelterId, shelter?.demand_total, shelter?.urgency, shelter?.cold_exposure]);

  const incoming = state.assignments.filter(
    (a) => a.shelter_id === shelterId && (a.status === "RESERVED" || a.status === "IN_TRANSIT" || a.status === "PARTIAL_DISPUTED")
  );

  const handleUpdateNeed = async () => {
    setFeedback(null);
    await onUpdateDemand({
      shelter_id: shelterId,
      new_demand_total: needQty,
      urgency,
      cold_exposure: coldExposure,
    });
    setFeedback({ tone: "green", text: `Updated tonight's need for ${shelterId} to ${needQty} blankets.` });
  };

  const handleConfirm = async (assignmentId: string, dispatchedQty: number) => {
    setFeedback(null);
    const code = codeInputs[assignmentId] ?? shelter?.handoff_code ?? "";
    const rec = qtyInputs[assignmentId] ?? dispatchedQty;
    const res = await onVerifyDelivery(assignmentId, code, rec);
    if (res.disputedQty > 0) {
      setFeedback({
        tone: "amber",
        text: `${rec} blankets confirmed; ${res.disputedQty} marked as disputed until reconciled.`,
      });
    } else {
      setFeedback({ tone: "green", text: `All ${rec} blankets confirmed received.` });
    }
  };

  return (
    <section className="phone-frame-wrap" aria-label="Shelter Manager Page">
      <div className="phone-frame">
        <div className="phone-header">
          <div>
            <span className="badge badge-sim">Shelter Manager</span>
            <h2>Tonight&apos;s Check-In</h2>
          </div>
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
                {s.shelter_id}
              </option>
            ))}
          </select>
        </div>

        {shelter && (
          <div className="mobile-card">
            <div className="assign-top">
              <strong>{shelter.name}</strong>
              <span className="mono badge badge-aws">
                <KeyRound size={12} /> Code: {shelter.handoff_code || "520836"}
              </span>
            </div>
            <p className="muted">Share this 6-digit code only when blankets physically arrive.</p>
          </div>
        )}

        {feedback && (
          <div className={`mobile-card tone-${feedback.tone}`} role="status">
            {feedback.tone === "amber" ? <AlertTriangle size={18} /> : <CheckCircle2 size={18} />}
            <p>{feedback.text}</p>
          </div>
        )}

        <div className="mobile-card">
          <h3>Tonight&apos;s Blanket Need</h3>
          <div className="stepper-row">
            <button
              type="button"
              className="btn btn-secondary"
              aria-label="Decrease Need"
              onClick={() => setNeedQty((q) => Math.max(0, q - 5))}
            >
              -5
            </button>
            <input
              aria-label="Tonight Need Quantity"
              type="number"
              min={0}
              value={needQty}
              onChange={(e) => setNeedQty(Math.max(0, Number(e.target.value)))}
            />
            <button
              type="button"
              className="btn btn-secondary"
              aria-label="Increase Need"
              onClick={() => setNeedQty((q) => q + 5)}
            >
              +5
            </button>
          </div>

          <div className="form-grid">
            <label>
              Urgency
              <select
                aria-label="Shelter Urgency"
                value={urgency}
                onChange={(e) => setUrgency(e.target.value as UrgencyTier)}
              >
                <option value="CRITICAL">CRITICAL</option>
                <option value="HIGH">HIGH</option>
                <option value="MEDIUM">MEDIUM</option>
              </select>
            </label>

            <label className="checkbox-label">
              <span>Exposed / Open-air camp</span>
              <input
                aria-label="Cold Exposure Toggle"
                type="checkbox"
                checked={coldExposure}
                onChange={(e) => setColdExposure(e.target.checked)}
              />
            </label>
          </div>

          <button type="button" className="btn btn-primary btn-block" disabled={busy} onClick={handleUpdateNeed}>
            Update Tonight&apos;s Need
          </button>
        </div>

        <div className="mobile-list" aria-label="Incoming Deliveries">
          <h3>Incoming Deliveries ({incoming.length})</h3>
          {incoming.length === 0 ? (
            <p className="muted">No incoming deliveries for {shelterId} right now.</p>
          ) : (
            incoming.map((a) => {
              const codeVal = codeInputs[a.assignment_id] ?? shelter?.handoff_code ?? "";
              const qtyVal = qtyInputs[a.assignment_id] ?? a.qty;
              return (
                <div key={a.assignment_id} className="mobile-card">
                  <div className="assign-top">
                    <b>{a.volunteer_id} ({a.qty} blankets)</b>
                    <span className={`pill status-${a.status.toLowerCase()}`}>{a.status}</span>
                  </div>

                  {a.status === "IN_TRANSIT" && (
                    <div className="verify-form">
                      <div className="form-grid">
                        <label>
                          6-Digit Code
                          <input
                            aria-label={`Code for ${a.assignment_id}`}
                            type="text"
                            maxLength={6}
                            value={codeVal}
                            onChange={(e) =>
                              setCodeInputs((p) => ({ ...p, [a.assignment_id]: e.target.value }))
                            }
                          />
                        </label>
                        <label>
                          Qty Received
                          <input
                            aria-label={`Qty received for ${a.assignment_id}`}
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
                        className="btn btn-primary btn-block"
                        disabled={busy}
                        onClick={() => handleConfirm(a.assignment_id, a.qty)}
                      >
                        Confirm Receipt
                      </button>
                    </div>
                  )}

                  {a.status === "PARTIAL_DISPUTED" && (
                    <p className="text-amber">
                      {a.disputed_qty} blankets marked as disputed (awaiting coordinator reconciliation).
                    </p>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </section>
  );
}
