import React, { useEffect, useRef, useState } from 'react';
import { Flashlight, ShieldAlert, Square, Volume2 } from 'lucide-react';
import { speakInLanguage, TRANSLATIONS, type AppLanguage } from '../i18n/translations';
import { playMorseWithFlashlight, type MorseBlinkHandle } from '../utils/morseFlashlight';

interface SurvivalAndMorsePanelProps {
  lang: AppLanguage;
}

export const SurvivalAndMorsePanel: React.FC<SurvivalAndMorsePanelProps> = ({ lang }) => {
  const t = TRANSLATIONS[lang];
  const [flashOn, setFlashOn] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [torchMode, setTorchMode] = useState<'torch' | 'screen_fallback' | null>(null);
  const handleRef = useRef<MorseBlinkHandle | null>(null);

  useEffect(() => {
    return () => {
      handleRef.current?.stop();
    };
  }, []);

  const handleToggleMorse = async () => {
    if (isSending) {
      handleRef.current?.stop();
      handleRef.current = null;
      setIsSending(false);
      setFlashOn(false);
      return;
    }
    setIsSending(true);
    handleRef.current = await playMorseWithFlashlight({
      text: 'SOS',
      onFlashChange: setFlashOn,
      onHardwareTorchStatus: setTorchMode,
      onComplete: () => {
        setIsSending(false);
        setFlashOn(false);
        handleRef.current = null;
      },
    });
  };

  const guides = [
    { emoji: '🌊', text: t.survivalFlood },
    { emoji: '🌋', text: t.survivalQuake },
    { emoji: '🌪️', text: t.survivalCyclone },
    { emoji: '🔥', text: t.survivalFire },
    { emoji: '🩺', text: t.survivalFirstAid },
  ];

  return (
    <div className="control-panel rounded-2xl p-4 space-y-3 text-xs relative">
      {/* Screen-flash visual strobe overlay when torch is not on hardware */}
      {flashOn && torchMode === 'screen_fallback' && (
        <div
          className="fixed inset-0 z-50 bg-white/85 pointer-events-none transition-opacity"
          aria-hidden="true"
        />
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldAlert className="w-5 h-5 text-amber-400" />
          <h3 className="text-sm font-bold text-slate-100">{t.survivalTitle}</h3>
        </div>

        <button
          type="button"
          onClick={handleToggleMorse}
          className={`px-3 py-2 rounded-xl font-bold flex items-center gap-2 cursor-pointer transition-all ${
            flashOn
              ? 'bg-yellow-300 text-slate-950 shadow-[0_0_24px_#fde047]'
              : isSending
                ? 'bg-rose-600 text-white'
                : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
          }`}
        >
          {isSending ? <Square className="w-4 h-4" /> : <Flashlight className="w-4 h-4" />}
          {isSending ? 'Stop SOS' : t.morseSosBtn}
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
        <span>{t.morseSubtitle}</span>
        {isSending && torchMode && (
          <span className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-amber-200 font-semibold">
            {torchMode === 'torch' ? '📱 Phone LED Flashlight Active' : '💡 Screen Flash + 650 Hz Audio'}
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {guides.map((g, idx) => (
          <div
            key={idx}
            className="p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 flex items-start justify-between gap-2"
          >
            <div className="flex items-start gap-2">
              <span className="text-base">{g.emoji}</span>
              <span className="text-slate-200 leading-relaxed">{g.text}</span>
            </div>
            <button
              type="button"
              onClick={() => speakInLanguage(g.text, lang)}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 shrink-0 cursor-pointer"
              title={t.listenBtn}
            >
              <Volume2 className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};
