import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "./App";

const mockState = {
  simulated_data_notice: "Shelter metadata: DUSIB (real, snapshot 16 Dec) · Demand, volunteers, stock: simulated",
  weather: {
    min_temp_c: "6.4",
    rainfall_24h_mm: "0.0",
    alert: "Cold Day Alert",
    mode: "REPLAY" as const,
    thin_blanket_blocked: true,
    triggers: [
      {
        code: "PRE_SURGE_48H",
        timestamp: "17 Dec 06:00 IST",
        impact: "Minimum temp 6.4 °C: thin blankets blocked alone.",
      },
    ],
  },
  ml_model: {
    model_type: "Ridge Regression",
    training_samples: 25,
    cv_folds: 5,
    cv_mae_units: 1.42,
    cv_r2: 0.94,
    weights: { cold_below_10c: 1.8 },
  },
  hubs: [
    {
      hub_id: "DEPOT-KB",
      name: "Depot Karol Bagh",
      address: "Ajmal Khan Rd Gate 1",
      zone: "Central Delhi",
      lat: 28.6519,
      lon: 77.1905,
      total_received: 80,
      available: 80,
      reserved: 0,
      in_transit: 0,
      delivered: 0,
      disputed: 0,
    },
  ],
  shelters: [
    {
      shelter_id: "SH-SARAI",
      name: "Sarai Pipal Thala",
      zone: "Outer North",
      node_type: "Shelter",
      exposure: "Open air",
      lat: 28.7242,
      lon: 77.1631,
      urgency: "CRITICAL" as const,
      demand_total: 40,
      demand_reserved: 0,
      demand_delivered: 0,
      demand_unmet: 40,
      cold_exposure: true,
      last_confirmed_minutes_ago: 62,
      cooldown_hours: 0,
      zone_factor: 1.25,
      under_service_weight: 1.25,
      last_drop_summary: "Meera · 20 units · 48h ago",
      handoff_code: "847291",
      priority_score: 98,
      is_stale: true,
      score_breakdown: {
        urgency_points: 45,
        unmet_share_points: 25,
        wait_time_points: 12,
        cold_exposure_points: 15,
      },
      ml_forecast: {
        shelter_id: "SH-SARAI",
        predicted_surge_units: 16,
        predicted_total_need: 56,
        uncertainty_plus_minus: 3,
        feature_contributions: {
          cold_temp: 6.5,
          rain_wet_risk: 0,
          rail_corridor: 0,
          open_air_exposure: 5.2,
          staleness_drift: 3.1,
          drop_gap_hours: 1.2,
        },
      },
      nearest_hubs: [{ hub_id: "DEPOT-KB", hub_name: "Depot Karol Bagh", available: 80, distance_km: 8.5 }],
    },
    {
      shelter_id: "SH-AIIMS",
      name: "AIIMS Gate Subway",
      zone: "South",
      node_type: "Hospital edge",
      exposure: "Subway",
      lat: 28.5688,
      lon: 77.2075,
      urgency: "MEDIUM" as const,
      demand_total: 35,
      demand_reserved: 0,
      demand_delivered: 0,
      demand_unmet: 35,
      cold_exposure: false,
      last_confirmed_minutes_ago: 11,
      cooldown_hours: 41,
      zone_factor: 0.65,
      under_service_weight: 0.65,
      last_drop_summary: "Priya · 30 units · 7h ago",
      handoff_code: "195823",
      priority_score: 26,
      is_stale: false,
      score_breakdown: {
        urgency_points: 12,
        unmet_share_points: 25,
        wait_time_points: 2,
        cold_exposure_points: 0,
      },
      nearest_hubs: [{ hub_id: "DEPOT-KB", hub_name: "Depot Karol Bagh", available: 80, distance_km: 9.4 }],
    },
  ],
  open_pickups: [
    {
      pickup_id: "PKP-1",
      hub_id: "DEPOT-KB",
      hub_name: "Depot Karol Bagh",
      hub_address: "Ajmal Khan Rd Gate 1",
      shelter_id: "SH-SARAI",
      shelter_name: "Sarai Pipal Thala",
      urgency: "CRITICAL" as const,
      qty: 20,
      distance_km: 8.5,
      kit_summary: "20 wool 2 kg + 20 ground mats",
      status: "OPEN",
    },
  ],
  volunteers: [{ volunteer_id: "Meera", vehicle: "Van" }],
  assignments: [
    {
      assignment_id: "A-117",
      txn_id: "7f3a9c",
      volunteer_id: "Meera",
      hub_id: "DEPOT-KB",
      hub_name: "Depot Karol Bagh",
      shelter_id: "SH-SARAI",
      shelter_name: "Sarai Pipal Thala",
      kit_summary: "30 wool 2 kg + 30 tarpaulins",
      handoff_code: "847291",
      reroute_ack: false,
      reroute_note: "Divert 15 units to Bawana",
      qty: 30,
      delivered_qty: 0,
      disputed_qty: 0,
      status: "IN_TRANSIT",
      lease_expires_at: "2026-12-17T22:00:00Z",
      created_at: "2026-12-17T17:00:00Z",
    },
  ],
  reroute_suggestions: [],
  invariant: {
    ok: true,
    conservation_ok: true,
    cross_check_ok: true,
    equation: "80 + 0 + 0 + 0 + 0 == 80",
    totals: {
      total_received: 80,
      available: 80,
      reserved: 0,
      in_transit: 0,
      delivered: 0,
      disputed: 0,
      accounted: 80,
    },
  },
  audit: [
    {
      event_id: "EVT-1",
      txn_id: "7f3a9c",
      event_type: "CLAIM_CREATED",
      result: "COMMITTED" as const,
      actor: "Meera",
      assignment_id: "A-117",
      qty: 20,
      created_at: "2026-12-17T12:00:00Z",
    },
    {
      event_id: "EVT-2",
      txn_id: "8b1e20",
      event_type: "CLAIM_REJECTED",
      result: "REJECTED" as const,
      actor: "Aarav",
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
      total_demand: 75,
      total_fulfilled: 75,
      total_fulfillment_pct: 100,
      critical_demand: 40,
      critical_fulfilled: 40,
      critical_fulfillment_pct: 100,
      high_demand: 0,
      high_fulfilled: 0,
      medium_demand: 35,
      medium_fulfilled: 35,
      avg_distance_km: 8.5,
    },
    allocations: [
      {
        hub_id: "DEPOT-KB",
        hub_name: "Depot Karol Bagh",
        shelter_id: "SH-SARAI",
        shelter_name: "Sarai Pipal Thala",
        urgency: "CRITICAL" as const,
        qty: 40,
        kit_summary: "40 wool 2 kg + 40 tarpaulins",
        distance_km: 8.5,
      },
    ],
  },
  nearest_first: {
    algorithm: "Nearest-First",
    metrics: {
      total_demand: 75,
      total_fulfilled: 75,
      total_fulfillment_pct: 100,
      critical_demand: 40,
      critical_fulfilled: 0,
      critical_fulfillment_pct: 0,
      high_demand: 0,
      high_fulfilled: 0,
      medium_demand: 35,
      medium_fulfilled: 35,
      avg_distance_km: 4.1,
    },
  },
  critical_gain_pct_points: 100,
};

