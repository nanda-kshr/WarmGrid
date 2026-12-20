import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';

const MOCK_DASHBOARD = {
  kpis: {
    pendingReports: 3,
    activeCases: 1,
    closedCases: 20,
    freeVolunteers: 12,
    totalVolunteers: 15,
    freeHumanBeds: 63,
    freeAnimalBeds: 23,
    freeBeds: 86,
    blanketsInStock: 133,
    slaBreaches: 0,
  },
  weather: {
    alertMode: 'SEVERE',
    source: 'CACHED_FALLBACK',
    lastSuccessfulPoll: '2026-12-20T10:00:00Z',
    lastPollStatus: 'Seeded',
    alerts: [
      {
        id: 'A1',
        title: 'Severe Cold Wave — Delhi NCR',
        severity: 'SEVERE',
        areaDesc: 'Delhi NCR',
        centerLat: 28.6139,
        centerLon: 77.209,
        radiusKm: 28,
        description: 'Cold wave',
        source: 'CACHED_FALLBACK',
        publishedAt: '2026-12-20T05:30:00Z',
      },
    ],
  },
  needsAttention: [
    {
      id: 'REP-1',
      entityType: 'REPORT',
      trackingCode: 'WR-8101',
      status: 'RECEIVED',
      category: 'PERSON_COLD',
      originalText: 'इंडिया गेट के पास बुजुर्ग',
      translatedText: 'Elderly person near India Gate in severe cold',
      detectedLanguage: 'hi',
      translationSource: 'fallback-glossary',
      lat: 28.6129,
      lon: 77.2295,
      locationLabel: 'India Gate',
      phone: '+91-9811000000',
      hasPhoto: true,
      exposureHours: 4,
      nReporters: 1,
      mergedReportIds: [],
      possibleDuplicates: [],
      priorityScore: 84.5,
      priorityBand: 'P0',
      breakdown: [
        { term: 'life', weight: 0.3, raw: 1.0, points: 30, reason: 'unconscious/hypothermic' },
      ],
      createdAt: '2026-12-20T10:00:00Z',
      updatedAt: '2026-12-20T10:00:00Z',
      version: 1,
    },
  ],
  reports: [
    {
      id: 'REP-1',
      entityType: 'REPORT',
      trackingCode: 'WR-8101',
      status: 'RECEIVED',
      category: 'PERSON_COLD',
      originalText: 'इंडिया गेट के पास बुजुर्ग',
      translatedText: 'Elderly person near India Gate in severe cold',
      detectedLanguage: 'hi',
      translationSource: 'fallback-glossary',
      lat: 28.6129,
      lon: 77.2295,
      locationLabel: 'India Gate',
      phone: '+91-9811000000',
      hasPhoto: true,
      exposureHours: 4,
      nReporters: 1,
      mergedReportIds: [],
      possibleDuplicates: [],
      priorityScore: 84.5,
      priorityBand: 'P0',
      breakdown: [
        { term: 'life', weight: 0.3, raw: 1.0, points: 30, reason: 'unconscious/hypothermic' },
      ],
      createdAt: '2026-12-20T10:00:00Z',
      updatedAt: '2026-12-20T10:00:00Z',
      version: 1,
    },
  ],
  cases: [],
  volunteers: [],
  shelters: [
    {
      id: 'SHL-01',
      name: 'Kashmiri Gate Shelter',
      shelterType: 'HUMAN',
      lat: 28.6672,
      lon: 77.2289,
      facilities: ['HEATING', 'BLANKETS'],
      humanCapacity: 50,
      humanOccupied: 48,
      humanReserved: 0,
      humanFree: 2,
      animalCapacity: 0,
      animalOccupied: 0,
      animalReserved: 0,
      animalFree: 0,
      inventory: { BLANKET: 12, FOOD_PACKET: 24 },
      updatedAt: '2026-12-20T10:00:00Z',
      isStale: false,
      lowStock: false,
    },
  ],
};

vi.mock('leaflet', () => {
  const noop = () => ({
    addTo: noop,
    bindPopup: noop,
    clearLayers: noop,
    on: noop,
    off: noop,
    remove: noop,
  });
  return {
    default: {
      map: noop,
      tileLayer: noop,
      layerGroup: noop,
      circle: noop,
      circleMarker: noop,
      marker: noop,
      divIcon: () => ({}),
    },
  };
});

describe('WinterRescue Redesigned UI', () => {
  beforeEach(() => {
    window.location.hash = '/';
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.includes('public=1')) {
          return new Response(
            JSON.stringify({ weather: MOCK_DASHBOARD.weather, shelters: [], mapItems: [] }),
            { status: 200 }
          );
        }
        if (url.includes('/dashboard')) {
          return new Response(JSON.stringify(MOCK_DASHBOARD), { status: 200 });
        }
        if (url.includes('/volunteers')) {
          return new Response(JSON.stringify({ volunteers: [] }), { status: 200 });
        }
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      })
    );
  });

  it('renders compact top bar, 3 big KPIs, resource chips, and progressive Reports view', async () => {
    render(<App />);
    await waitFor(() => {
      expect(screen.getByText(/Alert: SEVERE/i)).toBeInTheDocument();
    });
    expect(screen.getByText('Pending Reports')).toBeInTheDocument();
    expect(screen.getByText('Active Cases')).toBeInTheDocument();
    expect(screen.getByText('SLA Breaches')).toBeInTheDocument();
    expect(screen.getByText(/Needs attention/i)).toBeInTheDocument();

    // Navigate to Reports via rail/bottom nav
    const reportsBtns = screen.getAllByRole('button', { name: /Reports/i });
    fireEvent.click(reportsBtns[0]);
    await waitFor(() => {
      expect(screen.getByText(/Why this score\?/i)).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /Why this score\?/i }));
    expect(screen.getByText(/unconscious\/hypothermic/i)).toBeInTheDocument();
  });

  it('renders 3-step Public Report wizard and switches language', async () => {
    window.location.hash = '/report';
    render(<App />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'English' })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: 'English' }));
    expect(screen.getByText(/Report Someone or an Animal in Cold Danger/i)).toBeInTheDocument();
    expect(screen.getByText(/1\. What/i)).toBeInTheDocument();
    expect(screen.getByText(/2\. Where/i)).toBeInTheDocument();
    expect(screen.getByText(/3\. Details/i)).toBeInTheDocument();
  });

  it('renders Shelters segmented control and Supplies counters', async () => {
    render(<App />);
    await waitFor(() => {
      expect(screen.getByText('Pending Reports')).toBeInTheDocument();
    });
    const shelterBtns = screen.getAllByRole('button', { name: /Shelters/i });
    fireEvent.click(shelterBtns[0]);
    await waitFor(() => {
      expect(screen.getByText('Kashmiri Gate Shelter')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Supplies' }));
    expect(screen.getByText('Blankets in Stock')).toBeInTheDocument();
    expect(screen.getByText('Food Packets')).toBeInTheDocument();
  });
});
