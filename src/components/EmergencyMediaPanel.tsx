import React, { useEffect, useRef, useState } from 'react';
import { Camera, Mic, MicOff, PhoneOff, Send, Upload, Video, VideoOff } from 'lucide-react';
import { useSimStore } from '../store/useSimStore';
import { TRANSLATIONS, type AppLanguage } from '../i18n/translations';

interface EmergencyMediaPanelProps {
  lang?: AppLanguage;
  originNodeId: string;
  peopleCount: number;
}

export const EmergencyMediaPanel: React.FC<EmergencyMediaPanelProps> = ({
  lang = 'en',
  originNodeId,
  peopleCount,
}) => {
  const t = TRANSLATIONS[lang];
  const sendMessage = useSimStore((s) => s.sendMessage);
  const disaster = useSimStore((s) => s.disaster);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [mode, setMode] = useState<'idle' | 'photo_cam' | 'video_call'>('idle');
  const [capturedDataUrl, setCapturedDataUrl] = useState<string | null>(null);
  const [micMuted, setMicMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [callSeconds, setCallSeconds] = useState(0);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [sentNotice, setSentNotice] = useState<string | null>(null);

  const stopStream = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  };

  useEffect(() => {
    return () => stopStream();
  }, []);

  useEffect(() => {
    if (mode !== 'video_call') return;
    const id = setInterval(() => setCallSeconds((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [mode]);

  const startCamera = async (withAudio: boolean, targetMode: 'photo_cam' | 'video_call') => {
    setMediaError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setMediaError('Camera/microphone API is not available in this browser. Use Upload Photo instead.');
      return;
    }
    try {
      stopStream();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: withAudio,
      });
      streamRef.current = stream;
      setCallSeconds(0);
      setMicMuted(false);
      setCamOff(false);
      setMode(targetMode);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 50);
    } catch {
      setMediaError('Camera/mic permission denied or no camera found. You can still upload a photo below.');
    }
  };

  const snapPhoto = () => {
    const vid = videoRef.current;
    if (!vid) return;
    const canvas = document.createElement('canvas');
    canvas.width = vid.videoWidth || 640;
    canvas.height = vid.videoHeight || 480;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(vid, 0, 0, canvas.width, canvas.height);
    setCapturedDataUrl(canvas.toDataURL('image/jpeg', 0.8));
    stopStream();
    setMode('idle');
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCapturedDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const sendPhotoSOS = () => {
    sendMessage({
      sourceId: originNodeId,
      targetId: 'HQ-1',
      type: 'sos',
      priority: 'P0',
      content: `Photo SOS from ${originNodeId} (${peopleCount} person(s)) — visual hazard attached.`,
      hasPhoto: true,
      headCount: peopleCount,
    });
    setSentNotice(
      disaster === 'none'
        ? 'Full emergency photo transmitted to Rescue HQ!'
        : 'Internet/Cell down: Photo compressed & metadata sent via off-grid mesh!'
    );
    setTimeout(() => setSentNotice(null), 4000);
  };

  const toggleMic = () => {
    streamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = micMuted;
    });
    setMicMuted(!micMuted);
  };

  const toggleCam = () => {
    streamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = camOff;
    });
    setCamOff(!camOff);
  };

  const isLowBandwidth = disaster !== 'none' || (typeof navigator !== 'undefined' && !navigator.onLine);

  return (
    <div className="control-panel rounded-2xl p-4 space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-100">📹 {t.mediaTitle}</h3>
          <p className="text-[11px] text-slate-400">{t.mediaSubtitle}</p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => startCamera(false, 'photo_cam')}
            className="px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Camera className="w-4 h-4" /> {t.takePhoto}
          </button>
          <button
            type="button"
            onClick={() => startCamera(true, 'video_call')}
            className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Video className="w-4 h-4" /> {t.videoCallHq}
          </button>
          <label className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-semibold flex items-center gap-1.5 cursor-pointer">
            <Upload className="w-4 h-4" /> {t.uploadPhoto}
            <input type="file" accept="image/*" capture="environment" onChange={handleFileUpload} className="hidden" />
          </label>
        </div>
      </div>

      {mediaError && (
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg px-3 py-2 text-amber-200">
          {mediaError}
        </div>
      )}

      {sentNotice && (
        <div className="bg-emerald-500/15 border border-emerald-500/40 rounded-lg px-3 py-2 text-emerald-200 font-semibold">
          {sentNotice}
        </div>
      )}

      {/* Live Video Preview (Camera or Video Call) */}
      {mode !== 'idle' && (
        <div className="rounded-xl overflow-hidden border border-slate-700 bg-black relative">
          <video ref={videoRef} muted={mode === 'photo_cam' || micMuted} playsInline className="w-full max-h-60 object-cover" />

          <div className="p-2.5 bg-slate-950/90 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2">
            {mode === 'video_call' ? (
              <>
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse" />
                  <span className="font-bold text-slate-100">
                    Rescue HQ Call · {Math.floor(callSeconds / 60)}:{String(callSeconds % 60).padStart(2, '0')}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                      isLowBandwidth ? 'bg-amber-500/20 text-amber-300' : 'bg-emerald-500/20 text-emerald-300'
                    }`}
                  >
                    {isLowBandwidth ? 'Low-BW Audio/Snapshot Relay' : 'HD Video (Wi-Fi/Cell)'}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={toggleMic}
                    className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                  >
                    {micMuted ? <MicOff className="w-4 h-4 text-rose-400" /> : <Mic className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={toggleCam}
                    className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                  >
                    {camOff ? <VideoOff className="w-4 h-4 text-rose-400" /> : <Video className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      stopStream();
                      setMode('idle');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <PhoneOff className="w-4 h-4" /> End
                  </button>
                </div>
              </>
            ) : (
              <>
                <span className="text-slate-300">Frame emergency scene and tap Snap Photo</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={snapPhoto}
                    className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold cursor-pointer"
                  >
                    {t.snapPhoto}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      stopStream();
                      setMode('idle');
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-800 text-slate-300 cursor-pointer"
                  >
                    {t.cancelBtn}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Captured Photo Preview */}
      {capturedDataUrl && (
        <div className="rounded-xl border border-slate-700 bg-slate-900/90 p-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <img src={capturedDataUrl} alt="Captured emergency" className="w-16 h-16 rounded-lg object-cover border border-slate-700" />
            <div>
              <div className="font-bold text-slate-100">{t.photoReady}</div>
              <div className="text-[11px] text-slate-400">
                {isLowBandwidth ? 'Will compress to compact packet if cell/internet is down' : 'Ready to send at full quality'}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={sendPhotoSOS}
              className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" /> {t.sendPhotoSos}
            </button>
            <button
              type="button"
              onClick={() => setCapturedDataUrl(null)}
              className="px-2.5 py-2 rounded-xl bg-slate-800 text-slate-300 cursor-pointer"
            >
              Clear
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
