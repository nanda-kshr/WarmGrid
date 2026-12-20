import { useEffect, useRef } from 'react';
import L from 'leaflet';
import type { RescueRecord, Shelter, Volunteer, WeatherState } from '../types';

export type SelectedMapTarget =
  | { kind: 'RECORD'; item: RescueRecord }
  | { kind: 'VOLUNTEER'; item: Volunteer }
  | { kind: 'SHELTER'; item: Shelter };

interface LiveMapProps {
  items: RescueRecord[];
  volunteers?: Volunteer[];
  shelters: Shelter[];
  weather?: WeatherState;
  heightClass?: string;
  onSelectPin?: (lat: number, lon: number) => void;
  selectedPin?: { lat: number; lon: number } | null;
  showCases?: boolean;
  showVolunteers?: boolean;
  showShelters?: boolean;
  onMarkerSelect?: (target: SelectedMapTarget) => void;
}

const MARKER_COLORS: Record<string, string> = {
  P0: '#DC2626',
  P1: '#EA580C',
  P2: '#CA8A04',
  P3: '#2563EB',
};

function priorityIconHtml(band: string): string {
  const color = MARKER_COLORS[band] || '#2563EB';
  if (band === 'P0') {
    return `<div style="width:32px;height:32px;display:flex;align-items:center;justify-content:center;filter:drop-shadow(0 2px 3px rgba(43,38,32,0.28));">
      <svg width="30" height="30" viewBox="0 0 24 24">
        <polygon points="12,2 22,20 2,20" fill="${color}" stroke="#FFFDF8" stroke-width="2" stroke-linejoin="round"/>
        <path d="M12 9v4M12 16h.01" stroke="#FFFDF8" stroke-width="2.2" stroke-linecap="round"/>
      </svg>
    </div>`;
  }
  if (band === 'P1') {
    return `<div style="width:30px;height:30px;display:flex;align-items:center;justify-content:center;filter:drop-shadow(0 2px 3px rgba(43,38,32,0.28));">
      <svg width="28" height="28" viewBox="0 0 24 24">
        <polygon points="12,2 22,12 12,22 2,12" fill="${color}" stroke="#FFFDF8" stroke-width="2" stroke-linejoin="round"/>
        <path d="M12 8v5M12 16h.01" stroke="#FFFDF8" stroke-width="2.2" stroke-linecap="round"/>
      </svg>
    </div>`;
  }
  if (band === 'P2') {
    return `<div style="width:28px;height:28px;border-radius:999px;background:${color};border:2px solid #FFFDF8;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 4px rgba(43,38,32,0.25);">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#FFFDF8" stroke-width="2.5" stroke-linecap="round">
        <circle cx="12" cy="12" r="4"/>
      </svg>
    </div>`;
  }
  return `<div style="width:26px;height:26px;border-radius:999px;background:#FFFDF8;border:3px solid ${color};display:flex;align-items:center;justify-content:center;box-shadow:0 2px 4px rgba(43,38,32,0.22);">
    <svg width="12" height="12" viewBox="0 0 24 24" fill="${color}">
      <circle cx="12" cy="12" r="5"/>
    </svg>
  </div>`;
}

function shelterIconHtml(isAnimal: boolean): string {
  const inner = isAnimal
    ? `<svg width="16" height="16" viewBox="0 0 24 24" fill="#0F766E">
        <circle cx="7" cy="9" r="2"/>
        <circle cx="12" cy="6.5" r="2"/>
        <circle cx="17" cy="9" r="2"/>
        <path d="M12 12c-3.5 0-6 2.5-6 5 0 1.4 1.1 2.5 2.5 2.5h7c1.4 0 2.5-1.1 2.5-2.5 0-2.5-2.5-5-6-5z"/>
      </svg>`
    : `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#0F766E" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M3 10.5 12 3l9 7.5"/>
        <path d="M5 10v10h14V10"/>
      </svg>`;
  return `<div style="width:30px;height:30px;border-radius:10px;background:#FFFDF8;border:2px solid #0F766E;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 4px rgba(43,38,32,0.2);">
    ${inner}
  </div>`;
}

