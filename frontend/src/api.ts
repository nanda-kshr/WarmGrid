import type { AppState, BenchmarkResponse, RaceResponse } from "./types";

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
    lease_seconds?: number;
  }) =>
    request("/claims", {
      method: "POST",
      headers: { "X-Idempotency-Key": `ui-${Date.now()}-${Math.random().toString(36).slice(2, 7)}` },
      body: JSON.stringify(payload),
    }),
  simulateRace: (payload: { hub_id: string; shelter_id: string; qty: number }) =>
    request<RaceResponse>("/claims/race", {
      method: "POST",
      body: JSON.stringify({
        ...payload,
        volunteer_a: "Volunteer-Alpha",
        volunteer_b: "Volunteer-Beta",
      }),
    }),
  pickup: (assignmentId: string) =>
    request(`/assignments/${assignmentId}/pickup`, {
      method: "POST",
      body: JSON.stringify({ actor: "Volunteer" }),
    }),
  expireLease: (assignmentId: string) =>
    request(`/assignments/${assignmentId}/expire`, {
      method: "POST",
      body: JSON.stringify({ force: true, actor: "EventBridge-NoShow-Trigger" }),
    }),
  dropShelterDemand: (shelterId: string, newDemandTotal: number) =>
    request(`/shelters/${shelterId}/demand`, {
      method: "POST",
      body: JSON.stringify({ new_demand_total: newDemandTotal, actor: "External-NGO-Drop" }),
    }),
  rerouteSplit: (assignmentId: string, keepQty: number, targetShelterId: string) =>
    request(`/assignments/${assignmentId}/reroute`, {
      method: "POST",
      body: JSON.stringify({
        keep_qty: keepQty,
        target_shelter_id: targetShelterId,
        actor: "WarmGrid-Coordinator",
      }),
    }),
  deliver: (assignmentId: string, receivedQty: number) =>
    request(`/assignments/${assignmentId}/deliver`, {
      method: "POST",
      body: JSON.stringify({ received_qty: receivedQty, actor: "Shelter-Lead" }),
    }),
  reconcile: (assignmentId: string, resolution: "RETURN_TO_HUB" | "CONFIRM_DELIVERED", recoveredQty: number) =>
    request(`/assignments/${assignmentId}/reconcile`, {
      method: "POST",
      body: JSON.stringify({ resolution, recovered_qty: recoveredQty, actor: "Coordinator" }),
    }),
  getBenchmark: () => request<BenchmarkResponse>("/benchmark"),
};
