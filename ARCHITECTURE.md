# LIFELINE — System Architecture

**LIFELINE: A Disaster-Resilient Emergency Communication Simulator & Rescue Finder**  
Live Demo: https://disastar-beta.vercel.app  
Repository: https://github.com/mohammednabeelcs25-pixel/lifeline-disaster_rescue

---

## 1. High-Level Architecture

LIFELINE runs 100% client-side with an offline-first Service Worker, a deterministic pure-TypeScript simulation engine, Zustand state management, and dual UI modes (**Easy Mode** for citizens & low-literacy users, **Control Room Pro** for responders & hackathon judges).

```mermaid
flowchart TD
  subgraph UI["Presentation Layer (React 19 + Tailwind CSS)"]
    Easy["Easy Mode (SimpleView.tsx)\nSOS / Safe / Voice / 6 Languages"]
    Pro["Control Room Pro\nMap, Inspector, Judge & Compare Modes"]
    GPS["GPS & Rescue Hub\nGoogle Maps + Offline Vector Map"]
    AI["Offline AI Voice Assistant\nNLP Q&A + Auto-Call 112"]
    Media["Emergency Media\nCamera Photo + Video Call"]
    Tools["Field Tools\nMorse 650Hz Audio/Mic + WebSerial LoRa"]
  end

  subgraph State["State & Persistence (Zustand + localStorage)"]
    Store["useSimStore.ts\nMessages, TTL, Retries, ACKs, Narration"]
  end

  subgraph Engine["Deterministic Simulation Engine (Pure TypeScript)"]
    RNG["rng.ts\nMulberry32 Seeded PRNG"]
    Disaster["disasterModel.ts\n7 Disasters + Mobile Data Mules"]
    Power["powerModel.ts\nBattery, Solar, Generator, Eco Mode"]
    Links["linkModel.ts\nPath Loss, Weather Fade, Terrain Ridge LOS"]
    Radios["radios.ts\n10-Tier Fallback Ladder + Payload Adapter + Morse"]
    Router["routingEngine.ts\n5 Algorithms, DTN, SPOF (Tarjan), Explainability"]
    Assistant["aiAssistant.ts\nOffline Emergency NLP & Call Briefing"]
  end

  subgraph Offline["Offline & Location Services"]
    SW["public/sw.js\nNetwork-First Cache Fallback"]
    AutoGPS["useAutoGps.ts + gps.ts\nDevice GPS + Priority Rescue Ranking"]
    Overpass["overpass.ts\nOpenStreetMap Hospital/Police Cache"]
  end

  UI --> Store
  Store --> Disaster
  Store --> Power
  Store --> Links
  Store --> Router
  Router --> Radios
  Disaster --> RNG
  AI --> Assistant
  GPS --> AutoGPS
  GPS --> Overpass
  UI --> SW
```

---

## 2. Channel Fallback Ladder & Graceful Degradation

When primary infrastructure fails, LIFELINE automatically walks down a 10-tier **Channel Fallback Ladder** and adapts/compresses payloads to fit each channel's physical MTU:

| Priority | Channel | Nominal Range | Bitrate | Max Payload | Payload Adaptation |
|---|---|---|---|---|---|
| 1 | **Internet / Fiber** | 25 km | 50 Mbps | 1 MB | Full text + photo intact |
| 2 | **Cellular (4G/5G/SMS)** | 22 km | 10 Mbps | 500 KB | Full text + photo intact |
| 3 | **Wi-Fi / Wi-Fi Direct** | 4.5 km | 12 Mbps | 250 KB | Full text + photo intact |
| 4 | **Bluetooth LE Mesh** | 3.2 km | 125 Kbps | 2 KB | Photo dropped; short text |
| 5 | **LoRa / Meshtastic** | 18 km | 1.2 Kbps | 200 B | Photo dropped; compact packet |
| 6 | **VHF / UHF APRS** | 32 km | 9.6 Kbps | 512 B | Compact responder packet |
| 7 | **HF (JS8Call / Winlink)** | 150 km | 65 bps | 64 B | Structured header (`P0:SOS@ID HC=N`) |
| 8 | **Satellite Messenger** | 200 km | 2.4 Kbps | 160 B | Short emergency packet |
| 9 | **FM Community Broadcast** | 55 km | 1.2 Kbps | 256 B | One-way official alert downlink |
| 10 | **Acoustic / Morse / Flash** | 4.0 km | 4 bps | 28 B | `... --- ...` audio/light code |

