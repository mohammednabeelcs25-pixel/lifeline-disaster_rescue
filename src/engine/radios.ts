import type { AdaptationInfo, MessageType, PriorityLevel, RadioSpec, RadioType } from '../types/network';

/**
 * Channel Fallback Ladder ordered from highest bandwidth/preferred to ultra-last-resort.
 * Color-blind safe palette (Okabe-Ito inspired).
 */
export const RADIO_SPECS: Record<RadioType, RadioSpec> = {
  internet: {
    type: 'internet',
    label: 'Fiber / Broadband Internet',
    shortLabel: 'INET',
    fallbackOrder: 1,
    rangeKm: 25,
    bandwidthBps: 50_000_000,
    latencyMs: 25,
    powerDrawPerTx: 0.05,
    idleDrainPerHour: 1.5,
    baseLoss: 0.005,
    maxPayloadBytes: 1_000_000,
    requiresBackhaul: true,
    color: '#38bdf8', // sky-400
    description: 'High-speed fiber/ISP backhaul. Fails first during power/cyber/flood events.',
  },
  cellular: {
    type: 'cellular',
    label: 'Cellular (4G / 5G / SMS)',
    shortLabel: 'CELL',
    fallbackOrder: 2,
    rangeKm: 22,
    bandwidthBps: 10_000_000,
    latencyMs: 60,
    powerDrawPerTx: 0.2,
    idleDrainPerHour: 2.2,
    baseLoss: 0.02,
    maxPayloadBytes: 500_000,
    requiresBackhaul: true,
    color: '#22d3ee', // cyan-400
    description: '4G/5G/SMS via cell towers. Depends on tower power & ISP backhaul.',
  },
  wifi: {
    type: 'wifi',
    label: 'Wi-Fi / Wi-Fi Direct',
    shortLabel: 'WIFI',
    fallbackOrder: 3,
    rangeKm: 4.5, // Scaled for neighborhood/campus mesh & directional relays
    bandwidthBps: 12_000_000,
    latencyMs: 35,
    powerDrawPerTx: 0.15,
    idleDrainPerHour: 1.8,
    baseLoss: 0.03,
    maxPayloadBytes: 250_000,
    color: '#34d399', // emerald-400
    description: 'Short-range local wireless & Wi-Fi Direct peer-to-peer mesh.',
  },
  ble: {
    type: 'ble',
    label: 'Bluetooth LE Mesh',
    shortLabel: 'BLE',
    fallbackOrder: 4,
    rangeKm: 3.2, // Scaled so nearby urban/village phones can form dense BLE hops
    bandwidthBps: 125_000,
    latencyMs: 180,
    powerDrawPerTx: 0.04,
    idleDrainPerHour: 0.4,
    baseLoss: 0.05,
    maxPayloadBytes: 2048,
    color: '#a78bfa', // violet-400
    description: 'Ultra-low-power phone-to-phone mesh over short distances.',
  },
  lora: {
    type: 'lora',
    label: 'LoRa / Meshtastic (868/915 MHz)',
    shortLabel: 'LoRa',
    fallbackOrder: 5,
    rangeKm: 18,
    bandwidthBps: 1_200,
    latencyMs: 900,
    powerDrawPerTx: 0.06,
    idleDrainPerHour: 0.25,
    baseLoss: 0.06,
    maxPayloadBytes: 200,
    color: '#f59e0b', // amber-500
    description: 'Long-range (2–18 km), tiny payload (~200 B), very low power off-grid mesh.',
  },
  vhf: {
    type: 'vhf',
    label: 'VHF / UHF Radio (APRS / Packet)',
    shortLabel: 'VHF',
    fallbackOrder: 6,
    rangeKm: 32,
    bandwidthBps: 9_600,
    latencyMs: 650,
    powerDrawPerTx: 0.45,
    idleDrainPerHour: 1.1,
    baseLoss: 0.07,
    maxPayloadBytes: 512,
    color: '#fb923c', // orange-400
    description: 'Responder & ham VHF/UHF handheld/mobile packet radio (5–35 km).',
  },
  hf: {
    type: 'hf',
    label: 'HF Amateur Radio (JS8Call / Winlink)',
    shortLabel: 'HF',
    fallbackOrder: 7,
    rangeKm: 150,
    bandwidthBps: 65,
    latencyMs: 4500,
    powerDrawPerTx: 1.1,
    idleDrainPerHour: 1.6,
    baseLoss: 0.14,
    maxPayloadBytes: 64,
    color: '#f472b6', // pink-400
    description: 'Regional skywave/NVIS HF radio; reaches 100+ km at tens of bps.',
  },
  satellite: {
    type: 'satellite',
    label: 'Satellite Messenger (Iridium / LEO)',
    shortLabel: 'SAT',
    fallbackOrder: 8,
    rangeKm: 200,
    bandwidthBps: 2_400,
    latencyMs: 2200,
    powerDrawPerTx: 0.9,
    idleDrainPerHour: 1.2,
    baseLoss: 0.08,
    maxPayloadBytes: 160,
    color: '#60a5fa', // blue-400
    description: 'Global satellite uplink with limited quota & weather sensitivity.',
  },
  fm_broadcast: {
    type: 'fm_broadcast',
    label: 'FM / AM Community Broadcast',
    shortLabel: 'FM',
    fallbackOrder: 9,
    rangeKm: 55,
    bandwidthBps: 1_200,
    latencyMs: 300,
    powerDrawPerTx: 1.5,
    idleDrainPerHour: 2.5,
    baseLoss: 0.03,
    maxPayloadBytes: 256,
    oneWayOnly: true,
    color: '#e879f9', // fuchsia-400
    description: 'One-way downlink for official emergency alerts to any battery radio.',
  },
  acoustic: {
    type: 'acoustic',
    label: 'Acoustic / Morse / Flashlight',
    shortLabel: 'MORSE',
    fallbackOrder: 10,
    rangeKm: 4.0,
    bandwidthBps: 4,
    latencyMs: 8000,
    powerDrawPerTx: 0.02,
    idleDrainPerHour: 0.05,
    baseLoss: 0.18,
    maxPayloadBytes: 28,
    color: '#facc15', // yellow-400
    description: 'Ultra-last-resort ~4 bps line-of-sight audio tones or light flashes.',
  },
};

