import { encodeMorse } from '../engine/radios';

export interface MorseBlinkHandle {
  stop: () => void;
}

/**
 * Plays 650 Hz Morse audio tones AND pulses the phone's real rear LED flashlight
 * (via MediaTrackConstraints `{ torch: true }`) when supported by the mobile browser.
 * Falls back gracefully to the `onFlashChange` visual strobe on devices without a hardware torch.
 */
export async function playMorseWithFlashlight(params: {
  text: string;
  onFlashChange: (on: boolean) => void;
  onHardwareTorchStatus?: (status: 'torch' | 'screen_fallback') => void;
  onComplete?: () => void;
}): Promise<MorseBlinkHandle> {
  const { text, onFlashChange, onHardwareTorchStatus, onComplete } = params;
  const code = encodeMorse(text);

  let stopped = false;
  let torchTrack: MediaStreamTrack | null = null;
  let torchStream: MediaStream | null = null;
  let hasHardwareTorch = false;

  // Try to acquire rear camera torch on mobile devices
  if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
    try {
      torchStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
      });
      const track = torchStream.getVideoTracks()[0];
      if (track) {
        const caps = track.getCapabilities?.() as { torch?: boolean } | undefined;
        if (caps && caps.torch) {
          torchTrack = track;
          hasHardwareTorch = true;
        } else {
          // Device has camera but no torch capability; release camera immediately
          torchStream.getTracks().forEach((t) => t.stop());
          torchStream = null;
        }
      }
    } catch {
      // Camera permission denied or unavailable; continue with audio + screen flash
    }
  }

  onHardwareTorchStatus?.(hasHardwareTorch ? 'torch' : 'screen_fallback');

  const setTorch = async (on: boolean) => {
    onFlashChange(on);
    if (torchTrack) {
      try {
        await torchTrack.applyConstraints({
          advanced: [{ torch: on } as unknown as MediaTrackConstraintSet],
        });
      } catch {
        // Ignore transient constraint errors
      }
    }
  };

  // Setup Web Audio 650Hz oscillator
  let audioCtx: AudioContext | null = null;
  if (typeof window !== 'undefined') {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (AudioCtx) {
      audioCtx = new AudioCtx();
    }
  }

  const sleep = (ms: number) => new Promise((res) => setTimeout(res, ms));

  const cleanup = () => {
    stopped = true;
    onFlashChange(false);
    if (torchTrack) {
      torchTrack
        .applyConstraints({ advanced: [{ torch: false } as unknown as MediaTrackConstraintSet] })
        .catch(() => {});
    }
    torchStream?.getTracks().forEach((t) => t.stop());
    torchStream = null;
    torchTrack = null;
    audioCtx?.close().catch(() => {});
    audioCtx = null;
    onComplete?.();
  };

  const dotMs = 110;

  (async () => {
    try {
      for (const ch of code) {
        if (stopped) break;
        if (ch === '.' || ch === '-') {
          const durMs = ch === '.' ? dotMs : dotMs * 3;
          await setTorch(true);
          if (audioCtx) {
            const osc = audioCtx.createOscillator();
            const gain = audioCtx.createGain();
            osc.type = 'sine';
            osc.frequency.value = 650;
            gain.gain.setValueAtTime(0.28, audioCtx.currentTime);
            osc.connect(gain);
            gain.connect(audioCtx.destination);
            osc.start();
            osc.stop(audioCtx.currentTime + durMs / 1000);
          }
          await sleep(durMs);
          await setTorch(false);
          await sleep(dotMs);
        } else if (ch === ' ') {
          await sleep(dotMs * 2);
        } else if (ch === '/') {
          await sleep(dotMs * 4);
        }
      }
    } finally {
      cleanup();
    }
  })();

  return { stop: cleanup };
}
