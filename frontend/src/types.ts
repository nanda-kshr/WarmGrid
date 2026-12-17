export type UrgencyTier = "CRITICAL" | "HIGH" | "MEDIUM";

export interface Hub {
  hub_id: string;
  name: string;
  zone: string;
  lat: string | number;
  lon: string | number;
  total_received: number;
  available: number;
  reserved: number;
  in_transit: number;
  delivered: number;
  disputed: number;
}

export interface Shelter {
  shelter_id: string;
  name: string;
  zone: string;
  lat: string | number;
  lon: string | number;
  urgency: UrgencyTier;
  demand_total: number;
  demand_reserved: number;
  demand_delivered: number;
  demand_unmet: number;
  is_simulated?: boolean;
}

export interface Assignment {
  assignment_id: string;
  parent_assignment_id?: string;
  volunteer_id: string;
  hub_id: string;
  shelter_id: string;
  qty: number;
  delivered_qty: number;
  disputed_qty: number;
  status: string;
  lease_expires_at: string;
  created_at: string;
}

export interface RerouteSuggestion {
  assignment_id: string;
  from_shelter_id: string;
  to_shelter_id: string;
  to_shelter_name: string;
  to_shelter_urgency: UrgencyTier;
  keep_qty: number;
  reroute_qty: number;
}

export interface InvariantReport {
  ok: boolean;
  conservation_ok: boolean;
  cross_check_ok: boolean;
  equation: string;
  totals: {
    total_received: number;
    available: number;
    reserved: number;
    in_transit: number;
    delivered: number;
    disputed: number;
    accounted: number;
  };
}

export interface AuditEvent {
  event_id?: string;
  event_type: string;
  actor: string;
  assignment_id?: string;
  hub_id?: string;
  shelter_id?: string;
  qty: number;
  created_at: string;
  details?: Record<string, unknown>;
}

export interface AppState {
  simulated_data_notice: string;
  hubs: Hub[];
  shelters: Shelter[];
  assignments: Assignment[];
  reroute_suggestions: RerouteSuggestion[];
  invariant: InvariantReport;
  audit: AuditEvent[];
}

export interface RaceOutcome {
  volunteer: string;
  outcome: "SUCCESS" | "REJECTED_CONFLICT";
  status_code: number;
  error?: string;
  data?: { assignment: Assignment };
  details?: Record<string, unknown>;
}

export interface RaceResponse {
  hub_id: string;
  shelter_id: string;
  contested_qty: number;
  outcomes: RaceOutcome[];
  winner: RaceOutcome | null;
  loser: RaceOutcome | null;
  invariant: InvariantReport;
}

export interface BenchmarkMetrics {
  total_demand: number;
  total_fulfilled: number;
  total_fulfillment_pct: number;
  critical_demand: number;
  critical_fulfilled: number;
  critical_fulfillment_pct: number;
  high_demand: number;
  high_fulfilled: number;
  medium_demand: number;
  medium_fulfilled: number;
  avg_distance_km: number;
}

export interface BenchmarkResponse {
  dataset_note: string;
  warmgrid_mcf: {
    algorithm: string;
    metrics: BenchmarkMetrics;
    allocations: Array<{
      hub_id: string;
      hub_name: string;
      shelter_id: string;
      shelter_name: string;
      urgency: UrgencyTier;
      qty: number;
      distance_km: number;
    }>;
  };
  nearest_first: {
    algorithm: string;
    metrics: BenchmarkMetrics;
  };
  critical_gain_pct_points: number;
}