export const FALLBACK_LADDER: RadioType[] = Object.values(RADIO_SPECS)
  .sort((a, b) => a.fallbackOrder - b.fallbackOrder)
  .map((r) => r.type);

const MORSE_TABLE: Record<string, string> = {
  A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.',
  G: '--.', H: '....', I: '..', J: '.---', K: '-.-', L: '.-..',
  M: '--', N: '-.', O: '---', P: '.--.', Q: '--.-', R: '.-.',
  S: '...', T: '-', U: '..-', V: '...-', W: '.--', X: '-..-',
  Y: '-.--', Z: '--..',
  '0': '-----', '1': '.----', '2': '..---', '3': '...--', '4': '....-',
  '5': '.....', '6': '-....', '7': '--...', '8': '---..', '9': '----.',
  '/': '-..-.', '-': '-....-', '.': '.-.-.-', ' ': '/',
};

export function encodeMorse(text: string): string {
  return text
    .toUpperCase()
    .split('')
    .map((ch) => MORSE_TABLE[ch] ?? '')
    .filter(Boolean)
    .join(' ');
}

const REVERSE_MORSE_TABLE: Record<string, string> = Object.fromEntries(
  Object.entries(MORSE_TABLE).map(([char, code]) => [code, char])
);

/** Decodes space-separated Morse tokens (with '/' for word spaces) back to ASCII text. */
export function decodeMorse(morse: string): string {
  return morse
    .trim()
    .split(/\s+/)
    .map((token) => (token === '/' ? ' ' : REVERSE_MORSE_TABLE[token] ?? '?'))
    .join('');
}

/**
 * Gracefully adapts/compresses a message payload to fit the chosen radio channel.
 * Produces a human-readable explanation of what was dropped or compressed.
 */
export function adaptMessageForChannel(params: {
  content: string;
  hasPhoto: boolean;
  type: MessageType;
  priority: PriorityLevel;
  sourceId: string;
  headCount?: number;
  channel: RadioType;
}): AdaptationInfo {
  const { content, hasPhoto, type, priority, sourceId, headCount, channel } = params;
  const spec = RADIO_SPECS[channel];
  const baseTextBytes = new TextEncoder().encode(content).length;
  const originalBytes = baseTextBytes + (hasPhoto ? 185_000 : 0);

  if (spec.maxPayloadBytes >= 10_000) {
    return {
      originalBytes,
      adaptedBytes: originalBytes,
      format: 'rich_media',
      summary: hasPhoto
        ? `Full payload (${(originalBytes / 1024).toFixed(0)} KB incl. photo) sent intact on ${spec.shortLabel}.`
        : `Full text (${originalBytes} B) sent intact on ${spec.shortLabel}.`,
      encodedPayload: content,
    };
  }

  if (channel === 'acoustic') {
    const code = `${priority}|${type.slice(0, 3).toUpperCase()}|${sourceId}|N${headCount ?? 1}`;
    const morse = encodeMorse(code);
    const bytes = Math.min(spec.maxPayloadBytes, code.length);
    return {
      originalBytes,
      adaptedBytes: bytes,
      format: 'morse_code',
      summary: `${hasPhoto ? 'Photo dropped; ' : ''}compressed to ${bytes}-byte Morse beacon (${code}).`,
      encodedPayload: `${code}  [${morse}]`,
    };
  }

  if (spec.maxPayloadBytes <= 64) {
    // HF / tiny packet
    const compact = `${priority}:${type.slice(0, 4).toUpperCase()}@${sourceId} HC=${headCount ?? 1} ${content.slice(0, 22)}`.slice(
      0,
      spec.maxPayloadBytes
    );
    return {
      originalBytes,
      adaptedBytes: compact.length,
      format: 'compact_packet',
      summary: `${hasPhoto ? 'Photo dropped, ' : ''}message compressed to ${compact.length}-byte structured ${spec.shortLabel} packet.`,
      encodedPayload: compact,
    };
  }

  // LoRa / Satellite / BLE / VHF / FM
  const maxTextLen = Math.max(24, spec.maxPayloadBytes - 24);
  const trimmed = content.length > maxTextLen ? `${content.slice(0, maxTextLen - 3)}...` : content;
  const packet = `[${priority}|${sourceId}|HC:${headCount ?? 1}] ${trimmed}`;
  const adaptedBytes = Math.min(spec.maxPayloadBytes, new TextEncoder().encode(packet).length);

  return {
    originalBytes,
    adaptedBytes,
    format: 'short_text',
    summary: hasPhoto
      ? `Photo dropped, message compressed to ${adaptedBytes} bytes for ${spec.shortLabel}.`
      : adaptedBytes < originalBytes
        ? `Text compressed from ${originalBytes} B to ${adaptedBytes} B for ${spec.shortLabel}.`
        : `Formatted as ${adaptedBytes}-byte ${spec.shortLabel} packet.`,
    encodedPayload: packet,
  };
}
