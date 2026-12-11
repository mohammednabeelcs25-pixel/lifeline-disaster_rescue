import React, { useState } from 'react';
import { Compass, Navigation, Volume2, WifiOff } from 'lucide-react';
import { formatGps, googleMapsDirectionsUrl, type GpsCoords, type RescueServiceItem } from '../utils/gps';
import type { RealRescuePlace } from '../utils/overpass';
import { speakInLanguage, TRANSLATIONS, type AppLanguage } from '../i18n/translations';

interface OfflineRescueMapProps {
  originGps: GpsCoords;
  services: RescueServiceItem[];
  realPlaces: RealRescuePlace[];
  lang: AppLanguage;
  onSelectService?: (svc: RescueServiceItem) => void;
}

function computeBearingDeg(from: GpsCoords, to: GpsCoords): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const toDeg = (r: number) => (r * 180) / Math.PI;
  const dLng = toRad(to.lng - from.lng);
  const lat1 = toRad(from.lat);
  const lat2 = toRad(to.lat);
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return (Math.round(toDeg(Math.atan2(y, x))) + 360) % 360;
}

function bearingToCompass(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round(deg / 45) % 8];
}

/**
 * 100% offline interactive SVG GPS radar/vector map.
 * Plots the user's GPS at center and renders all nearby rescue departments & cached OSM places
 * at their true compass bearing and scaled distance, with offline turn-by-turn bearing guidance.
 */
