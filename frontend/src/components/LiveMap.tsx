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

function priorityMarkerHtml(band: string): string {
  const color = MARKER_COLORS[band] || '#2563EB';
  const shape =
    band === 'P0'
      ? `<polygon points="10,2 18,17 2,17" fill="${color}" stroke="#FFFDF8" stroke-width="2"/>`
      : band === 'P1'
        ? `<polygon points="10,2 18,10 10,18 2,10" fill="${color}" stroke="#FFFDF8" stroke-width="2"/>`
        : band === 'P2'
          ? `<circle cx="10" cy="10" r="7" fill="${color}" stroke="#FFFDF8" stroke-width="2"/>`
          : `<circle cx="10" cy="10" r="6" fill="${color}" stroke="#FFFDF8" stroke-width="2"/>`;
  return `<div style="display:flex;align-items:center;gap:4px;background:${color};border:2px solid #FFFDF8;border-radius:10px;padding:2px 6px;color:#FFFDF8;font-size:12px;font-weight:600;white-space:nowrap;box-shadow:0 1px 3px rgba(43,38,32,0.25);">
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
        fillOpacity: 0.06,
      }).addTo(group);
    }

    if (showShelters) {
      for (const s of shelters || []) {
        const cap = s.shelterType === 'ANIMAL' ? s.animalCapacity : s.humanCapacity;
        const free = s.shelterType === 'ANIMAL' ? s.animalFree : s.humanFree;
        const icon = L.divIcon({
          className: '',
          html: `<div style="background:#FFFDF8;border:2px solid #0F766E;color:#2B2620;padding:2px 6px;border-radius:10px;font-size:12px;font-weight:600;white-space:nowrap;box-shadow:0 1px 2px rgba(43,38,32,0.15);">
            ${s.shelterType === 'ANIMAL' ? 'ANIM' : 'SHL'} ${free}/${cap}
          </div>`,
          iconSize: [78, 24],
          iconAnchor: [39, 12],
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
        const borderStyle = stale ? '2px dashed #A8A092' : '2px solid #0F766E';
        const bg = stale ? '#F3EDE0' : '#D7EFEA';
        const fg = stale ? '#7A7164' : '#0F766E';
        const icon = L.divIcon({
          className: '',
          html: `<div style="background:${bg};border:${borderStyle};color:${fg};padding:2px 6px;border-radius:999px;font-size:12px;font-weight:600;white-space:nowrap;box-shadow:0 1px 2px rgba(43,38,32,0.12);">
            V:${v.id.replace('VOL-', '')}
          </div>`,
          iconSize: [48, 22],
          iconAnchor: [24, 11],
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
          html: priorityMarkerHtml(item.priorityBand),
          iconSize: [62, 24],
          iconAnchor: [31, 12],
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
        fillOpacity: 0.45,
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
