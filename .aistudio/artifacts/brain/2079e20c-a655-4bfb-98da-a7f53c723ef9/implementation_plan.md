# Center Every 3D Car in Garage & Gameplay

Every playable car, rival car, and police cruiser will be anchored on its true wheel-track and main-chassis centerline rather than asymmetric trim or individual sub-meshes. This eliminates the lateral and front-to-back shifts seen on models such as the Ferrari F40, Grotti Cheetah, AE86 Trueno, and Thunderbolt 96 both on the Garage turntable circle and on the highway.

---

### User Review & Critical Decisions

> [!IMPORTANT] All centering fixes follow your confirmed preference to anchor every car on its wheels and main chassis rather than raw outer bounding boxes, ensuring symmetric rotation on the Garage circle and true lane centering in gameplay.

- **Confirmed Decision 1 — Wheel & Chassis Symmetry Anchor**: Each 3D model is centered horizontally and fore-to-aft using the midpoint of its four wheels (and, where wheels are merged into the body hull, the union of its main painted body meshes), preventing single-side mirrors, exhausts, or asymmetric sub-panels from pulling the car off-center.
- **Confirmed Decision 2 — Keep Garage Circle Framing Intact**: The Garage turntable rings, lighting target, and car origin remain locked together at `(0, 0, 0)` so spinning the camera 360° orbits the exact center of the car inside the glowing circular plinth without shifting the car off the ring.

---

### 1. Overview & Core Concept

- **What It Does**: Automatically computes a stable, symmetric `(X, Z)` origin for all 11 3D car models—including player racers, traffic-style models, and police interceptors—while keeping procedural vehicles, underglow planes, ground shadows, exhaust flames, tire smoke, and cockpit eye cameras aligned to the exact same centerline.
- **Target Audience / Persona**: Players inspecting builds on the Garage turntable and weaving through Shuto Expressway traffic in 3rd-person chase or 1st-person cockpit view.
- **Key Value**: Every car sits squarely inside the inner orange and outer cyan turntable rings when spinning 360°, and lines up cleanly beneath its `[P1]` tag, ground shadow, neon underglow, and rear exhaust flames while driving.

---

### 2. User Experience & Visual Design

- **Key User Flows**:
  1. **Garage Turntable Inspection**: Switching between any chassis (including Ferrari F40, Grotti Cheetah, RX-7 FD3S, AE86 Trueno, Gallo 99 GT, Kiri 94 Race, Retro Wangan, NFR 90 Turbo, and Thunderbolt 96) places the car's four tires symmetrically inside the concentric circular rings and rotates the car around its own center when dragging 360° or toggling auto-spin.
  2. **Highway Driving (Chase & Cockpit)**: Entering gameplay keeps the car centered behind the chase camera, centered over its shadow and underglow cone, aligned with rear exhaust flames and twin tire smoke plumes, and positions the Ferrari F40 and Grotti Cheetah built-in cockpit cameras directly behind the steering wheel.
  3. **Multiplayer & Cops vs Robbers**: Remote rivals and Police interceptors sit squarely inside their highway lanes without lateral offset against lane markings or projected player name badges.
- **Visual Identity & Theme**:
  - Preserves the existing retro-arcade night palette (`#0a0f1c` HUD surfaces, `#38bdf8` cyan turntable outer ring, `#f97316` orange inner ring, `#fde047` amber dyno accents), crisp pixel/retro typography, and unobstructed 3D viewport framing between the left customization drawer and right Live Dyno Specs panel.
- **Interactive Feedback & Motion**:
  - Zero jarring jumps when switching between Garage cars or entering/exiting first-person cockpit; smooth wheel spin, front steering pivot centering, and stance ride-height drops remain synchronized with the corrected `(X, Z)` origin.

---

### 3. Key Product Decisions & Trade-Offs