afterEach(() => {
  vi.restoreAllMocks();
  window.location.hash = "";
});

describe("WarmGrid Night Dispatch Ledger (All 7 Screens)", () => {
  it("renders Demo Entry and executes Proof Lab scenarios", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/state")) return new Response(JSON.stringify(mockState), { status: 200 });
        if (url.endsWith("/benchmark")) return new Response(JSON.stringify(mockBenchmark), { status: 200 });
        if (url.endsWith("/claims/race")) {
          return new Response(
            JSON.stringify({
              hub_id: "DEPOT-AIIMS",
              shelter_id: "SH-OKHLA",
              contested_qty: 25,
              outcomes: [],
              winner: { volunteer: "Meera", outcome: "SUCCESS", status_code: 201, data: { assignment: { assignment_id: "A-9B1", txn_id: "7f3a00" } } },
              loser: { volunteer: "Aarav", outcome: "REJECTED_CONFLICT", status_code: 409 },
              invariant: mockState.invariant,
            }),
            { status: 200 }
          );
        }
        if (url.endsWith("/triage/parse")) {
          return new Response(
            JSON.stringify({
              parser_mode: "Deterministic",
              raw_message: "Sarai Pipal Thala mein barish se 15 bheeg gaye, 20 aur aaye",
              intent: "SURGE_OR_WET_BEDDING",
              shelter_id: "SH-SARAI",
              shelter_name: "Sarai Pipal Thala",
              current_demand_total: 40,
              proposed_demand_total: 75,
              proposed_urgency: "CRITICAL",
              proposed_cold_exposure: true,
              wet_bedding_detected: true,
            }),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      })
    );

    render(<App />);
    await waitFor(() => expect(screen.getByText(/Every blanket accounted for\./i)).toBeInTheDocument());
    expect(screen.getByText(/80 units in depots · 1 zones cooling down/i)).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /Open Issue Simulator/i }));

    expect(screen.getByRole("heading", { name: /Issue Simulator/i })).toBeInTheDocument();
    expect(screen.getByText(/5,000 simultaneous claims on 100 blankets/i)).toBeInTheDocument();
    expect(screen.getByText(/Click any button to test how WarmGrid handles failures\./i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Two drivers claim same blankets/i }));
    await waitFor(() => expect(screen.getByText(/Got the 25 blankets cleanly/i)).toBeInTheDocument());
    expect(screen.getByText(/Stopped safely/i)).toBeInTheDocument();
  });

  it("supports Coordinator + Kit Builder Drawer + Zones & Weather", async () => {
    const calls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        calls.push(`${init?.method || "GET"} ${url}`);
        if (url.endsWith("/state")) return new Response(JSON.stringify(mockState), { status: 200 });
        if (url.endsWith("/benchmark")) return new Response(JSON.stringify(mockBenchmark), { status: 200 });
        if (url.endsWith("/allocate")) return new Response(JSON.stringify({ allocations: mockBenchmark.warmgrid_mcf.allocations }), { status: 200 });
        if (url.endsWith("/kits/build")) {
          return new Response(
            JSON.stringify({
              required_warmth: 40,
              min_temp_c: 6.4,
              exposure: "Open air",
              thin_blanket_blocked: true,
              warning: "Thin blankets alone blocked below 8 °C.",
              ordered_naive: { label: "40 × charity blanket (<1 kg)", warmth_units: 16 },
              rebuilt_kit: { label: "20 × wool 2 kg + 20 × tarpaulins", wool_qty: 20, secondary_qty: 20, secondary_name: "tarpaulins", warmth_units: 40 },
            }),
            { status: 200 }
          );
        }
        if (url.endsWith("/triage/parse")) {
          return new Response(
            JSON.stringify({
              parser_mode: "Deterministic",
              raw_message: "Sarai Pipal Thala mein barish se 15 bheeg gaye, 20 aur aaye",
              intent: "SURGE_OR_WET_BEDDING",
              shelter_id: "SH-SARAI",
              shelter_name: "Sarai Pipal Thala",
              current_demand_total: 40,
              proposed_demand_total: 75,
              proposed_urgency: "CRITICAL",
              proposed_cold_exposure: true,
              wet_bedding_detected: true,
            }),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      })
    );

    render(<App />);
    await waitFor(() => expect(screen.getByRole("button", { name: /^1 · Coordinator$/i })).toBeInTheDocument());

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /^1 · Coordinator$/i }));
    expect(screen.getByText(/Who: NGO Control Room Dispatcher/i)).toBeInTheDocument();
    expect(screen.getByText(/Confirm\?/i)).toBeInTheDocument();
    expect(screen.getByText(/cooling 41h/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Generate plan/i }));
    await waitFor(() => expect(screen.getByRole("button", { name: /Edit kit/i })).toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: /Edit kit/i }));
    await waitFor(() => expect(screen.getByText(/Thin blankets alone blocked below 8 °C/i)).toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: /Accept kit/i }));

    expect(screen.getByText(/Predicted surge:/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Hinglish \/ Hindi Field Radio/i }));
    await user.click(screen.getByRole("button", { name: /Parse note/i }));
    await waitFor(() => expect(screen.getByRole("button", { name: /Apply update/i })).toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: /Apply update/i }));
    expect(calls.some((c) => c.endsWith("/demands"))).toBe(true);

    await user.click(screen.getByRole("button", { name: /^Weather & Map$/i }));
    expect(screen.getByRole("img", { name: /Delhi Zone Map/i })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Sync LIVE Delhi/i }));
    expect(calls.some((c) => c.endsWith("/weather/live"))).toBe(true);
    await user.click(screen.getByRole("button", { name: /Heavy rain/i }));
    expect(calls.some((c) => c.endsWith("/weather/simulate"))).toBe(true);
  });

  it("supports Volunteer & Shelter mobile screens with Hindi toggle and 6-digit verify", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/state")) return new Response(JSON.stringify(mockState), { status: 200 });
        if (url.endsWith("/benchmark")) return new Response(JSON.stringify(mockBenchmark), { status: 200 });
        if (url.endsWith("/verify")) return new Response(JSON.stringify({ assignment: { disputed_qty: 3 } }), { status: 200 });
        if (url.endsWith("/triage/parse")) {
          return new Response(
            JSON.stringify({
              parser_mode: "Deterministic",
              raw_message: "Sarai Pipal Thala mein barish se 15 bheeg gaye, 20 aur aaye",
              intent: "SURGE_OR_WET_BEDDING",
              shelter_id: "SH-SARAI",
              shelter_name: "Sarai Pipal Thala",
              current_demand_total: 40,
              proposed_demand_total: 75,
              proposed_urgency: "CRITICAL",
              proposed_cold_exposure: true,
              wet_bedding_detected: true,
            }),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      })
    );

    render(<App />);
    await waitFor(() => expect(screen.getByRole("button", { name: /^2 · Volunteer$/i })).toBeInTheDocument());

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /^2 · Volunteer$/i }));
    expect(screen.getByText(/1\. Claim pickup/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Toggle Language/i }));
    expect(screen.getByText(/फील्ड डिस्पैच/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^3 · Shelter$/i }));
    await user.click(screen.getByRole("button", { name: /Confirm receipt/i }));
    await waitFor(() => expect(screen.getByText(/3 units marked disputed\./i)).toBeInTheDocument());
  });
});