export const OfflineRescueMap: React.FC<OfflineRescueMapProps> = ({
  originGps,
  services,
  realPlaces,
  lang,
  onSelectService,
}) => {
  const t = TRANSLATIONS[lang];
  const [selectedId, setSelectedId] = useState<string | null>(services[0]?.node.id ?? null);

  // Combine simulated/anchored rescue services + any cached real Overpass places
  const pins = [
    ...realPlaces.slice(0, 8).map((p) => ({
      id: p.id,
      label: p.name,
      emoji: p.emoji,
      badge: p.priorityBadge,
      gps: p.gps,
      distanceKm: p.distanceKm,
      etaMin: p.etaMinutes,
      isReal: true,
      rawService: undefined as RescueServiceItem | undefined,
    })),
    ...services.slice(0, 10).map((s) => ({
      id: s.node.id,
      label: s.node.label,
      emoji: s.emoji,
      badge: s.priorityBadge,
      gps: s.gps,
      distanceKm: s.distanceKm,
      etaMin: s.etaMinutes,
      isReal: false,
      rawService: s,
    })),
  ];

  const maxDist = Math.max(8, ...pins.map((p) => p.distanceKm));
  const cx = 300;
  const cy = 190;
  const maxR = 155;

  const project = (gps: GpsCoords, distKm: number) => {
    const bearing = computeBearingDeg(originGps, gps);
    const rad = ((bearing - 90) * Math.PI) / 180;
    const r = Math.max(24, Math.min(maxR, (distKm / maxDist) * maxR));
    return {
      x: cx + r * Math.cos(rad),
      y: cy + r * Math.sin(rad),
      bearing,
      compass: bearingToCompass(bearing),
    };
  };

  const activePin = pins.find((p) => p.id === selectedId) ?? pins[0];
  const activeProj = activePin ? project(activePin.gps, activePin.distanceKm) : null;

  return (
    <div className="w-full h-full flex flex-col bg-[#060b14] rounded-xl overflow-hidden border border-slate-700">
      <div className="px-3 py-2 bg-slate-900/90 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-1.5 text-amber-300 font-bold">
          <WifiOff className="w-3.5 h-3.5" />
          {t.offlineVectorTitle}
        </div>
        <span className="font-mono text-sky-300">{formatGps(originGps)}</span>
      </div>

      <div className="relative flex-1 min-h-[260px]">
        <svg viewBox="0 0 600 380" className="w-full h-full">
          {/* Distance rings */}
          {[0.33, 0.66, 1].map((frac, idx) => (
            <g key={idx}>
              <circle
                cx={cx}
                cy={cy}
                r={maxR * frac}
                fill="none"
                stroke="#1e293b"
                strokeWidth="1.2"
                strokeDasharray="4 4"
              />
              <text x={cx + 6} y={cy - maxR * frac + 12} fill="#64748b" fontSize="9.5" fontFamily="monospace">
                {(maxDist * frac).toFixed(1)} km
              </text>
            </g>
          ))}

          {/* Compass axes */}
          <line x1={cx} y1={20} x2={cx} y2={360} stroke="#1e293b" strokeWidth="1" />
          <line x1={60} y1={cy} x2={540} y2={cy} stroke="#1e293b" strokeWidth="1" />
          <text x={cx} y={16} textAnchor="middle" fill="#94a3b8" fontSize="11" fontWeight="700">
            N
          </text>
          <text x={cx} y={374} textAnchor="middle" fill="#94a3b8" fontSize="11" fontWeight="700">
            S
          </text>
          <text x={552} y={cy + 4} textAnchor="middle" fill="#94a3b8" fontSize="11" fontWeight="700">
            E
          </text>
          <text x={48} y={cy + 4} textAnchor="middle" fill="#94a3b8" fontSize="11" fontWeight="700">
            W
          </text>

          {/* Route line to selected pin */}
          {activePin && activeProj && (
            <line
              x1={cx}
              y1={cy}
              x2={activeProj.x}
              y2={activeProj.y}
              stroke="#10b981"
              strokeWidth="2.5"
              strokeDasharray="6 4"
            />
          )}

          {/* User GPS center */}
          <circle cx={cx} cy={cy} r="14" fill="#38bdf8" fillOpacity="0.2" />
          <circle cx={cx} cy={cy} r="6.5" fill="#38bdf8" stroke="#ffffff" strokeWidth="2" />
          <text x={cx} y={cy + 22} textAnchor="middle" fill="#7dd3fc" fontSize="10" fontWeight="700">
            YOU
          </text>

          {/* Rescue pins */}
          {pins.map((pin) => {
            const p = project(pin.gps, pin.distanceKm);
            const isSel = activePin?.id === pin.id;
            return (
              <g
                key={pin.id}
                transform={`translate(${p.x}, ${p.y})`}
                onClick={() => {
                  setSelectedId(pin.id);
                  if (pin.rawService && onSelectService) onSelectService(pin.rawService);
                }}
                className="cursor-pointer"
              >
                {isSel && <circle r="16" fill="none" stroke="#10b981" strokeWidth="2" />}
                <circle r="11" fill="#0f172a" stroke={pin.isReal ? '#34d399' : '#f59e0b'} strokeWidth="1.8" />
                <text textAnchor="middle" dy="0.35em" fontSize="11">
                  {pin.emoji}
                </text>
                <text y="20" textAnchor="middle" fill="#e2e8f0" fontSize="9" fontWeight="600">
                  {pin.label.slice(0, 14)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Offline Turn-by-Turn Bearing Bar */}
      {activePin && activeProj && (
        <div className="px-3 py-2 bg-slate-900/95 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <Compass className="w-4 h-4 text-emerald-400 shrink-0" />
            <div className="truncate">
              <span className="font-bold text-slate-100">
                {activePin.emoji} {activePin.label}
              </span>
              <span className="text-emerald-300 ml-2 font-semibold">
                Head {activeProj.compass} ({activeProj.bearing}°) · {activePin.distanceKm} km (~{activePin.etaMin} min)
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                speakInLanguage(
                  `Head ${activeProj.compass}, ${activePin.distanceKm} kilometers to ${activePin.label}.`,
                  lang
                )
              }
              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 font-semibold flex items-center gap-1 cursor-pointer"
            >
              <Volume2 className="w-3.5 h-3.5" /> {t.speakRoute}
            </button>
            <a
              href={googleMapsDirectionsUrl(originGps, activePin.gps)}
              target="_blank"
              rel="noreferrer"
              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold flex items-center gap-1"
            >
              <Navigation className="w-3.5 h-3.5" /> {t.openMapsBtn}
            </a>
          </div>
        </div>
      )}
    </div>
  );
};
