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

function chatBubblePinHtml(bg: string, stroke: string, innerSvg: string, dashed = false): string {
  const dashAttr = dashed ? ' stroke-dasharray="3 2"' : '';
  return `<div style="width:34px;height:40px;display:flex;align-items:center;justify-content:center;filter:drop-shadow(0 2px 3px rgba(43,38,32,0.28));cursor:pointer;">
    <svg width="34" height="40" viewBox="0 0 34 40" xmlns="http://www.w3.org/2000/svg">
      <path d="M17 38 L12 28 H8 A6 6 0 0 1 2 22 V8 A6 6 0 0 1 8 2 H26 A6 6 0 0 1 32 8 V22 A6 6 0 0 1 26 28 H22 Z" fill="${bg}" stroke="${stroke}" stroke-width="2"${dashAttr} stroke-linejoin="round"/>
      <g transform="translate(9, 7)">
        ${innerSvg}
      </g>
    </svg>
  </div>`;
}

function reportPinHtml(band: string): string {
  const color = MARKER_COLORS[band] || '#2563EB';
  const excl = `<path d="M8 2v7" stroke="#FFFDF8" stroke-width="2.5" stroke-linecap="round"/><circle cx="8" cy="12.5" r="1.4" fill="#FFFDF8"/>`;
  return chatBubblePinHtml(color, '#FFFDF8', excl);
}

function shelterPinHtml(isAnimal: boolean): string {
  const inner = isAnimal
    ? `<circle cx="4.5" cy="5.5" r="1.5" fill="#0F766E"/><circle cx="8" cy="4" r="1.5" fill="#0F766E"/><circle cx="11.5" cy="5.5" r="1.5" fill="#0F766E"/><path d="M8 7.5c-2.5 0-4.2 1.7-4.2 3.5 0 1 .8 1.8 1.8 1.8h4.8c1 0 1.8-.8 1.8-1.8 0-1.8-1.7-3.5-4.2-3.5z" fill="#0F766E"/>`
    : `<path d="M2 7.5L8 2.5l6 5" fill="none" stroke="#0F766E" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M3.5 7v6.5h9V7" fill="none" stroke="#0F766E" stroke-width="2" stroke-linejoin="round"/>`;
  return chatBubblePinHtml('#FFFDF8', '#0F766E', inner);
}

function volunteerPinHtml(stale: boolean): string {
  const bg = stale ? '#F3EDE0' : '#D7EFEA';
  const stroke = stale ? '#A8A092' : '#0F766E';
  const fg = stale ? '#7A7164' : '#0F766E';
  const person = `<circle cx="8" cy="4.5" r="2.6" fill="none" stroke="${fg}" stroke-width="2"/><path d="M3 13.5a5 5 0 0 1 10 0" fill="none" stroke="${fg}" stroke-width="2" stroke-linecap="round"/>`;
  return chatBubblePinHtml(bg, stroke, person, stale);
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
      zoomControl: false,
    });
    L.control.zoom({ position: 'bottomright' }).addTo(map);
    // Clean routes-only basemap with no building clutter (no API key required)
    L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
      {
        attribution: 'Tiles &copy; Esri &mdash; Esri, DeLorme, NAVTEQ',
        maxZoom: 16,
      }
    ).addTo(map);
    L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
      {
        maxZoom: 16,
      }
    ).addTo(map);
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
          html: shelterPinHtml(s.shelterType === 'ANIMAL'),
          iconSize: [34, 40],
          iconAnchor: [17, 38],
          popupAnchor: [0, -34],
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
          html: volunteerPinHtml(Boolean(v.isStale)),
          iconSize: [34, 40],
          iconAnchor: [17, 38],
          popupAnchor: [0, -34],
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
          html: reportPinHtml(item.priorityBand),
          iconSize: [34, 40],
          iconAnchor: [17, 38],
          popupAnchor: [0, -34],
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
        radius: 8,
        color: '#0F766E',
        fillColor: '#0F766E',
        fillOpacity: 0.35,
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