- **Decision 1 — Replace Single-Mesh Overwrite with Wheel-First & Union-Bounds Centering**:
  - *Chosen Approach*: Compute a wheel union bounding box across all four corner wheel assemblies first; fall back to the union bounding box of main painted body meshes (and never let a single smaller asymmetric panel overwrite the whole car's center).
  - *Why*: Previously, iterating over painted meshes and overwriting the horizontal center on every match caused multi-mesh cars like the Ferrari F40 (`~0.77 m` shift) and Grotti Cheetah (`~0.84 m` shift) to snap to the center of whichever side fender or quarter panel came last. Meanwhile, centering on raw overall bounds allowed one-sided exhaust tips or mirrors to pull cars like the AE86 off the turntable circle.
  - *Alternatives Considered*: Per-model hardcoded manual `(X, Z)` offsets—rejected because a deterministic geometry-driven anchor handles all 11 existing models and any future assets automatically without magic constants.
- **Decision 2 — Anchor Both X (Track Width) and Z (Wheelbase Midpoint) Before Rig Extraction**:
  - *Chosen Approach*: Apply the computed `(X, Z)` centering offset to the raw normalized model before wheel-pivot extraction, rear flame anchor calculation (`rearZ`), and steering-wheel cockpit eye detection.
  - *Why*: Translating the model first guarantees that extracted wheel pivots, brake calipers, rear afterburner flame cones, ground glow, and first-person cockpit eye coordinates all inherit the exact same centered coordinate system automatically.
  - *Alternatives Considered*: Offsetting the Garage rig independently of gameplay—rejected because the car must share one unified center across both the turntable circle and highway lanes.

---

### 4. Technical Architecture & Data Strategy *(Technical Reference)*

- **Architecture & Component Diagram**:

```
┌───────────────────────────────────────────────────────────────────┐
│                   3D Model Normalization Pipeline                 │
├───────────────────────────────────────────────────────────────────┤
│  1. Orient & Strip Floor Planes ──► 2. Split Shared Blinkers      │
│                                                                   │
│  3. Compute Symmetric Anchor (X, Z):                              │
│     ├─ Primary: Union Box of 4 Corner Wheel Assemblies            │
│     ├─ Secondary: Union Box of Main Painted Body Hulls            │
│     └─ Fallback: Full Normalized Geometry Center                  │
│                                                                   │
│  4. Scale Uniformly & Shift Model (-anchorX, floorY, -anchorZ)    │
│                                                                   │
│  5. Derive Synced Rig Metadata from Centered Model:               │
│     ├─ Symmetric Wheel Spin & Front Steer Pivots                  │
│     ├─ Built-in Cockpit Driver Eye Offset                         │
│     └─ Exact Rear Bumper Position (rearZ)                         │
└───────────────────────────────┬───────────────────────────────────┘
                                │
          ┌─────────────────────┴─────────────────────┐
          ▼                                           ▼
┌───────────────────────────┐           ┌───────────────────────────┐
│  Garage Turntable Bay     │           │  Highway Gameplay Scene   │
├───────────────────────────┤           ├───────────────────────────┤
│ • Car & Rings at (0,0,0)  │           │ • Player & Rivals at Lane │
│ • 360° Orbit & Auto-Spin  │           │ • Shadow, Underglow &     │
│ • Symmetric Wheel Plinth  │           │   Flames Centered at X=0  │
│   Clearance               │           │ • Chase & Cockpit Aligned │
└───────────────────────────┘           └───────────────────────────┘
```

- **Data Model & State**:
  - Pure geometric centering helper computes `{ centerX, centerZ, source }` deterministically from a normalized Three.js `Object3D` hierarchy and model family classification, enabling automated unit-test verification across synthetic symmetric/asymmetric multi-mesh car fixtures as well as real GLB hierarchies.
- **Interactive Component & State Mapping**:
  - Switching car models, wheels, stance, or paint in the Garage triggers rig rebuilds against the cached centered template so the turntable car remains locked on the ring center during live customization.
  - Entering gameplay or toggling cockpit view uses the corrected `driverEyeLocalPos`, `rearZ`, and centered `chassisGroup` origin without requiring any changes to saved user profiles or multiplayer packets.
- **Verification Plan**:
  - Add pure math and Three.js hierarchy unit tests verifying that multi-mesh asymmetric painted panels (matching Ferrari F40 and Grotti Cheetah structures) and asymmetric trim offsets center to `X = 0` and `Z = 0` within `< 1 mm`.
  - Verify visually in the live headless browser across both the Garage turntable (all cars) and highway gameplay (Ferrari F40).
