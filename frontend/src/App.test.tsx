import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "./App";

const baseState = {
  simulated_data_notice: "Shelter metadata: DUSIB (real) · Demand and volunteers: simulated",
  hubs: [
    {
      hub_id: "HUB-SOUTH",
      name: "AIIMS Drop Hub",
      address: "Aurobindo Marg Gate 2",
      zone: "South Delhi",
      lat: 28.5672,
      lon: 77.21,
      total_received: 40,
      available: 40,
      reserved: 0,
      in_transit: 0,
      delivered: 0,
      disputed: 0,
    },
  ],
  shelters: [
    {
      shelter_id: "SH-OKHLA",
      name: "Okhla Phase-II Migrant Tent",
      zone: "South-East",
      lat: 28.5355,
      lon: 77.2732,
      urgency: "CRITICAL" as const,
      demand_total: 30,
      demand_reserved: 0,
      demand_delivered: 0,
      demand_unmet: 30,
      cold_exposure: true,
      last_confirmed_minutes_ago: 60,
      handoff_code: "520836",
      priority_score: 97,
      is_stale: true,
      score_breakdown: {
        urgency_points: 45,
        unmet_share_points: 25,
        wait_time_points: 12,
        cold_exposure_points: 15,
      },
      nearest_hubs: [{ hub_id: "HUB-SOUTH", hub_name: "AIIMS Drop Hub", available: 40, distance_km: 7.1 }],
    },
  ],
  open_pickups: [
    {
      pickup_id: "PKP-1",
      hub_id: "HUB-SOUTH",
      hub_name: "AIIMS Drop Hub",
      hub_address: "Aurobindo Marg Gate 2",
      shelter_id: "SH-OKHLA",
      shelter_name: "Okhla Phase-II Migrant Tent",
      urgency: "CRITICAL" as const,
      qty: 20,
      status: "OPEN",
    },
  ],
  volunteers: [{ volunteer_id: "Aarav", vehicle: "Bike" }],
  assignments: [
    {
      assignment_id: "ASN-TRN",
      volunteer_id: "Aarav",
      hub_id: "HUB-SOUTH",
      hub_name: "AIIMS Drop Hub",
      shelter_id: "SH-OKHLA",
      shelter_name: "Okhla Phase-II Migrant Tent",
      handoff_code: "520836",
      reroute_ack: false,
      reroute_note: "Rerouted 15 blankets to Bawana",
      qty: 30,
      delivered_qty: 0,
      disputed_qty: 0,
      status: "IN_TRANSIT",
      lease_expires_at: "2026-12-17T20:00:00Z",
      created_at: "2026-12-17T17:00:00Z",
    },
  ],
  reroute_suggestions: [],
  invariant: {
    ok: true,
    conservation_ok: true,
    cross_check_ok: true,
    equation: "40 + 0 + 0 + 0 + 0 == 40",
    totals: {
      total_received: 40,
      available: 40,
      reserved: 0,
      in_transit: 0,
      delivered: 0,
      disputed: 0,
      accounted: 40,
    },
  },
  audit: [
    {
      event_id: "EVT-1",
      event_type: "CLAIM_CREATED",
      result: "COMMITTED" as const,
      actor: "Aarav",
      qty: 20,
      created_at: "2026-12-17T12:00:00Z",
    },
    {
      event_id: "EVT-2",
      event_type: "CLAIM_REJECTED",
      result: "REJECTED" as const,
      actor: "Priya",
      qty: 20,
      created_at: "2026-12-17T12:00:01Z",
    },
  ],
};

const mockBenchmark = {
  dataset_note: "Simulated",
  warmgrid_mcf: {
    algorithm: "MCF",
    metrics: {
      total_demand: 30,
      total_fulfilled: 30,
      total_fulfillment_pct: 100,
      critical_demand: 30,
      critical_fulfilled: 30,
      critical_fulfillment_pct: 100,
      high_demand: 0,
      high_fulfilled: 0,
      medium_demand: 0,
      medium_fulfilled: 0,
      avg_distance_km: 7.1,
    },
    allocations: [
      {
        hub_id: "HUB-SOUTH",
        hub_name: "AIIMS Drop Hub",
        shelter_id: "SH-OKHLA",
        shelter_name: "Okhla Phase-II Migrant Tent",
        urgency: "CRITICAL" as const,
        qty: 30,
        distance_km: 7.1,
      },
    ],
  },
  nearest_first: {
    algorithm: "Nearest-First",
    metrics: {
      total_demand: 30,
      total_fulfilled: 30,
      total_fulfillment_pct: 100,
      critical_demand: 30,
      critical_fulfilled: 15,
      critical_fulfillment_pct: 50,
      high_demand: 0,
      high_fulfilled: 0,
      medium_demand: 0,
      medium_fulfilled: 0,
      avg_distance_km: 3.2,
    },
  },
  critical_gain_pct_points: 50,
};

