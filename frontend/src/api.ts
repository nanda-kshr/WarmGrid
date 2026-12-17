import type {
  AllocationStep,
  AppState,
  BenchmarkResponse,
  FieldTriageProposal,
  KitComparison,
  RaceResponse,
  UrgencyTier,
} from "./types";

const API_BASE = (import.meta.env.VITE_API_URL || "http://localhost:3000").replace(/\/$/, "");

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...(options?.headers || {}),
    },
    ...options,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const warmgridApi = {
  getState: () => request<AppState>("/state"),
  resetSeed: () => request<{ state: AppState }>("/seed", { method: "POST", body: JSON.stringify({ reset: true }) }),
  claim: (payload: {
    hub_id: string;
    shelter_id: string;
    qty: number;
    volunteer_id: string;
    pickup_id?: string;
    lease_seconds?: number;
  }) =>
    request<{ assignment: AppState["assignments"][number] }>("/claims", {
      method: "POST",
      headers: { "X-Idempotency-Key": `ui-${Date.now()}-${Math.random().toString(36).slice(2, 7)}` },
      body: JSON.stringify(payload),
    }),
  simulateRace: (payload: { hub_id: string; shelter_id: string; qty: number }) =>
    request<RaceResponse>("/claims/race", {
      method: "POST",
      body: JSON.stringify({
        ...payload,
        volunteer_a: "Meera",
        volunteer_b: "Aarav",
      }),
    }),
  pickup: (assignmentId: string, actor = "volunteer") =>
    request(`/assignments/${assignmentId}/pickup`, {
      method: "POST",
      body: JSON.stringify({ actor }),
    }),
  expireLease: (assignmentId: string) =>
    request(`/assignments/${assignmentId}/expire`, {
      method: "POST",
      body: JSON.stringify({ force: true, actor: "EventBridge-Scheduler-Sim" }),
    }),
  updateDemand: (payload: {
    shelter_id: string;
    new_demand_total: number;
    urgency: UrgencyTier;
    cold_exposure: boolean;
  }) =>
    request("/demands", {
      method: "POST",
      body: JSON.stringify({ ...payload, actor: "Site-Manager" }),
    }),
  rerouteSplit: (assignmentId: string, keepQty: number, targetShelterId: string) =>
    request(`/assignments/${assignmentId}/reroute`, {
      method: "POST",
      body: JSON.stringify({
        keep_qty: keepQty,
        target_shelter_id: targetShelterId,
        actor: "Coordinator",
      }),
    }),
  acknowledgeReroute: (assignmentId: string, actor: string) =>
    request(`/assignments/${assignmentId}/acknowledge`, {
      method: "POST",
      body: JSON.stringify({ actor }),
    }),
  verifyDelivery: (assignmentId: string, code: string, receivedQty: number) =>
    request(`/assignments/${assignmentId}/verify`, {
      method: "POST",
      body: JSON.stringify({ code, received_qty: receivedQty, actor: "Site-Manager" }),
    }),
  reconcile: (assignmentId: string, resolution: "RETURN_TO_HUB" | "CONFIRM_DELIVERED", recoveredQty: number) =>
    request(`/assignments/${assignmentId}/reconcile`, {
      method: "POST",
      body: JSON.stringify({ resolution, recovered_qty: recoveredQty, actor: "Coordinator" }),
    }),
  generatePlan: () => request<{ allocations: AllocationStep[] }>("/allocate", { method: "POST", body: "{}" }),
  approvePlan: (allocations: AllocationStep[]) =>
    request<{ pickups_created: number }>("/allocate/approve", {
      method: "POST",
      body: JSON.stringify({ allocations, actor: "Coordinator" }),
    }),
  overrideAllocation: (payload: {
    hub_id: string;
    shelter_id: string;
    qty: number;
    reason: string;
    volunteer_id: string;
  }) =>
    request("/override", {
      method: "POST",
      body: JSON.stringify({ ...payload, actor: "Coordinator" }),
    }),
  simulateWeather: (trigger: "HEAVY_RAIN" | "COLD_WAVE" | "FOG_ALERT") =>
    request<{ weather: AppState["weather"]; state: AppState }>("/weather/simulate", {
      method: "POST",
      body: JSON.stringify({ trigger, actor: "Zones-Simulator" }),
    }),
  syncLiveWeather: () =>
    request<{ weather: AppState["weather"]; state: AppState }>("/weather/live", {
      method: "POST",
      body: "{}",
    }),
  parseFieldNote: (message: string) =>
    request<FieldTriageProposal>("/triage/parse", {
      method: "POST",
      body: JSON.stringify({ message }),
    }),
  buildKit: (payload: { target_warmth: number; min_temp_c: number; exposure: string }) =>
    request<KitComparison>("/kits/build", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  runOpsScenario: (name: "noshow" | "demand-change" | "partial-delivery" | "rain-trigger") =>
    request<Record<string, unknown>>(`/ops/scenario/${name}`, { method: "POST", body: "{}" }),
  getBenchmark: () => request<BenchmarkResponse>("/benchmark"),
};
