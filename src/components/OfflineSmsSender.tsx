import React, { useState } from 'react';
import { Check, Copy, MessageSquare, Radio, Send } from 'lucide-react';
import { useSimStore } from '../store/useSimStore';
import { formatGps, type GpsCoords } from '../utils/gps';
import { TRANSLATIONS, type AppLanguage } from '../i18n/translations';

interface OfflineSmsSenderProps {
  lang: AppLanguage;
  originNodeId: string;
  originLabel: string;
  activeGps: GpsCoords;
  peopleCount: number;
}

export const OfflineSmsSender: React.FC<OfflineSmsSenderProps> = ({
  lang,
  originNodeId,
  originLabel,
  activeGps,
  peopleCount,
}) => {
  const t = TRANSLATIONS[lang];
  const sendMessage = useSimStore((s) => s.sendMessage);

  const [victimName, setVictimName] = useState('');
  const [statusKey, setStatusKey] = useState<'trapped' | 'injured' | 'food' | 'safe'>('trapped');
  const [copied, setCopied] = useState(false);
  const [meshSent, setMeshSent] = useState(false);

  const statusText =
    statusKey === 'trapped'
      ? t.statusTrapped
      : statusKey === 'injured'
        ? t.statusInjured
        : statusKey === 'food'
          ? t.statusNeedFood
          : t.statusSafe;

  const smsBody = `SOS|NAME:${victimName.trim() || 'Unknown'}|STATUS:${statusText}|LOC:${originLabel}|GPS:${activeGps.lat},${activeGps.lng}|PEOPLE:${peopleCount}`;
  const smsHref = `sms:112?body=${encodeURIComponent(smsBody)}`;

  const handleCopy = () => {
    navigator.clipboard?.writeText(smsBody);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleSendMesh = () => {
    sendMessage({
      sourceId: originNodeId,
      targetId: 'HQ-1',
      type: statusKey === 'safe' ? 'safe_checkin' : statusKey === 'injured' ? 'medical' : 'sos',
      priority: statusKey === 'safe' ? 'P4' : statusKey === 'food' ? 'P3' : 'P0',
      content: smsBody,
      hasPhoto: false,
      headCount: peopleCount,
    });
    setMeshSent(true);
    setTimeout(() => setMeshSent(false), 2500);
  };

  return (
    <div className="control-panel rounded-2xl p-4 space-y-3 text-xs">
      <div className="flex items-center gap-2">
        <div className="w-8 h-8 rounded-lg bg-amber-500/20 border border-amber-400/40 flex items-center justify-center">
          <MessageSquare className="w-4 h-4 text-amber-300" />
        </div>
        <div>
          <h3 className="text-sm font-bold text-slate-100">{t.smsTitle}</h3>
          <p className="text-[11px] text-slate-400">{t.smsSubtitle}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div>
          <label className="text-[11px] text-slate-400 block mb-1">{t.yourName}</label>
          <input
            value={victimName}
            onChange={(e) => setVictimName(e.target.value)}
            placeholder={t.yourNamePlaceholder}
            className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-slate-100"
          />
        </div>
        <div>
          <label className="text-[11px] text-slate-400 block mb-1">{t.currentStatusLabel}</label>
          <select
            value={statusKey}
            onChange={(e) => setStatusKey(e.target.value as typeof statusKey)}
            className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-slate-100"
          >
            <option value="trapped">🆘 {t.statusTrapped}</option>
            <option value="injured">🏥 {t.statusInjured}</option>
            <option value="food">💧 {t.statusNeedFood}</option>
            <option value="safe">✅ {t.statusSafe}</option>
          </select>
        </div>
      </div>

      <div className="bg-slate-950/80 border border-slate-800 rounded-lg p-2.5 font-mono text-[11px] text-amber-200 break-all">
        <div className="text-slate-400 mb-0.5">GPS: {formatGps(activeGps)}</div>
        {smsBody}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <a
          href={smsHref}
          className="flex-1 min-w-[160px] py-2.5 px-3 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold flex items-center justify-center gap-1.5"
        >
          <Send className="w-4 h-4" />
          {t.sendOfflineSmsBtn}
        </a>
        <button
          type="button"
          onClick={handleSendMesh}
          className="py-2.5 px-3 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold flex items-center gap-1.5 cursor-pointer"
        >
          <Radio className="w-4 h-4" />
          {meshSent ? '✓' : t.sendViaMeshBtn}
        </button>
        <button
          type="button"
          onClick={handleCopy}
          className="py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold flex items-center gap-1 cursor-pointer"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
          {copied ? t.copiedBtn : t.copyBtn}
        </button>
      </div>
    </div>
  );
};
