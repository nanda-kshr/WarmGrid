import { useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { Assignment, Hub, Shelter } from "../types";

interface Props {
  hubs: Hub[];
  shelters: Shelter[];
  assignments: Assignment[];
}

const REGION = import.meta.env.VITE_AWS_REGION || "ap-southeast-2";
const MAP_NAME = import.meta.env.VITE_LOCATION_MAP_NAME || "";
const API_KEY = import.meta.env.VITE_LOCATION_API_KEY || "";

// Bounding box around Delhi-NCR for deterministic SVG projection fallback
const MIN_LAT = 28.50;
const MAX_LAT = 28.88;
const MIN_LON = 77.01;
const MAX_LON = 77.35;

function project(lat: number, lon: number) {
  const x = ((lon - MIN_LON) / (MAX_LON - MIN_LON)) * 560 + 20;
  const y = ((MAX_LAT - lat) / (MAX_LAT - MIN_LAT)) * 320 + 20;
  return { x, y };
}

function urgencyColor(urgency: string): string {
  if (urgency === "CRITICAL") return "#dc2626";
  if (urgency === "HIGH") return "#d97706";
  return "#475569";
}

export function DelhiMap({ hubs, shelters, assignments }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const hasAwsMap = Boolean(MAP_NAME && API_KEY);

  useEffect(() => {
    if (!hasAwsMap || !containerRef.current || mapRef.current) return;

    const styleUrl = `https://maps.geo.${REGION}.amazonaws.com/maps/v0/maps/${MAP_NAME}/style-descriptor?key=${API_KEY}`;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: styleUrl,
      center: [77.19, 28.67],
      zoom: 10.1,
    });
    map.addControl(new maplibregl.NavigationControl(), "top-right");
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, [hasAwsMap]);

  useEffect(() => {
    const map = mapRef.current;
    if (!hasAwsMap || !map) return;

    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    hubs.forEach((h) => {
      const el = document.createElement("div");
      el.className = "map-pin map-pin-hub";
      el.textContent = `${h.hub_id.replace("HUB-", "")} (${h.available})`;
      const marker = new maplibregl.Marker({ element: el })
        .setLngLat([Number(h.lon), Number(h.lat)])
        .setPopup(new maplibregl.Popup().setText(`${h.name}: ${h.available}/${h.total_received} avail`))
        .addTo(map);
      markersRef.current.push(marker);
    });

    shelters.forEach((s) => {
      const el = document.createElement("div");
      el.className = `map-pin map-pin-shelter map-pin-${s.urgency.toLowerCase()}`;
      el.textContent = `${s.shelter_id.replace("SH-", "")} (${s.demand_unmet})`;
      const marker = new maplibregl.Marker({ element: el })
        .setLngLat([Number(s.lon), Number(s.lat)])
        .setPopup(new maplibregl.Popup().setText(`${s.name} [${s.urgency}] — Unmet: ${s.demand_unmet}`))
        .addTo(map);
      markersRef.current.push(marker);
    });

    const updateRoutes = () => {
      const hubById = new Map(hubs.map((h) => [h.hub_id, h]));
      const shelterById = new Map(shelters.map((s) => [s.shelter_id, s]));
      const features = assignments
        .filter((a) => a.status === "RESERVED" || a.status === "IN_TRANSIT")
        .map((a) => {
          const h = hubById.get(a.hub_id);
          const s = shelterById.get(a.shelter_id);
          if (!h || !s) return null;
          return {
            type: "Feature" as const,
            properties: { status: a.status },
            geometry: {
              type: "LineString" as const,
              coordinates: [
                [Number(h.lon), Number(h.lat)],
                [Number(s.lon), Number(s.lat)],
              ],
            },
          };
        })
        .filter((f): f is NonNullable<typeof f> => f !== null);

      const fc = { type: "FeatureCollection" as const, features };
      const existing = map.getSource("active-routes") as maplibregl.GeoJSONSource | undefined;
      if (existing) {
        existing.setData(fc);
      } else {
        map.addSource("active-routes", { type: "geojson", data: fc });
        map.addLayer({
          id: "active-routes-line",
          type: "line",
          source: "active-routes",
          paint: {
            "line-color": ["match", ["get", "status"], "IN_TRANSIT", "#059669", "#2563eb"],
            "line-width": 3,
            "line-dasharray": [2, 1],
          },
        });
      }
    };

    if (map.isStyleLoaded()) {
      updateRoutes();
    } else {
      map.once("load", updateRoutes);
    }
  }, [hasAwsMap, hubs, shelters, assignments]);

  const hubById = new Map(hubs.map((h) => [h.hub_id, h]));
  const shelterById = new Map(shelters.map((s) => [s.shelter_id, s]));
  const activeLines = assignments.filter((a) => a.status === "RESERVED" || a.status === "IN_TRANSIT");

  return (
    <div className="panel">
      <div className="panel-header">
        <h2>Delhi-NCR Shelter &amp; Dispatch Map</h2>
        <span className="badge badge-aws">
          {hasAwsMap ? `Amazon Location Service (${REGION})` : "Geo-Projection Grid (Local Mode)"}
        </span>
      </div>

      {hasAwsMap ? (
        <div ref={containerRef} className="map-canvas" aria-label="Amazon Location Delhi Map" />
      ) : (
        <svg viewBox="0 0 600 360" className="svg-map" role="img" aria-label="Delhi-NCR Shelter Map">
          <rect x="0" y="0" width="600" height="360" fill="#0f172a" rx="8" />
          <text x="16" y="24" fill="#94a3b8" fontSize="11">
            Delhi-NCR Coordinates (Simulated demand on DUSIB locations)
          </text>

          {activeLines.map((a) => {
            const h = hubById.get(a.hub_id);
            const s = shelterById.get(a.shelter_id);
            if (!h || !s) return null;
            const p1 = project(Number(h.lat), Number(h.lon));
            const p2 = project(Number(s.lat), Number(s.lon));
            return (
              <line
                key={a.assignment_id}
                x1={p1.x}
                y1={p1.y}
                x2={p2.x}
                y2={p2.y}
                stroke={a.status === "IN_TRANSIT" ? "#10b981" : "#38bdf8"}
                strokeWidth="2.5"
                strokeDasharray={a.status === "RESERVED" ? "5,4" : undefined}
              />
            );
          })}

          {hubs.map((h) => {
            const p = project(Number(h.lat), Number(h.lon));
            return (
              <g key={h.hub_id} transform={`translate(${p.x}, ${p.y})`}>
                <rect x="-8" y="-8" width="16" height="16" fill="#2563eb" stroke="#fff" strokeWidth="1.5" rx="3" />
                <text x="12" y="4" fill="#e2e8f0" fontSize="10" fontWeight="600">
                  {h.hub_id} ({h.available})
                </text>
              </g>
            );
          })}

          {shelters.map((s) => {
            const p = project(Number(s.lat), Number(s.lon));
            return (
              <g key={s.shelter_id} transform={`translate(${p.x}, ${p.y})`}>
                <circle r="7" fill={urgencyColor(s.urgency)} stroke="#fff" strokeWidth="1.5" />
                <text x="10" y="4" fill="#cbd5e1" fontSize="10">
                  {s.shelter_id} ({s.demand_unmet})
                </text>
              </g>
            );
          })}
        </svg>
      )}

      <div className="map-legend">
        <span><i className="dot dot-hub" /> Hub (Avail)</span>
        <span><i className="dot dot-critical" /> Critical Shelter</span>
        <span><i className="dot dot-high" /> High</span>
        <span><i className="dot dot-medium" /> Medium</span>
        <span><i className="line-transit" /> In Transit</span>
        <span><i className="line-reserved" /> Reserved Lease</span>
      </div>
    </div>
  );
}
