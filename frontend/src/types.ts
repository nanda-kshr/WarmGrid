export type Category = 'PERSON_COLD' | 'ANIMAL_INJURED' | 'ANIMAL_COLD';
export type PriorityBand = 'P0' | 'P1' | 'P2' | 'P3';
export type UserRole = 'COORDINATOR' | 'SENIOR' | 'VOLUNTEER' | 'SHELTER';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  volunteerId?: string | null;
  shelterId?: string | null;
}

export interface ScoreTerm {
  term: string;
  weight: number;
  raw: number;
  points: number;
  reason: string;
}

export interface DuplicateMatch {
  id: string;
  entityType: 'REPORT' | 'CASE';
  trackingCode?: string;
  status: string;
  distanceM: number;
  hoursApart: number;
  similarity: number;
  imageSimilarity?: number | null;
  labelSimilarity?: number | null;
  matchType?: 'text' | 'visual-dhash' | 'rekognition-labels';
  summary: string;
}

export interface Assignment {
  assignmentId: string;
  volunteerId: string;
  volunteerName: string;
  backupVolunteerId?: string | null;
  backupVolunteerName?: string | null;
  status: string;
  offeredAt: string;
  expiresAt: string;
  acceptedAt?: string | null;
}

export interface RescueRecord {
  id: string;
  entityType: 'REPORT' | 'CASE';
  reportId?: string;
  caseId?: string;
  trackingCode: string;
  status: string;
  category: Category;
  originalText: string;
  translatedText: string;
  detectedLanguage: string;
  translationSource: string;
  lat: number;
  lon: number;
  locationLabel?: string;
  phone?: string | null;
  hasPhoto: boolean;
  photoKey?: string | null;
  photoUrl?: string | null;
  imageHash?: string | null;
  imageLabels?: string[];
  imageAnalysisSource?: string;
  categoryCheck?: { matched: boolean | null; note: string };
  exposureHours: number;
  nReporters: number;
  mergedReportIds: string[];
  mergedInto?: string | null;
  possibleDuplicates: DuplicateMatch[];
  priorityScore: number;
  priorityBand: PriorityBand;
  breakdown: ScoreTerm[];
  infoRequests?: Array<{ who: string; when: string; note: string }>;
  rejectReason?: string;
  slaBreached?: boolean;
  escalated112?: boolean;
  currentAssignment?: Assignment | null;
  reservedShelterId?: string | null;
  createdAt: string;
  updatedAt: string;
  version: number;
  simulated?: boolean;
}

export interface CaseEvent {
  eventId: string;
  caseId: string;
  who: string;
  when: string;
  from: string;
  to: string;
  reason: string;
  metadata?: Record<string, unknown>;
}

export interface Volunteer {
  id: string;
  name: string;
  phone?: string;
  lat: number;
  lon: number;
  lastSeenAt: string;
  isStale?: boolean;
  status: 'AVAILABLE' | 'BUSY' | 'OFF_DUTY';
  verified: boolean;
  skills: string[];
  activeLoad: number;
  maxLoad: number;
  reliability: number;
  fatigue: number;
  assignedCases?: RescueRecord[];
  simulated?: boolean;
}

export interface Shelter {
  id: string;
  name: string;
  shelterType: 'HUMAN' | 'ANIMAL';
  lat: number;
  lon: number;
  facilities: string[];
  humanCapacity: number;
  humanOccupied: number;
  humanReserved: number;
  humanFree: number;
  animalCapacity: number;
  animalOccupied: number;
  animalReserved: number;
  animalFree: number;
  inventory: { BLANKET: number; FOOD_PACKET: number };
  updatedAt: string;
  isStale?: boolean;
  lowStock?: boolean;
  reservations?: Array<{
    reservationId: string;
    caseId: string;
    subjectType: string;
    status: string;
    expiresAt: string;
  }>;
  simulated?: boolean;
}

export interface WeatherState {
  alertMode: 'SEVERE' | 'ORANGE' | 'YELLOW' | 'NONE';
  manualOverride?: boolean;
  source: string;
  lastSuccessfulPoll?: string;
  lastPollStatus?: string;
  expiresAt?: string;
  alerts: Array<{
    id: string;
    title: string;
    severity: string;
    areaDesc: string;
    centerLat: number;
    centerLon: number;
    radiusKm: number;
    description: string;
    source: string;
    publishedAt: string;
  }>;
}

export interface EligibleCandidate {
  volunteerId: string;
  name: string;
  phone?: string;
  skills: string[];
  distanceKm: number;
  etaMinutes: number;
  skillFit: number;
  skillNote: string;
  load: number;
  reliability: number;
  fatigue: number;
  cost: number;
  explanation: {
    etaTerm: number;
    skillTerm: number;
    loadTerm: number;
    reliabilityTerm: number;
    fatigueTerm: number;
  };
}

export interface RejectedCandidate {
  volunteerId: string;
  name: string;
  skills: string[];
  distanceKm: number;
  etaMinutes: number;
  status: string;
  rejectedReasons: string[];
  primaryReason: string;
}

export interface DashboardData {
  kpis: {
    pendingReports: number;
    activeCases: number;
    closedCases: number;
    freeVolunteers: number;
    totalVolunteers: number;
    freeHumanBeds: number;
    freeAnimalBeds: number;
    freeBeds: number;
    blanketsInStock: number;
    slaBreaches: number;
  };
  weather: WeatherState;
  needsAttention: RescueRecord[];
  reports: RescueRecord[];
  cases: RescueRecord[];
  volunteers: Volunteer[];
  shelters: Shelter[];
}
