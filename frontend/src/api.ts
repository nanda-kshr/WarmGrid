import type {
  AuthUser,
  CaseEvent,
  DashboardData,
  EligibleCandidate,
  RejectedCandidate,
  RescueRecord,
  Shelter,
  Volunteer,
  WeatherState,
} from './types';

export const API_BASE =
  (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ||
  'http://127.0.0.1:8000';

let authToken: string | null = null;
let onUnauthorized: (() => void) | null = null;

export function setApiToken(token: string | null) {
  authToken = token;
}

export function setUnauthorizedHandler(handler: (() => void) | null) {
  onUnauthorized = handler;
}

async function req<T>(
  path: string,
  init?: RequestInit,
  options?: { skipAuth?: boolean; skipUnauthorizedRedirect?: boolean }
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init?.headers as Record<string, string>) || {}),
  };
  if (!options?.skipAuth && authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && !options?.skipUnauthorizedRedirect) {
    onUnauthorized?.();
  }
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  health: () => req<{ ok: boolean; tableStatus: string }>('/health', undefined, { skipAuth: true }),
  login: (email: string, password: string) =>
    req<{ token: string; user: AuthUser }>(
      '/auth/login',
      { method: 'POST', body: JSON.stringify({ email, password }) },
      { skipAuth: true, skipUnauthorizedRedirect: true }
    ),
  me: () => req<{ user: AuthUser }>('/auth/me', undefined, { skipUnauthorizedRedirect: true }),
  getDashboard: () => req<DashboardData>('/dashboard'),
  getPublicDashboard: () =>
    req<{ weather: WeatherState; shelters: Shelter[]; mapItems: RescueRecord[] }>(
      '/dashboard?public=1',
      undefined,
      { skipAuth: true }
    ),
  presignPhoto: (filename: string, contentType: string) =>
    req<{ photoKey: string; uploadUrl: string | null; mode: string }>(
      '/photos/presign',
      { method: 'POST', body: JSON.stringify({ filename, contentType }) },
      { skipAuth: true }
    ),
  createReport: (payload: Record<string, unknown>, idempotencyKey: string) =>
    req<{ report: RescueRecord; idempotentReplay: boolean }>(
      '/reports',
      {
        method: 'POST',
        headers: { 'Idempotency-Key': idempotencyKey },
        body: JSON.stringify(payload),
      },
      { skipAuth: true }
    ),
  trackCode: (code: string) =>
    req<{ item: Record<string, unknown> }>(
      `/reports/track/${encodeURIComponent(code)}`,
      undefined,
      { skipAuth: true }
    ),
  verifyReport: (id: string, reason = 'Verified by coordinator') =>
    req<{ report: RescueRecord; case: RescueRecord }>(`/reports/${id}/verify`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),
  rejectReport: (id: string, reason: string) =>
    req<{ report: RescueRecord }>(`/reports/${id}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),
  requestInfoReport: (id: string, note: string) =>
    req<{ report: RescueRecord }>(`/reports/${id}/request-info`, {
      method: 'POST',
      body: JSON.stringify({ note }),
    }),
  mergeReport: (sourceId: string, targetId: string) =>
    req<{ mergedSource: RescueRecord; updatedTarget: RescueRecord }>(`/reports/${sourceId}/merge`, {
      method: 'POST',
      body: JSON.stringify({ targetId }),
    }),
  getCaseDetail: (id: string) => req<{ case: RescueRecord; events: CaseEvent[] }>(`/cases/${id}`),
  getCandidates: (id: string) =>
    req<{ caseId: string; eligible: EligibleCandidate[]; rejected: RejectedCandidate[] }>(
      `/cases/${id}/candidates`
    ),
  dispatchCase: (id: string, payload: Record<string, unknown>) =>
    req<{ case: RescueRecord; reservation?: unknown }>(`/cases/${id}/dispatch`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  transitionCase: (id: string, toState: string, reason: string, version: number) =>
    req<{ case: RescueRecord }>(`/cases/${id}/transition`, {
      method: 'POST',
      body: JSON.stringify({ toState, reason, version }),
    }),
  simulateTimeout: (id: string) =>
    req<{ reassigned: Array<{ caseId: string; newVolunteerId: string | null }> }>(
      `/cases/${id}/simulate-timeout`,
      { method: 'POST', body: '{}' }
    ),
  escalate112: (id: string) =>
    req<{ case: RescueRecord; summary: string; telHref: string }>(`/cases/${id}/escalate-112`, {
      method: 'POST',
      body: '{}',
    }),
  getVolunteers: () => req<{ volunteers: Volunteer[] }>('/volunteers'),
  volunteerAction: (volId: string, payload: Record<string, unknown>) =>
    req<{ case?: RescueRecord; volunteer?: Volunteer; reassignedTo?: string | null }>(
      `/volunteers/${volId}/action`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),
  adjustShelterOccupancy: (id: string, subjectType: 'HUMAN' | 'ANIMAL', delta: number) =>
    req<{ shelter: Shelter }>(`/shelters/${id}/occupancy`, {
      method: 'POST',
      body: JSON.stringify({ subjectType, delta }),
    }),
  reserveShelterBed: (id: string, subjectType: 'HUMAN' | 'ANIMAL', caseId?: string) =>
    req<{ reservation: unknown }>(`/shelters/${id}/reserve`, {
      method: 'POST',
      body: JSON.stringify({ subjectType, caseId }),
    }),
  adjustShelterInventory: (id: string, blanketDelta: number, foodDelta: number) =>
    req<{ shelter: Shelter }>(`/shelters/${id}/inventory`, {
      method: 'POST',
      body: JSON.stringify({ blanketDelta, foodDelta }),
    }),
  pollWeather: () => req<{ weather: WeatherState }>('/weather/poll', { method: 'POST', body: '{}' }),
  setWeatherMode: (mode: string, manualOverride = true) =>
    req<{ weather: WeatherState }>('/weather/mode', {
      method: 'POST',
      body: JSON.stringify({ mode, manualOverride }),
    }),
  seedData: () => req<{ seeded: Record<string, number> }>('/ops/seed', { method: 'POST', body: '{}' }),
  runDemoScenario: () =>
    req<{ created: RescueRecord[] }>('/ops/demo-scenario', { method: 'POST', body: '{}' }),
  runSlaSweep: () =>
    req<{ reassigned: unknown[] }>('/ops/sla-sweep', { method: 'POST', body: '{}' }),
};