function volunteerIconHtml(stale: boolean): string {
  const bg = stale ? '#F3EDE0' : '#D7EFEA';
  const border = stale ? '2px dashed #A8A092' : '2px solid #0F766E';
  const stroke = stale ? '#7A7164' : '#0F766E';
  return `<div style="width:28px;height:28px;border-radius:999px;background:${bg};border:${border};display:flex;align-items:center;justify-content:center;box-shadow:0 2px 4px rgba(43,38,32,0.18);">
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
      <circle cx="12" cy="8" r="3.5"/>
      <path d="M5 20a7 7 0 0 1 14 0"/>
    </svg>
  </div>`;
}

export function LiveMap({
  items,
  volunteers = [],
  shelters,
  weather,
  heightClass = 'h-[480px]',
  onSelectPin,
  selectedPin,
  showCases = true,
  showVolunteers = true,
  showShelters = true,
  onMarkerSelect,
}: LiveMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center: [28.6139, 77.209],
      zoom: 12,
    });
    L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
      attribution: '&copy; OpenStreetMap contributors &copy; CARTO',
      maxZoom: 19,
    }).addTo(map);
    layerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !onSelectPin) return;
    const handler = (e: L.LeafletMouseEvent) => {
      onSelectPin(Number(e.latlng.lat.toFixed(5)), Number(e.latlng.lng.toFixed(5)));
    };
    map.on('click', handler);
    return () => {
      map.off('click', handler);
    };
  }, [onSelectPin]);

  useEffect(() => {
    const group = layerRef.current;
    if (!group) return;
    group.clearLayers();

    if (weather && weather.alertMode !== 'NONE' && weather.alerts?.length) {
      const a = weather.alerts[0];
      L.circle([a.centerLat || 28.6139, a.centerLon || 77.209], {
        radius: (a.radiusKm || 25) * 1000,
        color: '#0F766E',
        weight: 1.5,
        dashArray: '6 6',
        fillOpacity: 0.05,
      }).addTo(group);
    }

    if (showShelters) {
      for (const s of shelters || []) {
        const icon = L.divIcon({
          className: '',
          html: shelterIconHtml(s.shelterType === 'ANIMAL'),
          iconSize: [30, 30],
          iconAnchor: [15, 15],
        });
        const marker = L.marker([s.lat, s.lon], { icon }).addTo(group);
        if (onMarkerSelect) {
          marker.on('click', () => onMarkerSelect({ kind: 'SHELTER', item: s }));
        } else {
          const cap = s.shelterType === 'ANIMAL' ? s.animalCapacity : s.humanCapacity;
          const free = s.shelterType === 'ANIMAL' ? s.animalFree : s.humanFree;
          marker.bindPopup(`<strong>${s.name}</strong><br/>Free: ${free}/${cap}`);
        }
      }
    }

    if (showVolunteers) {
      for (const v of volunteers || []) {
        const icon = L.divIcon({
          className: '',
          html: volunteerIconHtml(Boolean(v.isStale)),
          iconSize: [28, 28],
          iconAnchor: [14, 14],
        });
        const marker = L.marker([v.lat, v.lon], { icon }).addTo(group);
        if (onMarkerSelect) {
          marker.on('click', () => onMarkerSelect({ kind: 'VOLUNTEER', item: v }));
        } else {
          marker.bindPopup(`<strong>${v.name}</strong><br/>${v.status}`);
        }
      }
    }

    if (showCases) {
      for (const item of items || []) {
        if (item.mergedInto || item.status === 'CLOSED' || item.status === 'REJECTED') continue;
        const icon = L.divIcon({
          className: '',
          html: priorityIconHtml(item.priorityBand),
          iconSize: [32, 32],
          iconAnchor: [16, 16],
        });
        const marker = L.marker([item.lat, item.lon], { icon }).addTo(group);
        if (onMarkerSelect) {
          marker.on('click', () => onMarkerSelect({ kind: 'RECORD', item }));
        } else {
          marker.bindPopup(
            `<strong>${item.trackingCode} (${item.priorityBand})</strong><br/>${item.translatedText}`
          );
        }
      }
    }

    if (selectedPin) {
      L.circleMarker([selectedPin.lat, selectedPin.lon], {
        radius: 9,
        color: '#0F766E',
        fillColor: '#0F766E',
        fillOpacity: 0.4,
      }).addTo(group);
    }
  }, [
    items,
    volunteers,
    shelters,
    weather,
    selectedPin,
    showCases,
    showVolunteers,
    showShelters,
    onMarkerSelect,
  ]);

  return (
    <div
      ref={containerRef}
      className={`w-full ${heightClass} rounded-xl border border-[#E7DFCF] overflow-hidden z-0`}
    />
  );
}
