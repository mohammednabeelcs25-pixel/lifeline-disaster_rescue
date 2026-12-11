import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Download,
  Flashlight,
  MapPin,
  Mic,
  Radio,
  ShieldCheck,
  Usb,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import { useSimStore } from '../store/useSimStore';
import { decodeMorse, encodeMorse } from '../engine/radios';

interface DisasterFeaturesModalProps {
  open: boolean;
  onClose: () => void;
}

type TabId = 'rescue' | 'missing' | 'hazards' | 'morse' | 'guide';

export const DisasterFeaturesModal: React.FC<DisasterFeaturesModalProps> = ({ open, onClose }) => {
  const [tab, setTab] = useState<TabId>('rescue');
  const [morseInput, setMorseInput] = useState('SOS A1 N6 FLOOD');
  const [flashOn, setFlashOn] = useState(false);

  const [mpName, setMpName] = useState('');
  const [mpZone, setMpZone] = useState('Coast Village');
  const [mpStatus, setMpStatus] = useState<'safe' | 'missing'>('safe');

  const [hzTitle, setHzTitle] = useState('');
  const [hzCat, setHzCat] = useState<'flooded_road' | 'drinking_water' | 'medical_camp'>('flooded_road');

  // Live 650 Hz Microphone Morse Decoder state
  const [micActive, setMicActive] = useState(false);
  const [capturedMorse, setCapturedMorse] = useState('');
  const [micNotice, setMicNotice] = useState<string | null>(null);
  const micCleanupRef = useRef<(() => void) | null>(null);

  // WebSerial LoRa / Meshtastic Hardware Bridge state
  const [serialStatus, setSerialStatus] = useState<string>('Not connected');

  const rescueAssignments = useSimStore((s) => s.rescueAssignments);
  const updateAssignmentStatus = useSimStore((s) => s.updateAssignmentStatus);
  const missingPersons = useSimStore((s) => s.missingPersons);
  const addMissingPerson = useSimStore((s) => s.addMissingPerson);
  const hazards = useSimStore((s) => s.hazards);
  const addHazardReport = useSimStore((s) => s.addHazardReport);
  const metrics = useSimStore((s) => s.metrics);
  const messages = useSimStore((s) => s.messages);
  const disaster = useSimStore((s) => s.disaster);
  const timelineHours = useSimStore((s) => s.timelineHours);

  useEffect(() => {
    return () => {
      micCleanupRef.current?.();
    };
  }, []);

  if (!open) return null;

  const morseCode = encodeMorse(morseInput);
  const decodedText = capturedMorse ? decodeMorse(capturedMorse) : '';

  const toggleMicDecoder = async () => {
    if (micActive) {
      micCleanupRef.current?.();
      micCleanupRef.current = null;
      setMicActive(false);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setMicNotice('Microphone capture is not supported in this browser.');
      return;
    }
    try {
      setMicNotice(null);
      setCapturedMorse('');
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      src.connect(analyser);

      const freqData = new Uint8Array(analyser.frequencyBinCount);
      const binWidth = ctx.sampleRate / analyser.fftSize;
      const targetBin = Math.round(650 / binWidth);

      let toneOn = false;
      let stateStart = performance.now();
      let buffer = '';

      const interval = window.setInterval(() => {
        analyser.getByteFrequencyData(freqData);
        const energy =
          (freqData[targetBin - 1] + freqData[targetBin] + freqData[targetBin + 1]) / 3;
        const now = performance.now();
        const isHigh = energy > 110;

        if (isHigh && !toneOn) {
          const silenceMs = now - stateStart;
          if (buffer.length > 0 && silenceMs > 450) {
            buffer += ' / ';
          } else if (buffer.length > 0 && silenceMs > 180) {
            buffer += ' ';
          }
          toneOn = true;
          stateStart = now;
        } else if (!isHigh && toneOn) {
          const durMs = now - stateStart;
          if (durMs >= 35) {
            buffer += durMs < 160 ? '.' : '-';
            setCapturedMorse(buffer);
          }
          toneOn = false;
          stateStart = now;
        }
      }, 25);

      micCleanupRef.current = () => {
        window.clearInterval(interval);
        stream.getTracks().forEach((tr) => tr.stop());
        ctx.close().catch(() => {});
      };
      setMicActive(true);
    } catch {
      setMicNotice('Microphone permission denied or unavailable.');
    }
  };

  const connectSerialLoRa = async () => {
    const nav = navigator as unknown as {
      serial?: { requestPort: () => Promise<{ open: (opts: { baudRate: number }) => Promise<void> }> };
    };
    if (!nav.serial) {
      setSerialStatus('WebSerial not supported in this browser (use Chrome/Edge on desktop).');
      return;
    }
    try {
      const port = await nav.serial.requestPort();
      await port.open({ baudRate: 115200 });
      setSerialStatus('Connected at 115200 baud (Meshtastic / LoRa ready).');
    } catch (err) {
      setSerialStatus(err instanceof Error ? err.message : 'Serial connection cancelled.');
    }
  };

  const playMorseAudio = () => {
    if (typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const dot = 0.08;
    let t = ctx.currentTime + 0.05;

    for (const ch of morseCode) {
      if (ch === '.' || ch === '-') {
        const dur = ch === '.' ? dot : dot * 3;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = 650;
        gain.gain.setValueAtTime(0.25, t);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + dur);

        const startOffsetMs = Math.max(0, (t - ctx.currentTime) * 1000);
        setTimeout(() => setFlashOn(true), startOffsetMs);
        setTimeout(() => setFlashOn(false), startOffsetMs + dur * 1000);

        t += dur + dot;
      } else if (ch === ' ') {
        t += dot * 2;
      } else if (ch === '/') {
        t += dot * 4;
      }
    }
  };

  const exportReportJson = () => {
    const report = {
      generatedAt: new Date().toISOString(),
      disaster,
      timelineHours,
      metrics,
      messagesCount: messages.length,
      messages: messages.slice(0, 30),
      hazards,
      missingPersons,
    };
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lifeline-report-${disaster}-T+${timelineHours}h.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3">
      <div className="control-panel w-full max-w-3xl max-h-[88vh] rounded-2xl flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <Radio className="w-4 h-4 text-sky-400" />
            <h2 className="font-bold text-sm text-slate-100">LIFELINE Field & Disaster Response Tools</h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={exportReportJson}
              className="px-2.5 py-1 rounded bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Export Report (JSON)
            </button>
            <button onClick={onClose} className="text-slate-400 hover:text-slate-200 cursor-pointer">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap gap-1 px-4 py-2 border-b border-slate-800 bg-slate-950/60 text-xs">
          {[
            { id: 'rescue', label: 'Rescue Board', icon: ShieldCheck },
            { id: 'missing', label: 'Safe / Missing', icon: Users },
            { id: 'hazards', label: 'Offline Hazards', icon: MapPin },
            { id: 'morse', label: 'Morse / Audio Demo', icon: Flashlight },
            { id: 'guide', label: 'Guided Mesh Setup', icon: BookOpen },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id as TabId)}
                className={`px-3 py-1.5 rounded-lg font-semibold flex items-center gap-1.5 cursor-pointer ${
                  tab === t.id
                    ? 'bg-sky-500/20 border border-sky-400 text-sky-200'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        <div className="p-4 overflow-y-auto space-y-4 text-xs">
          {tab === 'rescue' && (
            <div className="space-y-2.5">
              <p className="text-slate-400">
                SOS & Medical requests are automatically clustered and assigned to nearest response teams.
              </p>
              {rescueAssignments.length === 0 ? (
                <div className="p-4 rounded-lg bg-slate-900 border border-slate-800 text-slate-400 text-center">
                  No active SOS dispatches yet. Trigger a One-Tap SOS to populate the Rescue Board.
                </div>
              ) : (
                rescueAssignments.map((a) => (
                  <div
                    key={a.id}
                    className="p-3 rounded-lg bg-slate-900/90 border border-slate-700 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 font-bold">{a.priority}</span>
                        <span className="font-bold text-slate-100">{a.sourceNodeId}</span>
                        <span className="text-slate-400">→ {a.assignedTeam}</span>
                      </div>
                      <div className="text-slate-300 mt-1">{a.summary}</div>
                    </div>
                    <select
                      value={a.status}
                      onChange={(e) => updateAssignmentStatus(a.id, e.target.value as typeof a.status)}
                      className="bg-slate-950 border border-slate-700 rounded px-2 py-1 text-slate-200"
                    >
                      <option value="pending">Pending</option>
                      <option value="dispatched">Dispatched</option>
                      <option value="on_site">On Site</option>
                      <option value="resolved">Resolved</option>
                    </select>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'missing' && (
            <div className="space-y-3">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!mpName.trim()) return;
                  addMissingPerson(mpName, mpZone, mpStatus);
                  setMpName('');
                }}
                className="flex flex-wrap gap-2 bg-slate-900 p-2.5 rounded-lg border border-slate-800"
              >
                <input
                  value={mpName}
                  onChange={(e) => setMpName(e.target.value)}
                  placeholder="Person name..."
                  className="flex-1 min-w-[140px] bg-slate-950 border border-slate-700 rounded px-2 py-1 text-slate-100"
                />
                <input
                  value={mpZone}
                  onChange={(e) => setMpZone(e.target.value)}
                  placeholder="Zone / Shelter"
                  className="bg-slate-950 border border-slate-700 rounded px-2 py-1 text-slate-100"
                />
                <select
                  value={mpStatus}
                  onChange={(e) => setMpStatus(e.target.value as 'safe' | 'missing')}
                  className="bg-slate-950 border border-slate-700 rounded px-2 py-1 text-slate-100"
                >
                  <option value="safe">I'm Safe</option>
                  <option value="missing">Missing</option>
                </select>
                <button
                  type="submit"
                  className="px-3 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-semibold cursor-pointer"
                >
                  Sync Check-In
                </button>
              </form>

              <div className="space-y-1.5">
                {missingPersons.map((mp) => (
                  <div
                    key={mp.id}
                    className="flex items-center justify-between p-2.5 rounded-lg bg-slate-900/80 border border-slate-800"
                  >
                    <div>
                      <span className="font-bold text-slate-100">{mp.name}</span>
                      <span className="text-slate-400 ml-2">({mp.lastSeenZone})</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] text-slate-400">via {mp.syncedVia.toUpperCase()}</span>
                      <span
                        className={`px-2 py-0.5 rounded font-bold uppercase ${
                          mp.status === 'safe'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-rose-500/20 text-rose-300'
                        }`}
                      >
                        {mp.status}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'hazards' && (
            <div className="space-y-3">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!hzTitle.trim()) return;
                  addHazardReport({
                    title: hzTitle,
                    category: hzCat,
                    x: 240 + Math.round(Math.random() * 450),
                    y: 220 + Math.round(Math.random() * 250),
                    severity: hzCat === 'flooded_road' ? 'high' : 'low',
                    reportedBy: 'NGO-1',
                  });
                  setHzTitle('');
                }}
                className="flex flex-wrap gap-2 bg-slate-900 p-2.5 rounded-lg border border-slate-800"
              >
                <input
                  value={hzTitle}
                  onChange={(e) => setHzTitle(e.target.value)}
                  placeholder="Report hazard or resource (e.g. Bridge washed out)..."
                  className="flex-1 min-w-[180px] bg-slate-950 border border-slate-700 rounded px-2 py-1 text-slate-100"
                />
                <select
                  value={hzCat}
                  onChange={(e) => setHzCat(e.target.value as typeof hzCat)}
                  className="bg-slate-950 border border-slate-700 rounded px-2 py-1 text-slate-100"
                >
                  <option value="flooded_road">Flooded Road</option>
                  <option value="drinking_water">Drinking Water</option>
                  <option value="medical_camp">Medical Camp</option>
                </select>
                <button
                  type="submit"
                  className="px-3 py-1 rounded bg-amber-600 hover:bg-amber-500 text-white font-semibold cursor-pointer"
                >
                  Pin on Map
                </button>
              </form>

              <div className="space-y-1.5">
                {hazards.map((h) => (
                  <div key={h.id} className="p-2.5 rounded-lg bg-slate-900/80 border border-slate-800 flex justify-between">
                    <span className="font-semibold text-slate-200">{h.title}</span>
                    <span className="text-slate-400 uppercase text-[10px]">{h.category.replace(/_/g, ' ')}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'morse' && (
            <div className="space-y-3">
              <p className="text-slate-300">
                Ultra-last-resort channel (~4 bps): encodes emergency packets into audible 650 Hz tones and flashlight
                pulses when all RF radios are dead.
              </p>
              <div className="flex gap-2">
                <input
                  value={morseInput}
                  onChange={(e) => setMorseInput(e.target.value)}
                  className="flex-1 bg-slate-900 border border-slate-700 rounded px-3 py-2 font-mono text-slate-100"
                />
                <button
                  onClick={playMorseAudio}
                  className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Volume2 className="w-4 h-4" /> Play Audio & Flash
                </button>
              </div>
              <div className="flex items-center gap-4 bg-slate-950 border border-slate-800 rounded-xl p-4">
                <div
                  className={`w-14 h-14 rounded-full border-2 flex items-center justify-center transition-all ${
                    flashOn
                      ? 'bg-yellow-300 border-yellow-100 shadow-[0_0_28px_#fde047] text-slate-950'
                      : 'bg-slate-900 border-slate-700 text-slate-500'
                  }`}
                >
                  <Flashlight className="w-6 h-6" />
                </div>
                <div className="font-mono text-sm text-amber-300 break-all">{morseCode}</div>
              </div>

              {/* Two-Way Acoustic 650 Hz Microphone Decoder */}
              <div className="bg-slate-900/90 border border-slate-700 rounded-xl p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-sky-300">Live 650 Hz Acoustic Morse Receiver (Mic)</span>
                  <button
                    onClick={toggleMicDecoder}
                    className={`px-3 py-1.5 rounded-lg font-bold flex items-center gap-1.5 cursor-pointer ${
                      micActive
                        ? 'bg-rose-600 hover:bg-rose-500 text-white animate-pulse'
                        : 'bg-sky-600 hover:bg-sky-500 text-white'
                    }`}
                  >
                    <Mic className="w-3.5 h-3.5" />
                    {micActive ? 'Stop Mic Decoder' : 'Start Mic Decoder'}
                  </button>
                </div>
                {micNotice && <div className="text-amber-300 text-[11px]">{micNotice}</div>}
                <div className="font-mono text-xs bg-slate-950 border border-slate-800 rounded p-2 text-slate-300">
                  <div>
                    <span className="text-slate-500">Morse: </span>
                    {capturedMorse || 'Waiting for 650 Hz tones...'}
                  </div>
                  <div className="mt-1 text-emerald-300 font-bold">
                    <span className="text-slate-500 font-normal">Decoded: </span>
                    {decodedText || '—'}
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'guide' && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="p-3 rounded-lg bg-slate-900 border border-slate-700 space-y-1.5">
                  <div className="font-bold text-amber-300">1. Meshtastic / LoRa (868/915 MHz)</div>
                  <p className="text-slate-300">
                    Pair phone via Bluetooth to a pocket LoRa node. Set channel to LongFast (Ch 20) for 2–15 km off-grid
                    text relays.
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-slate-900 border border-slate-700 space-y-1.5">
                  <div className="font-bold text-violet-300">2. Bluetooth LE Phone Mesh</div>
                  <p className="text-slate-300">
                    Enable BLE & Wi-Fi Direct in Briar/Bitchat-style mesh mode. Nearby phones hop messages across shelters
                    with zero cell signal.
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-slate-900 border border-slate-700 space-y-1.5">
                  <div className="font-bold text-pink-300">3. Ham VHF / HF Emergency Nets</div>
                  <p className="text-slate-300">
                    Monitor 145.500 MHz (VHF simplex), 144.390 MHz (APRS), and 7.078 MHz (JS8Call NVIS) for regional
                    Winlink gateways.
                  </p>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-900/90 border border-sky-500/40 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-bold text-sky-300 flex items-center gap-1.5">
                    <Usb className="w-4 h-4" /> Real Hardware Bridge: USB LoRa / Meshtastic (WebSerial)
                  </div>
                  <div className="text-[11px] text-slate-400">Status: {serialStatus}</div>
                </div>
                <button
                  onClick={connectSerialLoRa}
                  className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-semibold cursor-pointer"
                >
                  Connect USB LoRa
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
