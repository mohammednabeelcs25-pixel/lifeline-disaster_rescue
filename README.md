# LIFELINE — Disaster-Resilient Emergency Communication Simulator

LIFELINE is a single-page interactive control-room simulator demonstrating how emergency communications survive when cell towers, fiber, and the power grid fail — by automatically degrading across a **Channel Fallback Ladder** and explaining every routing decision in plain English.

## Setup & Running Locally

```bash
npm install
npm run dev      # Start Vite dev server
npm test         # Run Vitest unit tests
npm run build    # Type-check & build production bundle
```

## Architecture

```mermaid
flowchart LR
  UI["Control Room UI (React + Tailwind + SVG Map)"] --> Store["Zustand Simulation Store"]
  Store --> Disaster["Disaster & Weather Model"]
  Store --> Power["Power & Solar/Generator Model"]
  Store --> Links["RF Path Loss & Link Builder"]
  Links --> Router["Explainable Routing Engine"]
  Router --> Ladder["Channel Fallback Ladder + Payload Adapter"]
```

### Core Modules
- `src/types/network.ts` — Strongly typed nodes, 10 radio channels, messages, metrics, hazards, and explanations.
- `src/engine/radios.ts` — Realistic radio parameters (Internet, Cellular, Wi-Fi, BLE, LoRa, VHF, HF, Satellite, FM Broadcast, Acoustic/Morse) + graceful payload compression/adaptation.
- `src/engine/linkModel.ts` — Distance-based path loss, antenna height/elevation bonus, rain/wind/flood/landslide attenuation.
- `src/engine/routingEngine.ts` — 5 switchable routing algorithms (`priority_multi_metric`, `shortest_path`, `battery_aware`, `store_and_forward`, `flood_epidemic`), connected-components & Tarjan articulation-point (SPOF) analysis, and plain-English "Why this route?" generation.
- `src/engine/powerModel.ts` — Battery drain per radio, diurnal solar charging, generator fuel, and Battery-Saver Advisor.
- `src/data/seedRegion.ts` & `src/data/scenarios.json` — 40-node region (City + Coast + Hill villages) and 5 preset disaster scenarios.

## Algorithms & Fallback Ladder

1. **Channel Fallback Ladder**: `Internet → Cellular → Wi-Fi → BLE → LoRa → VHF → HF → Satellite → FM Broadcast → Acoustic/Morse`.
2. **Graceful Payload Adaptation**: Rich messages with photos on Wi-Fi/Cellular automatically drop media and compress to ≤200 B on LoRa, ≤64 B on HF, or ≤28 B Morse packets on Acoustic/Flashlight.
3. **Store-and-Forward (DTN)**: When an area is completely isolated, packets buffer locally and are picked up by mobile data mules (Relay Drones, Rescue Boats, Rescue Vans) patrolling waypoints.

## Assumptions & Limitations
- This is a deterministic client-side simulation modeling realistic RF characteristics (range, bitrate, latency, weather fade, battery draw) for demonstration and planning; it does not transmit real RF packets.
- Map coordinates use a 10 px = 1 km scale across a 100 km × 65 km synthetic coastal-metro-hill region.
