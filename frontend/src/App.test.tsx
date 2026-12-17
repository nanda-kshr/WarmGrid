import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "./App";

const mockState = {
  simulated_data_notice: "Simulated telemetry",
  hubs: [
    {
      hub_id: "HUB-SOUTH",
      name: "AIIMS Drop Hub",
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
    },
  ],
  assignments: [],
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
      event_type: "SEED_RESET",
      actor: "system",
      qty: 40,
      created_at: "2026-12-17T12:00:00Z",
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
});

describe("WarmGrid Control Room", () => {
  it("renders invariant, map, benchmark, and executes race simulation", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/state")) {
        return new Response(JSON.stringify(mockState), { status: 200 });
      }
      if (url.endsWith("/benchmark")) {
        return new Response(JSON.stringify(mockBenchmark), { status: 200 });
      }
      if (url.endsWith("/claims/race") && init?.method === "POST") {
        return new Response(
          JSON.stringify({
            hub_id: "HUB-SOUTH",
            shelter_id: "SH-OKHLA",
            contested_qty: 25,
            outcomes: [
              {
                volunteer: "Volunteer-Alpha",
                outcome: "SUCCESS",
                status_code: 201,
                data: { assignment: { assignment_id: "ASN-123" } },
              },
              {
                volunteer: "Volunteer-Beta",
                outcome: "REJECTED_CONFLICT",
                status_code: 409,
                error: "Transaction conflict during claim_stock",
              },
            ],
            winner: null,
            loser: null,
            invariant: mockState.invariant,
          }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({ error: "Not found" }), { status: 404 });
    });

    vi.stubGlobal("fetch", fetchMock);

    render(<App />);

    expect(screen.getByRole("status")).toHaveTextContent(/Loading WarmGrid/i);
    await waitFor(() => expect(screen.getByText(/INVARIANT VERIFIED/i)).toBeInTheDocument());

    expect(screen.getByText("40 + 0 + 0 + 0 + 0 == 40")).toBeInTheDocument();
    expect(screen.getByText("+50 pts")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /Delhi-NCR Shelter Map/i })).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /Race 2 Volunteers Simultaneously/i }));

    await waitFor(() => expect(screen.getByText(/201 SUCCESS/)).toBeInTheDocument());
    expect(screen.getByText(/409 REJECTED_CONFLICT/)).toBeInTheDocument();
  });

  it("displays error alert when API fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ error: "Service unavailable" }), { status: 503 }))
    );

    render(<App />);
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Service unavailable"));
  });

  it("handles RESERVED, IN_TRANSIT reroute, and PARTIAL_DISPUTED reconciliation controls", async () => {
    const activeState = {
      ...mockState,
      assignments: [
        {
          assignment_id: "ASN-RES",
          volunteer_id: "Vol-1",
          hub_id: "HUB-SOUTH",
          shelter_id: "SH-OKHLA",
          qty: 20,
          delivered_qty: 0,
          disputed_qty: 0,
          status: "RESERVED",
          lease_expires_at: "2026-12-17T18:00:00Z",
          created_at: "2026-12-17T17:00:00Z",
        },
        {
          assignment_id: "ASN-TRN",
          volunteer_id: "Vol-2",
          hub_id: "HUB-SOUTH",
          shelter_id: "SH-OKHLA",
          qty: 30,
          delivered_qty: 0,
          disputed_qty: 0,
          status: "IN_TRANSIT",
          lease_expires_at: "2026-12-17T18:00:00Z",
          created_at: "2026-12-17T17:01:00Z",
        },
        {
          assignment_id: "ASN-DSP",
          volunteer_id: "Vol-3",
          hub_id: "HUB-SOUTH",
          shelter_id: "SH-OKHLA",
          qty: 10,
          delivered_qty: 7,
          disputed_qty: 3,
          status: "PARTIAL_DISPUTED",
          lease_expires_at: "2026-12-17T18:00:00Z",
          created_at: "2026-12-17T17:02:00Z",
        },
      ],
      reroute_suggestions: [
        {
          assignment_id: "ASN-TRN",
          from_shelter_id: "SH-OKHLA",
          to_shelter_id: "SH-BAWANA",
          to_shelter_name: "Bawana Industrial Labour Shelter",
          to_shelter_urgency: "CRITICAL" as const,
          keep_qty: 15,
          reroute_qty: 15,
        },
      ],
    };

    const calls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        calls.push(`${init?.method || "GET"} ${url}`);
        if (url.endsWith("/state")) return new Response(JSON.stringify(activeState), { status: 200 });
        if (url.endsWith("/benchmark")) return new Response(JSON.stringify(mockBenchmark), { status: 200 });
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      })
    );

    render(<App />);
    await waitFor(() => expect(screen.getByText("ASN-RES")).toBeInTheDocument());

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /Simulate No-Show/i }));
    await user.click(screen.getByRole("button", { name: /Approve Split Reroute/i }));
    await user.click(screen.getByRole("button", { name: /Reconcile 3 → Return to Hub/i }));

    expect(calls.some((c) => c.includes("/assignments/ASN-RES/expire"))).toBe(true);
    expect(calls.some((c) => c.includes("/assignments/ASN-TRN/reroute"))).toBe(true);
    expect(calls.some((c) => c.includes("/assignments/ASN-DSP/reconcile"))).toBe(true);
  });
});
