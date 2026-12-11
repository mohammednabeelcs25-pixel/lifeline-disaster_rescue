import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Compass,
  Copy,
  ExternalLink,
  LocateFixed,
  Navigation,
  Volume2,
  WifiOff,
} from 'lucide-react';
import { useSimStore } from '../store/useSimStore';
import {
  formatGps,
  getNearbyRescueServices,
  googleMapsDirectionsUrl,
  googleMapsEmbedUrl,
  googleMapsNearbySearchUrl,
  googleMapsOpenUrl,
  nodeToGps,
  type GpsCoords,
} from '../utils/gps';
import { fetchRealRescuePlaces, loadCachedRealPlaces, type RealRescuePlace } from '../utils/overpass';
import { useAutoGps } from '../utils/useAutoGps';
import { speakInLanguage, TRANSLATIONS, type AppLanguage } from '../i18n/translations';
import { OfflineRescueMap } from './OfflineRescueMap';

interface GpsMapsPanelProps {
  lang?: AppLanguage;
}

export const GpsMapsPanel: React.FC<GpsMapsPanelProps> = ({ lang = 'en' }) => {
  const t = TRANSLATIONS[lang];
  const nodes = useSimStore((s) => s.nodes);
  const selectedNodeId = useSimStore((s) => s.selectedNodeId);
  const selectNode = useSimStore((s) => s.selectNode);

  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const { userGps, gpsSource, locating, gpsError, refreshGps, resetToSimulated } = useAutoGps();
  const [mapFocusCoords, setMapFocusCoords] = useState<GpsCoords | null>(null);
  const [sortMode, setSortMode] = useState<'priority_nearest' | 'nearest'>('priority_nearest');
  const [copied, setCopied] = useState(false);

  const [realPlaces, setRealPlaces] = useState<RealRescuePlace[]>([]);
  const [loadingPlaces, setLoadingPlaces] = useState(false);
  const [placesFromCache, setPlacesFromCache] = useState(false);
  const [forceOfflineMap, setForceOfflineMap] = useState(false);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Automatically load cached or live Overpass places whenever userGps is detected
  useEffect(() => {
    if (!userGps) return;
    let cancelled = false;
    const cached = loadCachedRealPlaces(userGps);
    if (cached.length > 0) {
      setRealPlaces(cached);
      setPlacesFromCache(true);
    }
    if (isOnline) {
      setLoadingPlaces(true);
      fetchRealRescuePlaces(userGps).then((res) => {
        if (cancelled) return;
        setRealPlaces(res.places);
        setPlacesFromCache(res.fromCache);
        setLoadingPlaces(false);
      });
    }
    return () => {
      cancelled = true;
    };
  }, [userGps, isOnline]);

  const originNode = nodes.find((n) => n.id === selectedNodeId) ?? nodes.find((n) => n.id === 'A-1') ?? nodes[0];
  const originGps = userGps ?? nodeToGps(originNode);
  const displayMapCoords = mapFocusCoords ?? originGps;

  const rescueServices = useMemo(
    () => getNearbyRescueServices(nodes, originNode, userGps, sortMode),
    [nodes, originNode, userGps, sortMode]
  );

  const handleCopy = () => {
    navigator.clipboard?.writeText(`${originGps.lat}, ${originGps.lng}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const tierStyle = (tier: 1 | 2 | 3 | 4) => {
    if (tier === 1) return 'bg-rose-500/20 text-rose-300 border-rose-500/40';
    if (tier === 2) return 'bg-orange-500/20 text-orange-300 border-orange-500/40';
    if (tier === 3) return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
    return 'bg-sky-500/20 text-sky-300 border-sky-500/40';
  };

  const gpsLabel =
    gpsSource === 'live'
      ? `📍 ${t.gpsDetectedLive}`
      : gpsSource === 'cached'
        ? `📍 ${t.gpsCachedOffline}`
        : `📍 ${t.gpsSimulated}: ${originNode.label}`;

  return (
    <div className="control-panel rounded-2xl p-3.5 sm:p-4 space-y-3 text-xs">
      {/* Header + Live GPS button */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Compass className="w-5 h-5 text-emerald-400" />
          <h2 className="text-sm font-bold text-slate-100">{t.nearbyRescueTitle}</h2>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={refreshGps}
            disabled={locating}
            className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <LocateFixed className="w-4 h-4" />
            {locating ? '...' : t.useMyGps}
          </button>
          {userGps && (
            <button
              onClick={() => {
                resetToSimulated();
                setMapFocusCoords(null);
                setRealPlaces([]);
              }}
              className="px-2.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
            >
              {t.resetGps}
            </button>
          )}
        </div>
      </div>

      {!isOnline && (
        <div className="text-[11px] bg-amber-500/15 border border-amber-500/40 rounded-lg px-3 py-2 text-amber-200 flex items-center gap-2">
          <WifiOff className="w-4 h-4 shrink-0 text-amber-400" />
          <span>{t.offlineModeBanner}</span>
        </div>
      )}

      {gpsError && (
        <div className="text-[11px] bg-amber-500/10 border border-amber-500/30 rounded-lg px-2.5 py-1.5 text-amber-200">
          {gpsError}
        </div>
      )}

      {/* Current GPS bar + Real Google Maps quick search */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-2.5 flex items-center justify-between gap-2">
          <div>
            <div className="text-[11px] text-slate-400">{gpsLabel}</div>
            <div className="font-mono text-sm font-bold text-sky-300">{formatGps(originGps)}</div>
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={handleCopy}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center gap-1 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? t.copiedBtn : t.copyBtn}
            </button>
            <a
              href={googleMapsOpenUrl(originGps)}
              target="_blank"
              rel="noreferrer"
              className="px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-semibold flex items-center gap-1"
            >
              <ExternalLink className="w-3.5 h-3.5" /> {t.openMapsBtn}
            </a>
          </div>
        </div>

        {/* Real-world Google Maps 1-tap search */}
        <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-2.5 space-y-1.5">
          <div className="text-[11px] text-slate-400 font-semibold">{t.realMapsSearch}</div>
          <div className="flex flex-wrap gap-1.5">
            <a
              href={googleMapsNearbySearchUrl(originGps, 'hospital emergency')}
              target="_blank"
              rel="noreferrer"
              className="px-2.5 py-1.5 rounded-lg bg-rose-600/20 hover:bg-rose-600/35 border border-rose-500/40 text-rose-200 font-semibold"
            >
              🏥 {t.realHospitals}
            </a>
            <a
              href={googleMapsNearbySearchUrl(originGps, 'police station')}
              target="_blank"
              rel="noreferrer"
              className="px-2.5 py-1.5 rounded-lg bg-sky-600/20 hover:bg-sky-600/35 border border-sky-500/40 text-sky-200 font-semibold"
            >
              🚓 {t.realPolice}
            </a>
            <a
              href={googleMapsNearbySearchUrl(originGps, 'fire station')}
              target="_blank"
              rel="noreferrer"
              className="px-2.5 py-1.5 rounded-lg bg-amber-600/20 hover:bg-amber-600/35 border border-amber-500/40 text-amber-200 font-semibold"
            >
              🚒 {t.realFire}
            </a>
          </div>
        </div>
      </div>

      {/* Real OpenStreetMap Overpass Results */}
      {(loadingPlaces || realPlaces.length > 0) && (
        <div className="bg-emerald-950/20 border border-emerald-500/30 rounded-xl p-2.5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-bold text-emerald-300">
              🌍 {t.realHospitals} / {t.realPolice} / {t.realFire} (OpenStreetMap)
            </span>
            {placesFromCache && <span className="text-[10px] text-amber-300">{t.gpsCachedOffline}</span>}
          </div>
          {loadingPlaces ? (
            <div className="text-slate-400">...</div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-40 overflow-y-auto pr-1">
              {realPlaces.map((p) => (
                <div
                  key={p.id}
                  onClick={() => setMapFocusCoords(p.gps)}
                  className="p-2 rounded-lg bg-slate-900/90 border border-slate-700/80 flex items-center justify-between gap-2 cursor-pointer hover:border-emerald-400"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-slate-100 truncate">
                      {p.emoji} {p.name}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      <span className="text-rose-300 font-semibold">{p.priorityBadge}</span> · {p.distanceKm}{' '}
                      {t.awayKm}
                    </div>
                  </div>
                  <a
                    href={googleMapsDirectionsUrl(originGps, p.gps)}
                    target="_blank"
                    rel="noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-bold shrink-0"
                  >
                    <Navigation className="w-3 h-3" />
                  </a>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Priority Sort Controls + Nearby Rescue List + Embedded Google Map / Offline Vector Map */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        <div className="lg:col-span-5 space-y-2">
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setSortMode('priority_nearest')}
              className={`flex-1 py-1.5 px-2 rounded-lg font-semibold border cursor-pointer ${
                sortMode === 'priority_nearest'
                  ? 'bg-sky-600 border-sky-400 text-white'
                  : 'bg-slate-900 border-slate-700 text-slate-300'
              }`}
            >
              {t.priorityFirst}
            </button>
            <button
              onClick={() => setSortMode('nearest')}
              className={`flex-1 py-1.5 px-2 rounded-lg font-semibold border cursor-pointer ${
                sortMode === 'nearest'
                  ? 'bg-sky-600 border-sky-400 text-white'
                  : 'bg-slate-900 border-slate-700 text-slate-300'
              }`}
            >
              {t.nearestFirst}
            </button>
          </div>

          <div className="max-h-[340px] overflow-y-auto space-y-2 pr-1">
            {rescueServices.map((svc) => (
              <div
                key={svc.node.id}
                onClick={() => {
                  selectNode(svc.node.id);
                  setMapFocusCoords(svc.gps);
                  speakInLanguage(`${svc.node.label}, ${svc.distanceKm} ${t.awayKm}`, lang);
                }}
                className={`p-2.5 rounded-xl border transition-colors cursor-pointer ${
                  svc.operational
                    ? 'bg-slate-900/90 border-slate-700/80 hover:border-sky-500/60'
                    : 'bg-slate-950/80 border-rose-900/50 opacity-60'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-lg" aria-hidden="true">
                      {svc.emoji}
                    </span>
                    <div className="min-w-0">
                      <div className="font-bold text-slate-100 truncate">{svc.node.label}</div>
                      <div className="text-[11px] text-slate-400">
                        {svc.categoryLabel} ·{' '}
                        <span className="text-emerald-300 font-semibold">
                          {svc.distanceKm} {t.awayKm}
                        </span>{' '}
                        ({svc.etaMinutes} {t.etaMin})
                      </div>
                    </div>
                  </div>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold border shrink-0 ${tierStyle(svc.priorityTier)}`}
                  >
                    {svc.priorityBadge}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 mt-2 pt-1.5 border-t border-slate-800/80">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      speakInLanguage(
                        `${svc.node.label}, ${svc.distanceKm} ${t.awayKm}, ${svc.priorityBadge}`,
                        lang
                      );
                    }}
                    className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center gap-1 cursor-pointer"
                  >
                    <Volume2 className="w-3.5 h-3.5 text-sky-400" />
                    {t.listenBtn}
                  </button>

                  <a
                    href={googleMapsDirectionsUrl(originGps, svc.gps)}
                    target="_blank"
                    rel="noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center gap-1"
                  >
                    <Navigation className="w-3.5 h-3.5" />
                    {t.directions}
                  </a>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right: Embedded Google Maps or 100% Offline Vector Map */}
        <div className="lg:col-span-7 flex flex-col gap-2">
          <div className="flex items-center justify-end gap-1.5">
            <button
              onClick={() => setForceOfflineMap(false)}
              disabled={!isOnline}
              className={`px-2.5 py-1 rounded-lg font-semibold border cursor-pointer disabled:opacity-40 ${
                isOnline && !forceOfflineMap
                  ? 'bg-sky-600 border-sky-400 text-white'
                  : 'bg-slate-900 border-slate-700 text-slate-300'
              }`}
            >
              {t.googleMapsOnline}
            </button>
            <button
              onClick={() => setForceOfflineMap(true)}
              className={`px-2.5 py-1 rounded-lg font-semibold border cursor-pointer ${
                !isOnline || forceOfflineMap
                  ? 'bg-amber-600 border-amber-400 text-white'
                  : 'bg-slate-900 border-slate-700 text-slate-300'
              }`}
            >
              {t.offlineVectorMap}
            </button>
          </div>

          <div className="h-[360px] rounded-xl overflow-hidden border border-slate-700 bg-slate-950">
            {isOnline && !forceOfflineMap ? (
              <iframe
                title="Google Maps Rescue & Directions"
                src={googleMapsEmbedUrl(displayMapCoords, 13)}
                className="w-full h-full border-0"
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
                allowFullScreen
              />
            ) : (
              <OfflineRescueMap
                originGps={originGps}
                services={rescueServices}
                realPlaces={realPlaces}
                lang={lang}
                onSelectService={(svc) => {
                  selectNode(svc.node.id);
                  setMapFocusCoords(svc.gps);
                }}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
