import { useEffect, useRef } from 'react';
import L from 'leaflet';
import type { RescueRecord, Shelter, Volunteer, WeatherState } from '../types';

interface LiveMapProps {
  items: RescueRecord[];
  volunteers?: Volunteer[];
  shelters: Shelter[];
  weather?: WeatherState;
  heightClass?: string;
  onSelectPin?: (lat: number, lon: number) => void;
  selectedPin?: { lat: number; lon: number } | null;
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
  return `<div style="display:flex;align-items:center;gap:4px;background:rgba(2,6,23,0.88);border:1px solid ${color};border-radius:6px;padding:2px 5px;color:#f8fafc;font-size:10px;font-weight:700;white-space:nowrap;">
    <svg width="16" height="16" viewBox="0 0 20 20">${shape}</svg>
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
        color: weather.alertMode === 'SEVERE' ? '#ef4444' : '#f97316',
        weight: 1.5,
        dashArray: '6 6',
        fillOpacity: 0.06,
      })
        .bindPopup(`<strong>${a.title}</strong><br/>Mode: ${weather.alertMode}`)
        .addTo(group);
    }

    for (const s of shelters || []) {
      const cap = s.shelterType === 'ANIMAL' ? s.animalCapacity : s.humanCapacity;
      const free = s.shelterType === 'ANIMAL' ? s.animalFree : s.humanFree;
      const ratio = cap > 0 ? (cap - free) / cap : 0;
      const fill = ratio >= 0.9 ? '#ef4444' : ratio >= 0.7 ? '#f59e0b' : '#10b981';
      const icon = L.divIcon({
        className: '',
        html: `<div style="background:#0f172a;border:2px solid ${fill};color:#e2e8f0;padding:2px 6px;border-radius:6px;font-size:10px;font-weight:700;white-space:nowrap;">
          ${s.shelterType === 'ANIMAL' ? 'ANIM' : 'SHL'} ${free}/${cap}
        </div>`,
        iconSize: [70, 22],
        iconAnchor: [35, 11],
      });
      L.marker([s.lat, s.lon], { icon })
        .bindPopup(
          `<strong>${s.name}</strong><br/>Type: ${s.shelterType}<br/>Free: ${free}/${cap}<br/>Blankets: ${s.inventory?.BLANKET ?? 0}`
        )
        .addTo(group);
    }

    for (const v of volunteers || []) {
      const stale = Boolean(v.isStale);
      const color = stale ? '#64748b' : v.status === 'AVAILABLE' ? '#22d3ee' : '#a855f7';
      const icon = L.divIcon({
        className: '',
        html: `<div style="background:rgba(15,23,42,0.92);border:1.5px solid ${color};color:${stale ? '#94a3b8' : '#ecfeff'};padding:1px 5px;border-radius:999px;font-size:10px;font-weight:600;white-space:nowrap;opacity:${stale ? 0.65 : 1};">
          V:${v.id.replace('VOL-', '')} ${stale ? '(stale)' : ''}
        </div>`,
        iconSize: [52, 20],
        iconAnchor: [26, 10],
      });
      L.marker([v.lat, v.lon], { icon })
        .bindPopup(
          `<strong>${v.name}</strong><br/>Status: ${v.status}${stale ? ' (Last seen >5m)' : ''}<br/>Skills: ${v.skills.join(', ')}`
        )
        .addTo(group);
    }

    for (const item of items || []) {
      if (item.mergedInto || item.status === 'CLOSED' || item.status === 'REJECTED') continue;
      const icon = L.divIcon({
        className: '',
        html: prioritySvg(item.priorityBand),
        iconSize: [58, 22],
        iconAnchor: [29, 11],
      });
      L.marker([item.lat, item.lon], { icon })
        .bindPopup(
          `<strong>${item.trackingCode} (${item.priorityBand})</strong><br/>Status: ${item.status}<br/>${item.translatedText}`
        )
        .addTo(group);
    }

    if (selectedPin) {
      L.circleMarker([selectedPin.lat, selectedPin.lon], {
        radius: 9,
        color: '#22d3ee',
        fillColor: '#06b6d4',
        fillOpacity: 0.5,
      }).addTo(group);
    }
  }, [items, volunteers, shelters, weather, selectedPin]);

  return (
    <div
      ref={containerRef}
      className={`w-full ${heightClass} rounded-xl border border-slate-800 overflow-hidden z-0`}
    />
  );
}