afterEach(() => {
  vi.restoreAllMocks();
  window.location.hash = "";
});

describe("WarmGrid 5-Screen Control Room", () => {
  it("navigates Landing -> Ops Proof Panel, runs Race & Partial Delivery scenarios", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/state")) return new Response(JSON.stringify(baseState), { status: 200 });
        if (url.endsWith("/benchmark")) return new Response(JSON.stringify(mockBenchmark), { status: 200 });
        if (url.endsWith("/claims/race")) {
          return new Response(
            JSON.stringify({
              hub_id: "HUB-SOUTH",
              shelter_id: "SH-OKHLA",
              contested_qty: 25,
              outcomes: [],
              winner: { volunteer: "Aarav", outcome: "SUCCESS", status_code: 201, data: { assignment: { assignment_id: "ASN-W" } } },
              loser: { volunteer: "Priya", outcome: "REJECTED_CONFLICT", status_code: 409 },
              invariant: baseState.invariant,
            }),
            { status: 200 }
          );
        }
        if (url.endsWith("/ops/scenario/partial-delivery")) {
          return new Response(
            JSON.stringify({
              scenario: "partial-delivery",
              assignment: { assignment_id: "ASN-P", delivered_qty: 27, disputed_qty: 3 },
              invariant: baseState.invariant,
            }),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      })
    );

    render(<App />);
    await waitFor(() => expect(screen.getByText(/every blanket is accounted for/i)).toBeInTheDocument());

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /Try the live demo/i }));

    expect(screen.getByText(/INVARIANT VERIFIED/i)).toBeInTheDocument();
    expect(screen.getByText("REJECTED")).toBeInTheDocument();
    expect(screen.getByText("+50 pts")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Race \(2 Claims Simultaneously\)/i }));
    await waitFor(() => expect(screen.getByText(/Aarav: COMMITTED/i)).toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: /Partial Delivery/i }));
    await waitFor(() => expect(screen.getByText(/3 marked DISPUTED/i)).toBeInTheDocument());
  });

  it("supports Coordinator, Volunteer, and Shelter screens", async () => {
    const calls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        calls.push(`${init?.method || "GET"} ${url}`);
        if (url.endsWith("/state")) return new Response(JSON.stringify(baseState), { status: 200 });
        if (url.endsWith("/benchmark")) return new Response(JSON.stringify(mockBenchmark), { status: 200 });
        if (url.endsWith("/allocate")) return new Response(JSON.stringify({ allocations: mockBenchmark.warmgrid_mcf.allocations }), { status: 200 });
        if (url.endsWith("/verify")) return new Response(JSON.stringify({ assignment: { disputed_qty: 3 } }), { status: 200 });
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      })
    );

    render(<App />);
    await waitFor(() => expect(screen.getByRole("button", { name: /^Coordinator$/i })).toBeInTheDocument());

    const user = userEvent.setup();
    // Coordinator screen
    await user.click(screen.getByRole("button", { name: /^Coordinator$/i }));
    expect(screen.getByText(/Confirm needed/i)).toBeInTheDocument();
    expect(screen.getByText(/Why This Priority\?/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Generate plan/i }));
    await waitFor(() => expect(screen.getByRole("button", { name: /Approve plan/i })).toBeInTheDocument());

    // Volunteer screen (State F reroute + acknowledge)
    await user.click(screen.getByRole("button", { name: /Volunteer \(Mobile\)/i }));
    expect(screen.getByText(/Route Updated Mid-Trip/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Acknowledge New Route/i }));
    expect(calls.some((c) => c.includes("/assignments/ASN-TRN/acknowledge"))).toBe(true);

    // Shelter screen (Need update + 6-digit partial verify)
    await user.click(screen.getByRole("button", { name: /Shelter \(Mobile\)/i }));
    await user.click(screen.getByRole("button", { name: /Update Tonight's Need/i }));
    expect(calls.some((c) => c.includes("POST") && c.endsWith("/demands"))).toBe(true);

    const qtyInput = screen.getByLabelText("Qty received for ASN-TRN");
    await user.clear(qtyInput);
    await user.type(qtyInput, "27");
    await user.click(screen.getByRole("button", { name: /Confirm Receipt/i }));
    await waitFor(() => expect(screen.getByText(/3 marked as disputed/i)).toBeInTheDocument());
  });

  it("displays error alert when API fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ error: "Service unavailable" }), { status: 503 }))
    );

    render(<App />);
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Service unavailable"));
  });
});
