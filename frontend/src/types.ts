export type UrgencyTier = "CRITICAL" | "HIGH" | "MEDIUM";

export type ScreenId = "landing" | "coordinator" | "zones" | "volunteer" | "shelter" | "proof";

export type Language = "en" | "hi";

export interface WeatherTrigger {
  code: string;
  timestamp: string;
  impact: string;
}

export interface WeatherState {
  min_temp_c: string | number;
  current_temp_c?: string | number;
  rainfall_24h_mm: string | number;
  alert: string;
  mode: "LIVE" | "REPLAY";
  source?: string;
  thin_blanket_blocked?: boolean;
  triggers: WeatherTrigger[];
}

export interface Hub {
  hub_id: string;
  name: string;
  address?: string;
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

export interface ScoreBreakdown {
  urgency_points: number;
  unmet_share_points: number;
  wait_time_points: number;
  cold_exposure_points: number;
}

export interface MlSiteForecast {
  shelter_id: string;
  predicted_surge_units: number;
  predicted_total_need: number;
  uncertainty_plus_minus: number;
  feature_contributions: Record<string, number>;
}

export interface MlModelSummary {
  model_type: string;
  training_samples: number;
  cv_folds: number;
  cv_mae_units: number;
  cv_r2: number;
  weights: Record<string, number>;
}

export interface FieldTriageProposal {
  parser_mode: string;
  raw_message: string;
  intent: string;
  shelter_id: string;
  shelter_name: string;
  current_demand_total: number;
  proposed_demand_total: number;
  proposed_urgency: UrgencyTier;
  proposed_cold_exposure: boolean;
  wet_bedding_detected: boolean;
}

export interface Shelter {
  shelter_id: string;
  name: string;
  zone: string;
  node_type?: string;
  exposure?: string;
  lat: string | number;
  lon: string | number;
  urgency: UrgencyTier;
  demand_total: number;
  demand_reserved: number;
  demand_delivered: number;
  demand_unmet: number;
  cold_exposure?: boolean;
  last_confirmed_minutes_ago?: number;
  cooldown_hours?: number;
  zone_factor?: number | string;
  under_service_weight?: number;
  last_drop_summary?: string;
  handoff_code?: string;
  priority_score?: number;
  is_stale?: boolean;
  score_breakdown?: ScoreBreakdown;
  ml_forecast?: MlSiteForecast;
  nearest_hubs?: Array<{
    hub_id: string;
    hub_name: string;
    available: number;
    distance_km: number;
  }>;
}

export interface OpenPickup {
  pickup_id: string;
  hub_id: string;
  hub_name: string;
  hub_address: string;
  shelter_id: string;
  shelter_name: string;
  urgency: UrgencyTier;
  qty: number;
  distance_km?: number | string;
  kit_summary?: string;
  status: string;
}

export interface VolunteerProfile {
  volunteer_id: string;
  vehicle: string;
}

export interface Assignment {
  assignment_id: string;
  txn_id?: string;
  parent_assignment_id?: string;
  volunteer_id: string;
  hub_id: string;
  hub_name?: string;
  hub_address?: string;
  shelter_id: string;
  shelter_name?: string;
  kit_summary?: string;
  handoff_code?: string;
  reroute_ack?: boolean;
  reroute_note?: string;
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
  txn_id?: string;
  event_type: string;
  result?: "COMMITTED" | "REJECTED";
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
  weather?: WeatherState;
  ml_model?: MlModelSummary;
  hubs: Hub[];
  shelters: Shelter[];
  open_pickups?: OpenPickup[];
  volunteers?: VolunteerProfile[];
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

export interface AllocationStep {
  hub_id: string;
  hub_name: string;
  shelter_id: string;
  shelter_name: string;
  urgency: UrgencyTier;
  qty: number;
  kit_summary?: string;
  distance_km: number;
}

export interface KitComparison {
  required_warmth: number;
  min_temp_c: number;
  exposure: string;
  thin_blanket_blocked: boolean;
  warning: string;
  ordered_naive: { label: string; warmth_units: number };
  rebuilt_kit: {
    label: string;
    wool_qty: number;
    secondary_qty: number;
    secondary_name: string;
    warmth_units: number;
  };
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
    allocations: AllocationStep[];
  };
  nearest_first: {
    algorithm: string;
    metrics: BenchmarkMetrics;
  };
  critical_gain_pct_points: number;
}
