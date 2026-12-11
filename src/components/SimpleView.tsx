import React, { useMemo, useState } from 'react';
import { CheckCircle2, Compass, Map as MapIcon, Mic, Navigation, Radio, ShieldCheck, Siren, Volume2 } from 'lucide-react';
import { useSimStore } from '../store/useSimStore';
import { NetworkMap } from './NetworkMap';
import { GpsMapsPanel } from './GpsMapsPanel';
import { AiVoiceAssistant } from './AiVoiceAssistant';
import { EmergencyMediaPanel } from './EmergencyMediaPanel';
import { OfflineSmsSender } from './OfflineSmsSender';
import { SurvivalAndMorsePanel } from './SurvivalAndMorsePanel';
import { RADIO_SPECS } from '../engine/radios';
import { LANGUAGE_OPTIONS, speakInLanguage, TRANSLATIONS, type AppLanguage } from '../i18n/translations';
import { getNearbyRescueServices, googleMapsDirectionsUrl, nodeToGps } from '../utils/gps';
import { useAutoGps } from '../utils/useAutoGps';

interface SimpleViewProps {
  lang: AppLanguage;
}

export const SimpleView: React.FC<SimpleViewProps> = ({ lang }) => {
  const t = TRANSLATIONS[lang];
  const [mapTab, setMapTab] = useState<'gmaps' | 'mesh'>('gmaps');
  const [myLocationId, setMyLocationId] = useState('A-1');
  const [peopleCount, setPeopleCount] = useState(1);
  const [listeningVoice, setListeningVoice] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);

  const { userGps } = useAutoGps();

  const speak = (text: string) => {
    const res = speakInLanguage(text, lang);
    if (res.notice) {
      setVoiceNotice(res.notice);
      setTimeout(() => setVoiceNotice(null), 4000);
    }
  };

  const nodes = useSimStore((s) => s.nodes);
  const disaster = useSimStore((s) => s.disaster);
  const metrics = useSimStore((s) => s.metrics);
  const messages = useSimStore((s) => s.messages);
  const selectedMessageId = useSimStore((s) => s.selectedMessageId);

  const setDisaster = useSimStore((s) => s.setDisaster);
  const selectNode = useSimStore((s) => s.selectNode);
  const sendMessage = useSimStore((s) => s.sendMessage);
  const addMissingPerson = useSimStore((s) => s.addMissingPerson);

  const latestMsg = messages.find((m) => m.id === selectedMessageId) ?? messages[0];
  const originNode = nodes.find((n) => n.id === myLocationId) ?? nodes[0];
  const activeGps = userGps ?? nodeToGps(originNode);

  const topRescue = useMemo(
    () => getNearbyRescueServices(nodes, originNode, userGps, 'priority_nearest').slice(0, 3),
    [nodes, originNode, userGps]
  );

  const handleSOS = (spokenText?: string) => {
    selectNode(myLocationId);
    sendMessage({
      sourceId: myLocationId,
      targetId: 'HQ-1',
      type: 'sos',
      priority: 'P0',
      content:
        spokenText ??
        `Need emergency help! ${peopleCount} person(s) at ${originNode.label}.`,
      hasPhoto: true,
      headCount: peopleCount,
      language: lang === 'ml' ? 'en' : lang,
    });
    speak(t.sosSentSpeech);
  };

  const handleImSafe = () => {
    selectNode(myLocationId);
    sendMessage({
      sourceId: myLocationId,
      targetId: 'HQ-1',
      type: 'safe_checkin',
      priority: 'P4',
      content: `I am safe at ${originNode.label} (${peopleCount} person(s)).`,
      hasPhoto: false,
      headCount: peopleCount,
    });
    addMissingPerson('Family Check-In', originNode.label, 'safe');
    speak(t.safeSentSpeech);
  };

  const handleVoiceSOS = () => {
    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: { [i: number]: { [j: number]: { transcript: string } } } }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: { [i: number]: { [j: number]: { transcript: string } } } }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
      };
    };
    const SR = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SR) {
      handleSOS('Voice SOS emergency alert triggered!');
      return;
    }
    const rec = new SR();
    rec.lang = LANGUAGE_OPTIONS.find((l) => l.code === lang)?.speechLang ?? 'en-IN';
    rec.interimResults = false;
    setListeningVoice(true);
    rec.onresult = (e) => {
      const transcript = e.results[0]?.[0]?.transcript || 'Voice SOS emergency!';
      handleSOS(transcript);
      setListeningVoice(false);
    };
    rec.onerror = () => setListeningVoice(false);
    rec.onend = () => setListeningVoice(false);
    rec.start();
  };

  return (
    <div className="space-y-4">
      {/* Friendly Status Banner */}
      <div
        className={`rounded-2xl p-4 border flex flex-wrap items-center justify-between gap-3 ${
          disaster === 'none'
            ? 'bg-emerald-950/30 border-emerald-500/40'
            : 'bg-amber-950/30 border-amber-500/40'
        }`}
      >
        <div className="flex items-center gap-3">
          <div
            className={`w-11 h-11 rounded-xl flex items-center justify-center ${
              disaster === 'none' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'
            }`}
          >
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <div className="text-sm sm:text-base font-bold text-slate-100 flex items-center gap-2">
              {disaster === 'none' ? t.statusHealthy : `${t.statusBackup} (${disaster.replace('_', ' ').toUpperCase()})`}
              <button
                type="button"
                onClick={() =>
                  speak(
                    `${disaster === 'none' ? t.statusHealthy : t.statusBackup}. ${metrics.populationCoveredPct}% ${t.peopleConnected}`
                  )
                }
                className="p-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-sky-300 cursor-pointer"
                title={t.listenBtn}
              >
                <Volume2 className="w-4 h-4" />
              </button>
            </div>
            <div className="text-xs text-slate-300">
              {metrics.populationCoveredPct}% {t.peopleConnected} · {metrics.resilienceScore}/100
            </div>
            {voiceNotice && <div className="text-[11px] text-amber-300 mt-1">{voiceNotice}</div>}
          </div>
        </div>

        {/* Simple 1-click disaster simulator */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-slate-400 mr-1">{t.testScenario}</span>
          {[
            { id: 'none', label: t.normal },
            { id: 'flood', label: t.flood },
            { id: 'grid_blackout', label: t.powerOut },
            { id: 'cyber_outage', label: t.noInternet },
          ].map((d) => (
            <button
              key={d.id}
              onClick={() => setDisaster(d.id as typeof disaster, 0.78, d.id === 'none' ? 0 : 12)}
              className={`px-3 py-1.5 rounded-lg font-semibold border cursor-pointer ${
                disaster === d.id
                  ? 'bg-sky-600 border-sky-400 text-white'
                  : 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'
              }`}
            >
              {d.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main 2-column Simple Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Big Easy Actions + Offline SMS Sender + Top 3 Nearby Rescue + Story Card */}
        <div className="lg:col-span-4 space-y-4">
          <div className="control-panel rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-100">{t.step1Where}</h2>
              <button
                type="button"
                onClick={() => speak(`${t.step1Where}. ${t.tapHelpHint}`)}
                className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 text-xs flex items-center gap-1 cursor-pointer"
              >
                <Volume2 className="w-3.5 h-3.5" /> {t.listenBtn}
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 text-xs">
              <div className="col-span-2">
                <label className="text-[11px] text-slate-400 block mb-1">{t.yourLocation}</label>
                <select
                  value={myLocationId}
                  onChange={(e) => {
                    setMyLocationId(e.target.value);
                    selectNode(e.target.value);
                  }}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2.5 text-slate-100 text-xs"
                >
                  {nodes
                    .filter((n) => n.kind === 'civilian_phone' || n.kind === 'shelter' || n.kind === 'hospital')
                    .map((n) => (
                      <option key={n.id} value={n.id}>
                        {n.label}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="text-[11px] text-slate-400 block mb-1">{t.peopleCount}</label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={peopleCount}
                  onChange={(e) => setPeopleCount(Math.max(1, Number(e.target.value)))}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2.5 text-slate-100 text-xs"
                />
              </div>
            </div>

            <h2 className="text-sm font-bold text-slate-100 pt-1">{t.step2Action}</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                onClick={() => handleSOS()}
                className="py-4 px-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-rose-950/50 cursor-pointer"
              >
                <Siren className="w-6 h-6 shrink-0" />
                <span>{t.sendSosBtn}</span>
              </button>
              <button
                onClick={handleImSafe}
                className="py-4 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-emerald-950/50 cursor-pointer"
              >
                <CheckCircle2 className="w-6 h-6 shrink-0" />
                <span>{t.imSafeBtn}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={handleVoiceSOS}
              className={`w-full py-3 rounded-xl border font-bold text-xs flex items-center justify-center gap-2 cursor-pointer ${
                listeningVoice
                  ? 'bg-rose-500/30 border-rose-400 text-rose-100 animate-pulse'
                  : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-sky-300'
              }`}
            >
              <Mic className="w-4 h-4" />
              {listeningVoice ? t.listeningSpeakNow : `🎙️ ${t.voiceSosBtn}`}
            </button>
          </div>

          {/* Offline SMS SOS Sender */}
          <OfflineSmsSender
            lang={lang}
            originNodeId={myLocationId}
            originLabel={originNode.label}
            activeGps={activeGps}
            peopleCount={peopleCount}
          />

          {/* Quick Top-3 Priority Nearby Rescue Cards */}
          <div className="control-panel rounded-2xl p-4 space-y-2.5">
            <div className="text-xs font-bold uppercase tracking-wider text-emerald-300">
              🚑 {t.nearbyRescueTitle}
            </div>
            <div className="space-y-2">
              {topRescue.map((svc) => (
                <div
                  key={svc.node.id}
                  className="flex items-center justify-between gap-2 bg-slate-900/90 border border-slate-800 rounded-xl p-2.5 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-lg">{svc.emoji}</span>
                    <div className="min-w-0">
                      <div className="font-bold text-slate-100 truncate">{svc.node.label}</div>
                      <div className="text-[11px] text-slate-400">
                        <span className="text-rose-300 font-semibold">{svc.priorityBadge}</span> · {svc.distanceKm}{' '}
                        {t.awayKm}
                      </div>
                    </div>
                  </div>
                  <a
                    href={googleMapsDirectionsUrl(activeGps, svc.gps)}
                    target="_blank"
                    rel="noreferrer"
                    className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center gap-1 shrink-0"
                  >
                    <Navigation className="w-3.5 h-3.5" />
                    {t.directions}
                  </a>
                </div>
              ))}
            </div>
          </div>

          {/* Plain-English Story Card */}
          <div className="control-panel rounded-2xl p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-sky-300">
                <Radio className="w-4 h-4" />
                {t.whatHappened}
              </div>
              {latestMsg && (
                <button
                  type="button"
                  onClick={() => speak(latestMsg.explanation.summary)}
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 cursor-pointer"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            {!latestMsg ? (
              <p className="text-xs text-slate-400 leading-relaxed">{t.tapHelpHint}</p>
            ) : (
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between bg-slate-900/90 rounded-lg px-3 py-2 border border-slate-700">
                  <span className="font-semibold text-slate-100">{RADIO_SPECS[latestMsg.channel].label}</span>
                  <span
                    className={`px-2 py-0.5 rounded font-bold uppercase text-[10px] ${
                      latestMsg.state === 'delivered' || latestMsg.state === 'acknowledged'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-sky-500/20 text-sky-300'
                    }`}
                  >
                    {latestMsg.state.replace('_', ' ')}
                  </span>
                </div>
                <p className="text-slate-200 leading-relaxed">{latestMsg.explanation.summary}</p>
                <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg px-3 py-2 text-amber-200">
                  {latestMsg.adaptation.summary}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right: Maps + AI Voice Assistant + Video/Photo + Survival Guide & Morse */}
        <div className="lg:col-span-8 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setMapTab('gmaps')}
              className={`px-4 py-2.5 rounded-xl text-xs font-bold border flex items-center gap-1.5 cursor-pointer ${
                mapTab === 'gmaps'
                  ? 'bg-emerald-600 border-emerald-400 text-white'
                  : 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'
              }`}
            >
              <Compass className="w-4 h-4" />
              {t.gmapsTab}
            </button>
            <button
              onClick={() => setMapTab('mesh')}
              className={`px-4 py-2.5 rounded-xl text-xs font-bold border flex items-center gap-1.5 cursor-pointer ${
                mapTab === 'mesh'
                  ? 'bg-sky-600 border-sky-400 text-white'
                  : 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'
              }`}
            >
              <MapIcon className="w-4 h-4" />
              {t.meshMapTab}
            </button>
          </div>

          {mapTab === 'gmaps' ? (
            <GpsMapsPanel lang={lang} />
          ) : (
            <div className="h-[540px]">
              <NetworkMap deployKind={null} onDeployed={() => {}} />
            </div>
          )}

          {/* AI Voice Assistant (answers questions, speaks locations & auto-calls nearest rescue) */}
          <AiVoiceAssistant
            lang={lang}
            originNodeId={myLocationId}
            peopleCount={peopleCount}
            userGps={userGps}
          />

          {/* Live Video Call & Photo Capture */}
          <EmergencyMediaPanel lang={lang} originNodeId={myLocationId} peopleCount={peopleCount} />

          {/* Disaster Survival Guide & 1-Tap Morse SOS */}
          <SurvivalAndMorsePanel lang={lang} />
        </div>
      </div>
    </div>
  );
};
