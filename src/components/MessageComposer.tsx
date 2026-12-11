import React, { useState } from 'react';
import { Camera, Lock, Megaphone, Send, Siren, Volume2 } from 'lucide-react';
import { useSimStore } from '../store/useSimStore';
import type { MessageType, PriorityLevel } from '../types/network';

const QUICK_PHRASES: Record<'en' | 'hi' | 'kn' | 'ta' | 'te', { label: string; text: string; type: MessageType; priority: PriorityLevel }[]> = {
  en: [
    { label: '🆘 Trapped / Water Rising', text: 'Trapped by floodwater, need immediate boat rescue!', type: 'sos', priority: 'P0' },
    { label: '🏥 Medical Emergency', text: 'Severe injury, need paramedic & insulin urgently.', type: 'medical', priority: 'P1' },
    { label: '💧 Need Water & Food', text: 'Shelter low on drinking water and baby food.', type: 'resource', priority: 'P3' },
    { label: '✅ I am Safe', text: 'Reached shelter safely with family.', type: 'safe_checkin', priority: 'P4' },
  ],
  hi: [
    { label: '🆘 बाढ़ में फंसे हैं', text: 'बाढ़ के पानी में फंसे हैं, तुरंत बचाव नाव भेजें!', type: 'sos', priority: 'P0' },
    { label: '🏥 चिकित्सा सहायता', text: 'गंभीर चोट है, तुरंत डॉक्टर की जरूरत है।', type: 'medical', priority: 'P1' },
    { label: '💧 पानी और भोजन', text: 'आश्रय में पीने के पानी की कमी है।', type: 'resource', priority: 'P3' },
    { label: '✅ मैं सुरक्षित हूँ', text: 'परिवार के साथ सुरक्षित आश्रय पहुँच गया हूँ।', type: 'safe_checkin', priority: 'P4' },
  ],
  kn: [
    { label: '🆘 ಪ್ರವಾಹದಲ್ಲಿ ಸಿಲುಕಿದ್ದೇವೆ', text: 'ಪ್ರವಾಹದಲ್ಲಿ ಸಿಲುಕಿದ್ದೇವೆ, ತಕ್ಷಣ ದೋಣಿ ಸಹಾಯ ಬೇಕು!', type: 'sos', priority: 'P0' },
    { label: '🏥 ವೈದ್ಯಕೀಯ ತುರ್ತು', text: 'ತೀವ್ರ ಗಾಯವಾಗಿದೆ, ತಕ್ಷಣ ವೈದ್ಯರ ಅಗತ್ಯವಿದೆ.', type: 'medical', priority: 'P1' },
    { label: '💧 ಕುಡಿಯುವ ನೀರು ಬೇಕು', text: 'ಆಶ್ರಯ ಕೇಂದ್ರದಲ್ಲಿ ನೀರು ಮತ್ತು ಆಹಾರ ಬೇಕಿದೆ.', type: 'resource', priority: 'P3' },
    { label: '✅ ನಾನು ಸುರಕ್ಷಿತ', text: 'ಕುಟುಂಬದೊಂದಿಗೆ ಸುರಕ್ಷಿತ ಸ್ಥಳದಲ್ಲಿದ್ದೇನೆ.', type: 'safe_checkin', priority: 'P4' },
  ],
  ta: [
    { label: '🆘 வெள்ளத்தில் சிக்கியுள்ளோம்', text: 'வெள்ளத்தில் சிக்கியுள்ளோம், உடனே படகு உதவி தேவை!', type: 'sos', priority: 'P0' },
    { label: '🏥 மருத்துவ அவசரம்', text: 'காயமடைந்துள்ளோம், உடனே மருத்துவர் தேவை.', type: 'medical', priority: 'P1' },
    { label: '💧 குடிநீர் தேவை', text: 'முகாமில் குடிநீர் மற்றும் உணவு தேவை.', type: 'resource', priority: 'P3' },
    { label: '✅ நான் பாதுகாப்பாக உள்ளேன்', text: 'பாதுகாப்பாக முகாமில் உள்ளோம்.', type: 'safe_checkin', priority: 'P4' },
  ],
  te: [
    { label: '🆘 వరదలో చిక్కుకున్నాము', text: 'వరద నీటిలో చిక్కుకున్నాము, వెంటనే పడవ సహాయం కావాలి!', type: 'sos', priority: 'P0' },
    { label: '🏥 వైద్య అత్యవసరం', text: 'తీవ్ర గాయం, వెంటనే వైద్య సహాయం కావాలి.', type: 'medical', priority: 'P1' },
    { label: '💧 త్రాగునీరు కావాలి', text: 'ఆశ్రయంలో త్రాగునీరు మరియు ఆహారం అవసరం.', type: 'resource', priority: 'P3' },
    { label: '✅ నేను సురక్షితంగా ఉన్నాను', text: 'కుటుంబంతో సురక్షితంగా ఉన్నాను.', type: 'safe_checkin', priority: 'P4' },
  ],
};

