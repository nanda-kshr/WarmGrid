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

const PRIORITY_COLORS: Record<string, string> = {
  P0: '#ef4444',
  P1: '#f97316',
  P2: '#f59e0b',
  P3: '#38bdf8',
};

function prioritySvg(band: string): string {
  const color = PRIORITY_COLORS[band] || '#38bdf8';
  const shape =
    band === 'P0'
      ? `<polygon points="10,2 18,17 2,17" fill="${color}" stroke="#020617" stroke-width="1.5"/>`
      : band === 'P1'
        ? `<polygon points="10,2 18,10 10,18 2,10" fill="${color}" stroke="#020617" stroke-width="1.5"/>`
        : band === 'P2'
          ? `<circle cx="10" cy="10" r="7" fill="${color}" stroke="#020617" stroke-width="1.5"/>`
          : `<circle cx="10" cy="10" r="6" fill="#0f172a" stroke="${color}" stroke-width="3"/>`;
  return `<div style="display:flex;align-items:center;gap:4px;background:rgba(2,6,23,0.9);border:1px solid ${color};border-radius:8px;padding:2px 6px;color:#f8fafc;font-size:11px;font-weight:700;white-space:nowrap;">
    <svg width="14" height="14" viewBox="0 0 20 20">${shape}</svg>
    <span>${band}</span>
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
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 18,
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
        color: '#22d3ee',
        weight: 1.5,
        dashArray: '6 6',
        fillOpacity: 0.05,
      }).addTo(group);
    }

    if (showShelters) {
      for (const s of shelters || []) {
        const cap = s.shelterType === 'ANIMAL' ? s.animalCapacity : s.humanCapacity;
        const free = s.shelterType === 'ANIMAL' ? s.animalFree : s.humanFree;
        const icon = L.divIcon({
          className: '',
          html: `<div style="background:#0f172a;border:2px solid #22d3ee;color:#e2e8f0;padding:2px 6px;border-radius:8px;font-size:11px;font-weight:700;white-space:nowrap;">
            ${s.shelterType === 'ANIMAL' ? 'ANIM' : 'SHL'} ${free}/${cap}
          </div>`,
          iconSize: [74, 24],
          iconAnchor: [37, 12],
        });
        const marker = L.marker([s.lat, s.lon], { icon }).addTo(group);
        if (onMarkerSelect) {
          marker.on('click', () => onMarkerSelect({ kind: 'SHELTER', item: s }));
        } else {
          marker.bindPopup(`<strong>${s.name}</strong><br/>Free: ${free}/${cap}`);
        }
      }
    }

    if (showVolunteers) {
      for (const v of volunteers || []) {
        const stale = Boolean(v.isStale);
        const border = stale ? '#475569' : '#22d3ee';
        const icon = L.divIcon({
          className: '',
          html: `<div style="background:rgba(15,23,42,0.92);border:1.5px solid ${border};color:${stale ? '#94a3b8' : '#ecfeff'};padding:2px 6px;border-radius:999px;font-size:11px;font-weight:600;white-space:nowrap;opacity:${stale ? 0.65 : 1};">
            V:${v.id.replace('VOL-', '')}
          </div>`,
          iconSize: [46, 22],
          iconAnchor: [23, 11],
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
          html: prioritySvg(item.priorityBand),
          iconSize: [60, 24],
          iconAnchor: [30, 12],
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
        color: '#22d3ee',
        fillColor: '#06b6d4',
        fillOpacity: 0.5,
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
      className={`w-full ${heightClass} rounded-xl border border-slate-800 overflow-hidden z-0`}
    />
  );
}