---

## 3. Routing Engine & Explainability (`src/engine/routingEngine.ts`)

1. **5 Switchable Algorithms**:
   - `priority_multi_metric`: Balances latency, link quality, packet loss, congestion, and battery.
   - `shortest_path`: Latency-weighted Dijkstra.
   - `battery_aware`: Penalizes/avoids nodes under 15% battery.
   - `store_and_forward` (DTN): Buffers messages at isolated nodes until a link returns or a mobile data mule (**Relay Drone**, **Rescue Boat**, **Rescue Van**) picks them up within 6.5 km.
   - `flood_epidemic`: Broadcast mesh with TTL decrement and duplicate suppression.
2. **Topology & SPOF Analysis**:
   - **Connected Components (BFS)**: Identifies isolated clusters and cut-off population counts.
   - **Articulation Points (Tarjan's Algorithm)**: Detects Single Points of Failure (SPOFs) and bridge links, generating actionable repeater/drone placement recommendations.
3. **Plain-English Explainability**:
   - Every message produces a `RoutingExplanation` containing the chosen channel, rejected alternatives (e.g. dead towers, low-battery nodes), estimated delay, delivery probability, contingency plan, and step-by-step replay trace.

---

## 4. Offline-First, GPS & Accessibility Layer

- **Service Worker (`public/sw.js`) & Manifest (`public/manifest.webmanifest`)**: Caches application shell and assets for offline execution.
- **Auto-GPS (`src/utils/useAutoGps.ts`)**: Reads device GPS online or offline via `navigator.geolocation` and caches the last known coordinates in `localStorage`.
- **Priority Rescue Ranking (`src/utils/gps.ts`, `src/utils/overpass.ts`)**: Ranks Hospitals & Rescue HQ (`P0`), Police & Fire (`P1`), Shelters (`P2`), and NGOs (`P3`) by priority and Haversine distance; queries OpenStreetMap Overpass API when online and caches results for offline use.
- **Offline Vector GPS Map (`src/components/OfflineRescueMap.tsx`)**: Renders compass bearings, distance rings, and turn-by-turn spoken guidance with zero internet.
- **6-Language Accessibility (`src/i18n/translations.ts`)**: Full UI + Web Speech API TTS/STT in **English, Hindi, Tamil, Kannada, Malayalam, and Telugu**, plus **Offline SMS (`sms:112`)**, **650 Hz Morse Audio/Mic Decoder**, and **Camera Photo / Video Call**.

---

## 5. Folder Structure

```text
disastar/
├── public/
│   ├── manifest.webmanifest       # PWA manifest
│   └── sw.js                      # Offline Service Worker
├── src/
│   ├── data/
│   │   ├── scenarios.json         # 5 preset disaster scenarios
│   │   └── seedRegion.ts          # 40-node City + Coast + Hill region
│   ├── engine/
│   │   ├── __tests__/routingEngine.test.ts
│   │   ├── aiAssistant.ts         # Offline emergency NLP + call briefing
│   │   ├── disasterModel.ts       # Progressive disasters + mobile mules
│   │   ├── linkModel.ts           # Path loss, weather & terrain ridge LOS
│   │   ├── powerModel.ts          # Battery, solar, generator & eco advisor
│   │   ├── radios.ts              # 10 radio specs, payload adapter & Morse
│   │   ├── rng.ts                 # Deterministic Mulberry32 PRNG
│   │   └── routingEngine.ts       # 5 routing algorithms, DTN & SPOF
│   ├── i18n/translations.ts       # 6-language UI + voice localization
│   ├── store/useSimStore.ts       # Zustand store + TTL/ACK + persistence
│   ├── types/network.ts           # Core TypeScript interfaces
│   ├── utils/
│   │   ├── gps.ts                 # Haversine, Google Maps & priority sort
│   │   ├── overpass.ts            # OpenStreetMap rescue POIs + cache
│   │   └── useAutoGps.ts          # Online/offline auto-GPS hook
│   └── components/                # Easy Mode, Control Room Pro & Field UI
├── ARCHITECTURE.md
├── README.md
└── vercel.json
```
