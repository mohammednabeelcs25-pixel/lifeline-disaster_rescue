import { useEffect, useState } from 'react';
import { Compass, Globe, LayoutDashboard, Map as MapIcon, Radio, Sliders } from 'lucide-react';
import { useSimStore } from './store/useSimStore';
import { NetworkMap } from './components/NetworkMap';
import { MetricsBar } from './components/MetricsBar';
import { DisasterControls } from './components/DisasterControls';
import { ExplainabilityPanel } from './components/ExplainabilityPanel';
import { NodeInspector } from './components/NodeInspector';
import { MessageComposer } from './components/MessageComposer';
import { CompareBar } from './components/CompareBar';
import { JudgeBanner } from './components/JudgeBanner';
import { DisasterFeaturesModal } from './components/DisasterFeaturesModal';
import { SimpleView } from './components/SimpleView';
import { GpsMapsPanel } from './components/GpsMapsPanel';
import { LANGUAGE_OPTIONS, TRANSLATIONS, type AppLanguage } from './i18n/translations';
import type { NodeKind } from './types/network';

export function App() {
  const tick = useSimStore((s) => s.tick);
  const simTimeSec = useSimStore((s) => s.simTimeSec);
  const userRole = useSimStore((s) => s.userRole);
  const disaster = useSimStore((s) => s.disaster);
  const seed = useSimStore((s) => s.seed);

  const [lang, setLang] = useState<AppLanguage>('en');
  const [uiMode, setUiMode] = useState<'simple' | 'pro'>('simple');
  const [proMapTab, setProMapTab] = useState<'mesh' | 'gmaps'>('mesh');
  const [deployKind, setDeployKind] = useState<NodeKind | null>(null);
  const [featuresOpen, setFeaturesOpen] = useState(false);

  const t = TRANSLATIONS[lang];

  useEffect(() => {
    const id = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      tick();
    }, 850);
    return () => clearInterval(id);
  }, [tick]);

  return (
    <div className="min-h-screen bg-[#090d16] text-slate-100 flex flex-col">
      {/* Top Header */}
      <header className="border-b border-slate-800/90 bg-[#0b111e]/95 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-rose-600/20 border border-rose-500/50 flex items-center justify-center">
            <Radio className="w-4 h-4 text-rose-400" />
          </div>
          <div>
            <h1 className="text-sm sm:text-base font-extrabold tracking-tight text-slate-100">
              LIFELINE{' '}
              <span className="font-normal text-slate-400 hidden sm:inline">| {t.appSubtitle}</span>
            </h1>
            <div className="text-[11px] text-slate-400 flex items-center gap-2">
              <span className="font-mono">SIM {simTimeSec}s</span>
              <span>·</span>
              <span>SEED #{seed}</span>
              {uiMode === 'pro' && (
                <>
                  <span>·</span>
                  <span className="uppercase text-sky-400 font-semibold">{userRole} VIEW</span>
                </>
              )}
              {disaster !== 'none' && (
                <>
                  <span>·</span>
                  <span className="text-rose-400 font-bold uppercase animate-pulse">
                    {disaster.replace('_', ' ')} ACTIVE
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* 6-Language Selector */}
          <div className="flex items-center gap-1.5 bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs">
            <Globe className="w-3.5 h-3.5 text-sky-400" />
            <select
              value={lang}
              onChange={(e) => setLang(e.target.value as AppLanguage)}
              aria-label="Select Language"
              className="bg-transparent text-slate-100 font-semibold focus:outline-none cursor-pointer"
            >
              {LANGUAGE_OPTIONS.map((opt) => (
                <option key={opt.code} value={opt.code} className="bg-slate-900 text-slate-100">
                  {opt.native} ({opt.label})
                </option>
              ))}
            </select>
          </div>

          {/* Simple / Pro Mode Switcher */}
          <div className="flex items-center gap-1 bg-slate-900 border border-slate-700 rounded-xl p-1 text-xs">
            <button
              onClick={() => setUiMode('simple')}
              className={`px-3 py-1.5 rounded-lg font-semibold flex items-center gap-1.5 cursor-pointer ${
                uiMode === 'simple' ? 'bg-emerald-600 text-white' : 'text-slate-300 hover:text-white'
              }`}
            >
              <LayoutDashboard className="w-3.5 h-3.5" />
              {t.easyMode}
            </button>
            <button
              onClick={() => setUiMode('pro')}
              className={`px-3 py-1.5 rounded-lg font-semibold flex items-center gap-1.5 cursor-pointer ${
                uiMode === 'pro' ? 'bg-sky-600 text-white' : 'text-slate-300 hover:text-white'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              {t.proMode}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 p-3 sm:p-4 max-w-[1680px] w-full mx-auto flex flex-col gap-3">
        {uiMode === 'simple' ? (
          <SimpleView lang={lang} />
        ) : (
          <>
            <JudgeBanner />
            <DisasterControls
              deployKind={deployKind}
              setDeployKind={setDeployKind}
              onOpenFeatures={() => setFeaturesOpen(true)}
            />
            <MetricsBar />
            <CompareBar />

            {/* Main 3-column Control Room Workspace */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 flex-1">
              {/* Left column: Message Composer + Node Inspector */}
              <div className="lg:col-span-3 flex flex-col gap-3 order-2 lg:order-1">
                <MessageComposer />
                {userRole !== 'civilian' && <NodeInspector />}
              </div>

              {/* Center column: Interactive Map + Google Maps & GPS tab */}
              <div className="lg:col-span-6 flex flex-col gap-2 order-1 lg:order-2">
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setProMapTab('mesh')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border flex items-center gap-1.5 cursor-pointer ${
                      proMapTab === 'mesh'
                        ? 'bg-sky-600 border-sky-400 text-white'
                        : 'bg-slate-900 border-slate-700 text-slate-300'
                    }`}
                  >
                    <MapIcon className="w-3.5 h-3.5" />
                    {t.meshMapTab}
                  </button>
                  <button
                    onClick={() => setProMapTab('gmaps')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border flex items-center gap-1.5 cursor-pointer ${
                      proMapTab === 'gmaps'
                        ? 'bg-emerald-600 border-emerald-400 text-white'
                        : 'bg-slate-900 border-slate-700 text-slate-300'
                    }`}
                  >
                    <Compass className="w-3.5 h-3.5" />
                    {t.gmapsTab}
                  </button>
                </div>

                <div className="flex-1 min-h-[460px] lg:min-h-[560px]">
                  {proMapTab === 'mesh' ? (
                    <NetworkMap deployKind={deployKind} onDeployed={() => setDeployKind(null)} />
                  ) : (
                    <GpsMapsPanel lang={lang} />
                  )}
                </div>
              </div>

              {/* Right column: Explainability & Live Narration */}
              <div className="lg:col-span-3 order-3">
                <ExplainabilityPanel />
              </div>
            </div>
          </>
        )}
      </main>

      <DisasterFeaturesModal open={featuresOpen} onClose={() => setFeaturesOpen(false)} />
    </div>
  );
}

export default App;