export const MessageComposer: React.FC = () => {
  const nodes = useSimStore((s) => s.nodes);
  const selectedNodeId = useSimStore((s) => s.selectedNodeId);
  const sendMessage = useSimStore((s) => s.sendMessage);
  const triggerOneTapSOS = useSimStore((s) => s.triggerOneTapSOS);
  const triggerOfficialBroadcast = useSimStore((s) => s.triggerOfficialBroadcast);

  const [sourceId, setSourceId] = useState<string>('A-1');
  const [targetId, setTargetId] = useState<string>('HQ-1');
  const [priority, setPriority] = useState<PriorityLevel>('P0');
  const [msgType, setMsgType] = useState<MessageType>('sos');
  const [content, setContent] = useState<string>('6 people trapped on rooftop in Coast Village, 1 injured.');
  const [hasPhoto, setHasPhoto] = useState<boolean>(true);
  const [headCount, setHeadCount] = useState<number>(6);
  const [language, setLanguage] = useState<'en' | 'hi' | 'kn' | 'ta' | 'te'>('en');
  const [encrypted, setEncrypted] = useState<boolean>(true);

  const effectiveSource = nodes.some((n) => n.id === sourceId) ? sourceId : selectedNodeId ?? 'A-1';

  const speakText = (text: string) => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      window.speechSynthesis.speak(utter);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim()) return;
    sendMessage({
      sourceId: effectiveSource,
      targetId,
      type: msgType,
      priority,
      content,
      hasPhoto,
      headCount,
      language,
      encrypted,
    });
  };

  return (
    <div className="control-panel rounded-xl p-3.5 space-y-3 text-xs">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => triggerOneTapSOS(selectedNodeId ?? 'A-1')}
          className="flex-1 py-2.5 px-3 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold flex items-center justify-center gap-2 shadow-lg shadow-rose-950/50 cursor-pointer"
        >
          <Siren className="w-4 h-4 animate-pulse" />
          ONE-TAP SOS ({selectedNodeId ?? 'A-1'})
        </button>
        <button
          type="button"
          onClick={() =>
            triggerOfficialBroadcast('OFFICIAL ALERT: Move to Shelter-2 or Hill Shelter-3. Flood surge peaking.')
          }
          className="py-2.5 px-2.5 rounded-lg bg-fuchsia-600/20 hover:bg-fuchsia-600/30 border border-fuchsia-500/40 text-fuchsia-200 font-semibold flex items-center gap-1.5 cursor-pointer"
          title="Broadcast one-way alert via Community FM 91.2"
        >
          <Megaphone className="w-4 h-4" />
          FM Alert
        </button>
      </div>

      {/* Language & Quick Phrases */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-bold uppercase text-slate-400">Quick Emergency Phrases</span>
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value as 'en' | 'hi' | 'kn' | 'ta' | 'te')}
            aria-label="Message language"
            className="bg-slate-900 border border-slate-700 rounded px-1.5 py-0.5 text-[11px] text-slate-200"
          >
            <option value="en">English</option>
            <option value="hi">हिन्दी (Hindi)</option>
            <option value="kn">ಕನ್ನಡ (Kannada)</option>
            <option value="ta">தமிழ் (Tamil)</option>
            <option value="te">తెలుగు (Telugu)</option>
          </select>
        </div>
        <div className="grid grid-cols-2 gap-1">
          {QUICK_PHRASES[language].map((qp, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => {
                setContent(qp.text);
                setMsgType(qp.type);
                setPriority(qp.priority);
              }}
              className="text-left px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-[11px] text-slate-200 truncate cursor-pointer"
            >
              {qp.label}
            </button>
          ))}
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-2">
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="text-[10px] text-slate-400 block mb-0.5">From Node</label>
            <select
              value={effectiveSource}
              onChange={(e) => setSourceId(e.target.value)}
              className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-slate-100"
            >
              {nodes.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.id} — {n.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-[10px] text-slate-400 block mb-0.5">To Destination</label>
            <select
              value={targetId}
              onChange={(e) => setTargetId(e.target.value)}
              className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-slate-100"
            >
              <option value="HQ-1">HQ-1 — Rescue HQ</option>
              <option value="HOSP-1">HOSP-1 — City Hospital</option>
              <option value="SH-2">SH-2 — Harbor Shelter</option>
              <option value="SH-3">SH-3 — Hill Shelter-3</option>
              <option value="PF-2">PF-2 — Hill Outpost</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          <div>
            <label className="text-[10px] text-slate-400 block mb-0.5">Priority</label>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as PriorityLevel)}
              className="w-full bg-slate-900 border border-slate-700 rounded px-1.5 py-1 text-slate-100"
            >
              <option value="P0">P0 SOS</option>
              <option value="P1">P1 Medical</option>
              <option value="P2">P2 Evac</option>
              <option value="P3">P3 Resource</option>
              <option value="P4">P4 Safe</option>
              <option value="P5">P5 General</option>
            </select>
          </div>
          <div>
            <label className="text-[10px] text-slate-400 block mb-0.5">Type</label>
            <select
              value={msgType}
              onChange={(e) => setMsgType(e.target.value as MessageType)}
              className="w-full bg-slate-900 border border-slate-700 rounded px-1.5 py-1 text-slate-100"
            >
              <option value="sos">SOS Beacon</option>
              <option value="medical">Medical</option>
              <option value="evacuation">Evacuation</option>
              <option value="resource">Resources</option>
              <option value="safe_checkin">I'm Safe</option>
              <option value="family">Family</option>
              <option value="sitrep">SitRep</option>
            </select>
          </div>
          <div>
            <label className="text-[10px] text-slate-400 block mb-0.5">Headcount</label>
            <input
              type="number"
              min={1}
              max={500}
              value={headCount}
              onChange={(e) => setHeadCount(Number(e.target.value))}
              className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-slate-100"
            />
          </div>
        </div>

        <div className="relative">
          <textarea
            rows={2}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Describe emergency..."
            className="w-full bg-slate-900 border border-slate-700 rounded p-2 pr-8 text-slate-100 resize-none"
          />
          <button
            type="button"
            onClick={() => speakText(content)}
            title="Read message aloud (Text-to-Speech)"
            className="absolute right-2 top-2 text-slate-400 hover:text-sky-400 cursor-pointer"
          >
            <Volume2 className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setHasPhoto(!hasPhoto)}
              className={`px-2 py-1 rounded border text-[11px] flex items-center gap-1 cursor-pointer ${
                hasPhoto
                  ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                  : 'bg-slate-900 border-slate-700 text-slate-400'
              }`}
            >
              <Camera className="w-3 h-3" />
              {hasPhoto ? 'Photo (185KB)' : 'No Photo'}
            </button>
            <button
              type="button"
              onClick={() => setEncrypted(!encrypted)}
              className={`px-2 py-1 rounded border text-[11px] flex items-center gap-1 cursor-pointer ${
                encrypted
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                  : 'bg-slate-900 border-slate-700 text-slate-400'
              }`}
            >
              <Lock className="w-3 h-3" />
              {encrypted ? 'E2EE' : 'Plain'}
            </button>
          </div>
          <button
            type="submit"
            className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            Dispatch
          </button>
        </div>
      </form>
    </div>
  );
};
