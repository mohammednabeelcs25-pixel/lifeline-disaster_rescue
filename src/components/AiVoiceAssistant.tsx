import React, { useEffect, useMemo, useState } from 'react';
import { Bot, Mic, PhoneCall, PhoneOff, Send, Volume2 } from 'lucide-react';
import { useSimStore } from '../store/useSimStore';
import { answerEmergencyQuery, buildEmergencyCallBriefing } from '../engine/aiAssistant';
import { getNearbyRescueServices, nodeToGps, type GpsCoords, type RescueServiceItem } from '../utils/gps';
import { LANGUAGE_OPTIONS, speakInLanguage, TRANSLATIONS, type AppLanguage } from '../i18n/translations';

interface AiVoiceAssistantProps {
  lang: AppLanguage;
  originNodeId: string;
  peopleCount: number;
  userGps?: GpsCoords | null;
}

export const AiVoiceAssistant: React.FC<AiVoiceAssistantProps> = ({
  lang,
  originNodeId,
  peopleCount,
  userGps = null,
}) => {
  const t = TRANSLATIONS[lang];
  const nodes = useSimStore((s) => s.nodes);
  const metrics = useSimStore((s) => s.metrics);
  const disaster = useSimStore((s) => s.disaster);
  const sendMessage = useSimStore((s) => s.sendMessage);

  const [input, setInput] = useState('');
  const [listening, setListening] = useState(false);
  const [messagesLog, setMessagesLog] = useState<{ role: 'user' | 'ai'; text: string }[]>([]);

  const [activeCall, setActiveCall] = useState<{
    service: RescueServiceItem;
    briefing: string;
    seconds: number;
  } | null>(null);

  const originNode = nodes.find((n) => n.id === originNodeId) ?? nodes[0];
  const originGps = userGps ?? nodeToGps(originNode);
  const services = useMemo(
    () => getNearbyRescueServices(nodes, originNode, userGps, 'priority_nearest'),
    [nodes, originNode, userGps]
  );

  // Whenever the user picks a new location, AI announces the picked location & top nearby rescue names
  useEffect(() => {
    const top2 = services.slice(0, 2).map((s) => `${s.node.label} (${s.distanceKm} km)`).join(', ');
    if (top2) {
      speakInLanguage(`${originNode.label}. ${top2}`, lang);
    }
    // Only trigger when originNodeId changes explicitly
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [originNodeId]);

  useEffect(() => {
    if (!activeCall) return;
    const id = setInterval(() => {
      setActiveCall((prev) => (prev ? { ...prev, seconds: prev.seconds + 1 } : null));
    }, 1000);
    return () => clearInterval(id);
  }, [activeCall !== null]);

  const startAutoCall = (service: RescueServiceItem, emergencyNote?: string) => {
    const briefing = buildEmergencyCallBriefing({
      originNode,
      gps: originGps,
      service,
      peopleCount,
      disaster,
      emergencyNote,
    });
    setActiveCall({ service, briefing, seconds: 0 });
    speakInLanguage(briefing, lang);

    sendMessage({
      sourceId: originNode.id,
      targetId: service.node.id,
      type: 'sos',
      priority: 'P0',
      content: briefing.slice(0, 180),
      hasPhoto: false,
      headCount: peopleCount,
    });
  };

  const handleAsk = (queryText: string) => {
    const trimmed = queryText.trim();
    if (!trimmed) return;
    const res = answerEmergencyQuery({
      query: trimmed,
      originNode,
      gps: originGps,
      services,
      metrics,
      disaster,
      peopleCount,
    });
    setMessagesLog((prev) => [...prev, { role: 'user', text: trimmed }, { role: 'ai', text: res.answer }]);
    setInput('');

    if (res.shouldAutoCall && res.callService) {
      startAutoCall(res.callService, trimmed);
    } else {
      speakInLanguage(res.answer, lang);
    }
  };

  const handleVoiceQuestion = () => {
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
      handleAsk('Where is the nearest hospital?');
      return;
    }
    const rec = new SR();
    rec.lang = LANGUAGE_OPTIONS.find((l) => l.code === lang)?.speechLang ?? 'en-IN';
    rec.interimResults = false;
    setListening(true);
    rec.onresult = (e) => {
      const text = e.results[0]?.[0]?.transcript ?? '';
      setListening(false);
      if (text) handleAsk(text);
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    rec.start();
  };

  const topService = services.find((s) => s.operational) ?? services[0];

  return (
    <div className="control-panel rounded-2xl p-4 space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-violet-500/20 border border-violet-400/40 flex items-center justify-center">
            <Bot className="w-4 h-4 text-violet-300" />
          </div>
          <div>
            <div className="text-sm font-bold text-slate-100">{t.aiTitle}</div>
            <div className="text-[11px] text-slate-400">{t.aiSubtitle}</div>
          </div>
        </div>

        {topService && (
          <button
            type="button"
            onClick={() => startAutoCall(topService)}
            className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold flex items-center gap-1.5 cursor-pointer shadow-lg shadow-rose-950/40"
          >
            <PhoneCall className="w-4 h-4" />
            {t.aiAutoCall} ({topService.node.label})
          </button>
        )}
      </div>

      {/* Active Automated Call Screen */}
      {activeCall && (
        <div className="rounded-xl bg-emerald-950/40 border border-emerald-500/50 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping" />
              <span className="font-bold text-emerald-200">
                {t.aiSpeakingTo} {activeCall.service.node.label} ({activeCall.seconds}s)
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <a
                href="tel:112"
                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold"
              >
                {t.aiDial112}
              </a>
              <button
                type="button"
                onClick={() => {
                  window.speechSynthesis?.cancel();
                  setActiveCall(null);
                }}
                className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold flex items-center gap-1 cursor-pointer"
              >
                <PhoneOff className="w-3.5 h-3.5" /> {t.aiEndCall}
              </button>
            </div>
          </div>
          <p className="text-[11px] text-emerald-100/90 leading-relaxed bg-slate-950/60 rounded-lg p-2 border border-emerald-500/20">
            “{activeCall.briefing}”
          </p>
        </div>
      )}

      {/* Quick question chips */}
      <div className="flex flex-wrap gap-1.5">
        {[
          { label: t.aiChipHospital, query: 'Nearest hospital?' },
          { label: t.aiChipPolice, query: 'Nearest police & fire?' },
          { label: t.aiChipFlood, query: 'Flood safety steps?' },
          { label: t.aiChipFirstAid, query: 'First aid bleeding?' },
          { label: t.aiChipCall, query: 'Call nearest rescue' },
        ].map((chip) => (
          <button
            key={chip.query}
            type="button"
            onClick={() => handleAsk(chip.query)}
            className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 cursor-pointer"
          >
            {chip.label}
          </button>
        ))}
      </div>

      {/* Chat log */}
      <div className="max-h-40 overflow-y-auto space-y-2 bg-slate-950/70 border border-slate-800 rounded-xl p-2.5">
        <div className="p-2 rounded-lg flex items-start justify-between gap-2 bg-slate-900 border border-slate-800 text-slate-200 mr-4">
          <span>{t.aiGreeting}</span>
          <button
            type="button"
            onClick={() => speakInLanguage(t.aiGreeting, lang)}
            className="text-sky-400 hover:text-sky-300 shrink-0 cursor-pointer"
            title={t.listenBtn}
          >
            <Volume2 className="w-3.5 h-3.5" />
          </button>
        </div>
        {messagesLog.map((m, idx) => (
          <div
            key={idx}
            className={`p-2 rounded-lg flex items-start justify-between gap-2 ${
              m.role === 'user'
                ? 'bg-sky-600/20 border border-sky-500/30 text-sky-100 ml-6'
                : 'bg-slate-900 border border-slate-800 text-slate-200 mr-4'
            }`}
          >
            <span>{m.text}</span>
            {m.role === 'ai' && (
              <button
                type="button"
                onClick={() => speakInLanguage(m.text, lang)}
                className="text-sky-400 hover:text-sky-300 shrink-0 cursor-pointer"
                title={t.listenBtn}
              >
                <Volume2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        ))}
      </div>

      {/* Input + Mic */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleAsk(input);
        }}
        className="flex items-center gap-2"
      >
        <button
          type="button"
          onClick={handleVoiceQuestion}
          className={`p-2.5 rounded-xl border cursor-pointer ${
            listening
              ? 'bg-rose-600 border-rose-400 text-white animate-pulse'
              : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-sky-300'
          }`}
          title={t.voiceSosBtn}
        >
          <Mic className="w-4 h-4" />
        </button>
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={t.aiPlaceholder}
          className="flex-1 bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-slate-100"
        />
        <button
          type="submit"
          className="px-3 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-semibold flex items-center gap-1 cursor-pointer"
        >
          <Send className="w-3.5 h-3.5" /> {t.aiAskBtn}
        </button>
      </form>
    </div>
  );
};
