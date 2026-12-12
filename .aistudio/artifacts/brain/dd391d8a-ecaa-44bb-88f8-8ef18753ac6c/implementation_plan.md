# Shuto Night Runners — 3D Fleet Expansion, Kinetic Crash Physics, Zero-Phasing & Tactical MPH Overhaul

A comprehensive upgrade adding ten new 3D GLB vehicles (including upgraded RX-7 FD3S, upgraded AE86 Trueno, six new playable street/race chassis, and two dedicated police pursuit cruisers), authentic mass- and boost-calibrated collision physics with chain-reaction pileups, zero-phasing road/wall/vehicle boundaries, global MPH telemetry, and a tactical highway radar minimap.

---

## User Review & Critical Decisions

- **Garage Fleet Integration (Confirmed)**: Upgrade the existing RX-7 FD3S and AE86 Trueno to dedicated high-detail 3D GLB models, retain the Ferrari F40, and add all six additional street/sport/race GLB models as selectable playable cars.
- **Dedicated Police Pursuit Fleet**: Assign both police cruiser GLB models exclusively to Cops & Robbers cop players, AI patrol cruisers, and highway pursuit units with functioning roof lightbars and siren strobes.
- **Minimap Style (Confirmed)**: Upgrade the lower-left radar into a tactical highway radar featuring directional vehicle chevrons/icons and live cop pursuit alert indicators.
- **Unit Conversion (Confirmed)**: Replace KM/H with **MPH** across the driving HUD speedometer, Garage dyno specs, speed-trap banners, and scoring/flow speed thresholds while keeping underlying world-space metric simulation accurate.

---

## 1. Overview & Core Concept

This milestone bridges the gap between high-detail 3D car craftsmanship and visceral midnight highway physics:

1. **Unified 3D GLB Fleet & Police Cruisers**: Replace legacy voxel bodies for the RX-7 and AE86, introduce six distinct new 3D models (`Grotti Cheetah Classic`, `JDM Sport '99`, `Kiri '94 Racemod`, `Low-Poly Cruiser`, `NFR '90`, and `Thunderbolt '96`), and outfit Cops & Robbers law enforcement with `Cop Car Gallo '99` and `Cop Car Thunderbolt '96`.
2. **Kinetic Momentum, Mass & Chain-Reaction Crashes**: Collision severity scales cleanly with closing velocity, active boost (NOS) kinetic multiplier, and real vehicle mass tiers. Light scrapes nudge without flinging cars; multi-ton semi trucks, buses, and box trucks resist small-car impacts realistically; high-energy crashes transfer momentum into secondary traffic to trigger authentic pileups.
3. **Zero Phasing Across Cars, Walls, Wheels & Players**:
   - Crashing NPCs collide solidly with neighboring traffic instead of passing through them.
   - Spinning cars compute yaw-projected bounding extents against highway guardrails so bumpers never poke through concrete barriers.
   - Remote racers, AI bots, and the player maintain strict solid separation against normal and spinning traffic.
   - All procedural and GLB tires are grounded strictly at road height (`y >= 0`) with pitch clearance so wheels never sink beneath the asphalt.
4. **Clean Traffic Lighting**: Eliminate erratic hazard-light toggling on cruising AI racers and restrict traffic hazard flashers strictly to genuine moderate-to-heavy crashes.
5. **Global MPH & Tactical Radar**: Convert every speed readout, dyno figure, and bonus threshold to MPH and replace static dots on the minimap with a high-contrast tactical radar showing vehicle headings, oncoming threats, and pulsing police alerts.

---

## 2. User Experience & Visual Design

- **3D Showroom & Cockpit Parity**: Every GLB model auto-aligns to a consistent forward heading (`-Z`), scales cleanly to authentic Shuto lane proportions, mounts wheel pivots for smooth steering and rolling animation, binds customizable body paint/headlights/brakelights, and maps a stable, vibration-free first-person driver cockpit camera.
- **Police Pursuit Presence**: Cop cars feature synced red/blue roof lightbar illumination casting pools onto wet asphalt and flanking traffic during Cops & Robbers chases.
- **MPH Telemetry & HUD Craft**:
  - Tabular numeric speedometer (`MPH`), crisp pixel-arc tachometer, Garage dyno curves (`Top Speed MPH`), speed-trap alerts, and overtake callouts.
  - Lower-left **Tactical Highway Radar**: Semi-transparent dark cockpit glass panel displaying lane markers, curved highway projection, directional chevrons oriented by each car's heading/lane direction, distinct rival/robber tags, and pulsing red/blue directional siren rings when police cruisers close within pursuit range.

---

## 3. Key Product Decisions & Trade-Offs

| Area | Decision | Trade-Off & Rationale |
|---|---|---|
| **GLB Multi-Model Pipeline** | Build a unified GLB model registry that inspects node/mesh names and tire bounding boxes on load, caching normalized clones and lightweight LOD geometries. | Avoids bespoke per-car boilerplate while guaranteeing exact tire-to-road grounding, front-wheel steering separation, and zero wheel sink across all eleven GLBs. |
| **Kinetic Mass & Chain Physics** | Replace the flat impulse floor (`0.38` min severity + `4.2 m/s` base kick) with continuous `m1 / (m1 + m2)` momentum impulse, NOS energy multiplier, and an NPC-vs-NPC spatial collision pass for spinning cars. | Light taps feel crisp and controllable instead of arcade flinging; trucks feel heavy and planted; secondary pileups emerge naturally without overwhelming CPU budgets. |
| **Yaw-Aware Wall & Road Clamping** | Compute dynamic half-width via `|cos(yaw)| * w/2 + |sin(yaw)| * l/2` on lateral barrier contact, and anchor GLB models by lowest tire vertex rather than whole-chassis bounds. | Prevents rotated noses/tails from clipping through guardrails and stops low splitters or oversized wheels from dipping below the road deck. |
| **Simulation Metric vs MPH Display** | Preserve internal metric `m/s` distance, car spacing, and physics integration while converting HUD displays, Garage stats, and scoring/flow thresholds cleanly to **MPH**. | Guarantees physical 1:1 road scale, car length ratios, and wheel rotation speeds remain exact while every player-facing speed figure is natively in MPH. |

---

## 4. Technical Architecture & Data Strategy

```
┌───────────────────────────────────────────────────────────────────────────┐
│                         3D ASSET & RIGGING PIPELINE                       │
│                                                                           │
│  [11 GLB Models] ─▶ Auto-Orient (-Z Forward) & Tire-Bottom Grounding      │
│         │           ├─ Split Steering Wheels & Paint/Glass/Light Groups   │
│         │           ├─ Attach Cop Roof Lightbars & Strobe Emissives       │
│         └─────────▶ Cached Showroom, Player, Rival & Cop Instances        │
└───────────────────────────────────────┬───────────────────────────────────┘
                                        │
        ┌───────────────────────────────┴───────────────────────────────┐
        ▼                                                               ▼
┌───────────────────────────────────────┐ ┌─────────────────────────────────┐
│    KINETIC CRASH & ZERO-PHASE CORE    │ │   MPH TELEMETRY & RADAR HUD     │
│                                       │ │                                 │
│  • Vehicle Mass Table (0.85t – 18t)   │ │  • Unified MPH Speed & Dyno     │
│  • Rel. Velocity + Boost Multiplier   │ │  • MPH Scoring / Flow Tiers     │
│  • NPC-vs-NPC Pileup Impulse Solver   │ │  • Tactical Lower-Left Radar:   │
│  • Yaw-Projected Guardrail Bounds     │ │     - Heading Chevrons          │
│  • Rival / Player / Traffic Solidity  │ │     - Oncoming & Rival Locks    │
│  • Crash-Only Hazard Flasher Trigger  │ │     - Cop Siren Proximity Rings │
└───────────────────────────────────────┘ └─────────────────────────────────┘
```

### Core Systems & Verification Plan
- **Asset Verification**: Download and validate binary integrity of all ten new GLB assets, inspect each model's internal axis orientation, scale, wheel pivots, and tire-to-road bottom offset before wiring them into the garage and cop spawners.
- **Deterministic Simulation Tests**: Extend the automated physics and scoring test suite to verify mass-weighted impact response (light scrape vs boosted ram vs heavy semi truck), NPC-to-NPC secondary crash propagation, yaw-projected barrier containment, road wheel grounding bounds, crash-only hazard activation, and MPH threshold conversions.
- **Visual & Gameplay Verification**: Verify the compiled application in headless browser tooling across Garage previews (RX-7, AE86, F40, all six new models), Cops & Robbers cop cruisers, tire-road contact, MPH gauges, tactical radar rendering, and live highway collisions.
