# Diegetic First-Person Cockpit: Windshield Blind-Spot HUD, In-Dash Radar & Dashboard-Only Gauges

Replace floating 2D cockpit UI with real in-car instrumentation: remove the bottom-right speedometer cluster and floating 2D radar in first-person view, rely on an upgraded in-car 3D gauge cluster, mount a compact 3D proximity radar screen on the left side of the dashboard, and project a transparent, rear-focused car-silhouette blind-spot monitor onto the lower windshield powered by swept-turn corner-clip prediction.

## User Review & Critical Decisions

> [!IMPORTANT]
> All three layout and scope preferences were confirmed during clarification and govern this design. Please confirm the plan to proceed with implementation.

- **Confirmed Decision 1 (In-Car Proximity Radar Placement)**: The normal car-centered proximity radar is built as a **compact 3D display mounted on the left side of the dashboard**, angled toward the driver rather than floating as a 2D screen overlay.
- **Confirmed Decision 2 (Windshield HUD Projection Zone)**: The transparent blind-spot monitor is projected onto the **lower windshield just above the gauge hood**, staying within peripheral forward vision without blocking the central highway horizon.
- **Confirmed Decision 3 (Windshield HUD Content Scope)**: The windshield projection displays the **blind-spot car safety view only**—speed, RPM, gear, boost, temp, and NOS remain exclusively on the car's 3D dashboard instrument cluster.
- **Default Behavior (Third-Person Preservation)**: Third-person chase camera keeps its existing 2D highway minimap and retro speedometer/tachometer cluster untouched.

---

## 1. Overview & Core Concept

- **What It Does**: Transforms first-person driving into an authentic, uncluttered motorsport cockpit experience where every instrument belongs physically to the car:
  1. **Dashboard-Only Gauges**: Hides the 2D bottom-right speedometer, tachometer, gear, turbo, and NOS overlay in cockpit mode while upgrading the car's 3D instrument binnacle for razor-sharp legibility.
  2. **Left-Dash 3D Proximity Radar**: Separates general 360° situational awareness into a compact in-car dashboard monitor showing surrounding lanes, highway boundaries, forks, roadwork, traffic, rivals, and police around a top-down car silhouette.
  3. **Transparent Windshield Blind-Spot HUD**: Projects a clean, glass-transparent optical combiner display onto the lower windshield showing your car silhouette (shifted forward to emphasize the rear half and blind-spot quarters), nearby lane threats, and real-time swept-turn safe/danger clearance for left and right lane switches.
  4. **Smart Swept-Turn & Rear-Corner-Clip Prediction**: Models your actual curved lane-change path—including speed differential against every nearby NPC, rival, or oncoming car and vehicle yaw rotation—to warn specifically when threading a tight gap would clip your front bumper, door, or **rear corner** mid-maneuver.
- **Target Audience**: High-speed cockpit drivers weaving through dense Tokyo expressway traffic who want authentic in-car immersion and zero frustrating rear-quarter blind-spot clips.
- **Key Value**: Frees the corners of the screen from duplicate 2D gauges, puts instant lane-change safety directly in the driver's eye line without obscuring the road, and separates tactical blind-spot go/no-go cues from full situational radar.

---

## 2. User Experience & Visual Design

### Key User Flows

1. **Entering First-Person Cockpit (`[C]`)**:
   - The 2D bottom-right speedometer/NOS cluster and bottom-left minimap disappear immediately; the full viewport belongs to the windshield, mirrors, and interior.
   - The driver reads speed (MPH), sweeping RPM needle, shift LEDs, gear, turbo PSI, coolant temperature, and NOS bar directly off the car's crisp 3D gauge cluster below the hood line.
   - To the left of the cluster, the compact 3D left-dash screen shows live surrounding highway traffic, lane markings, hazards, and pursuing units centered on the player's car silhouette.
2. **Threading High-Speed Traffic with the Windshield Blind-Spot HUD**:
   - Floating transparently just above the gauge hood is a subtle optical projection featuring a top-down player car outline (positioned forward so ~65% of the view covers the sides and rear quarters) flanked by left and right turn-safety brackets.
   - **Clear Lane Change**: Side arc glows crisp optical green (`CLR`), confirming that steering into that lane at current speed clears both front and rear corners.
   - **Rear-Corner or Front-Corner Clip Risk**: When passing a slower car or being caught by a faster rival/cop in an adjacent lane, the kinematic predictor evaluates whether turning now would clip the car's rear fender or nose. The affected side arc switches to sharp optical red with an explicit corner highlight on the car silhouette (`REAR!`, `FRONT!`, or `SIDE!`) and marks the threatening vehicle ghost blip.
   - **Physical Barrier / Split**: When against a highway guardrail, median, construction closure, or JCT fork divider, the blocked side displays a muted dashed boundary (`WALL` / `FORK` / `CLSD`).
3. **Glancing Left/Right (`Q` / `E`) & Returning to Chase Cam (`[C]`)**:
   - Because both the windshield HUD and left-dash radar are anchored in 3D cockpit space, glancing left/right naturally shifts perspective across the cabin just like sitting in a real sports car.
   - Pressing `[C]` back to third-person immediately restores the standard 2D bottom-left highway minimap and bottom-right retro tachometer/speedometer.

### Visual Identity & Theme

- **Aesthetic Direction**: Authentic JDM / motorsport optical cockpit instrumentation—functional, glare-free, and zero visual clutter.
- **Color Palette & Mood**:
  - *Windshield Optical HUD*: Pure transparent glass projection (no opaque backing box) using crisp optical emerald (`#34d399`) for clear turns, high-contrast crimson (`#f43f5e`) for active clip/collision hazards, muted amber/slate (`#f59e0b` / `#94a3b8`) for barriers, and clean ice-white (`#e2e8f0`) for the player car silhouette.
  - *Left-Dash 3D Radar*: Deep matte obsidian screen (`#060b16`) recessed inside a car-matched carbon bezel with cool cyan lane markings (`#38bdf8`), subtle range rings, and semantic vehicle shapes (traffic, rivals, police, hazards).
  - *Primary 3D Gauge Cluster*: Retains each car's signature interior palette (accent, dial face, needle, and redline) upgraded to higher canvas resolution and contrast so every metric is effortless to read at a glance.
- **Typography & Hierarchy**: Crisp tabular monospace numerals for telemetry and concise 1-word dual-cue optical callouts (`CLR`, `REAR!`, `FRONT!`, `SIDE!`, `WALL`)—never relying on hue alone to signal danger.
- **Spatial Composition**:
  - Bottom-right & bottom-left screen corners become completely open in cockpit view (only minimal unobtrusive active status badges like `OVERHEAT` or `EMP JAMMED` appear when triggered, plus mobile touch buttons on small touch screens).
  - Left-dash radar sits low on the driver's left dash deck beneath the left wing mirror so it never blocks the windshield glass or mirror reflection.
  - Windshield HUD stays compact and optically faint when both lanes are clear, intensifying cleanly only when a real threat enters the turn envelope.

---

## 3. Key Product Decisions & Trade-Offs

- **Decision 1: True 3D World-Space Cockpit Projections vs. 2D Screen Overlays**
  - *Chosen Approach*: Render both the transparent windshield blind-spot HUD and the left-dash normal proximity radar as real 3D meshes attached to the cockpit rig using high-resolution live canvas textures (`LinearFilter`, `SRGBColorSpace`, anisotropic filtering).
  - *Why*: Anchoring both systems to the car body delivers authentic depth, natural perspective shift during Q/E side glances and body roll, and fulfills the requirement that both displays are part of the car rather than floating 2D UI.
  - *Alternatives Considered*: Positioning transparent HTML elements over the canvas—rejected because HTML overlays feel detached from cabin pitch, roll, and head glances, and look like 2D UI rather than physical car hardware.

- **Decision 2: Multi-Step Swept-Trajectory Kinematic Prediction (Including Rear-Corner Swing)**
  - *Chosen Approach*: Upgrade the blind-spot safety engine to step a full lane-change maneuver forward in small time increments (`0s` through `~0.75s`), computing the player's curved lateral path, dynamic car yaw angle during the turn, and relative longitudinal motion against every nearby vehicle's velocity (including oncoming cars) to check oriented-box overlap across front, side, and rear-quarter corners.
  - *Why*: A static side box misses the exact scenario drivers hate most—thinking you cleared a slower truck ahead, swerving in, and clipping its front bumper with your rear corner (or cutting across a fast rival closing into your rear fender). Explicit corner classification lets the HUD highlight the exact endangered corner on the car silhouette.
  - *Alternatives Considered*: Expanding a static rectangular rear box—rejected because static boxes either stay red too long when pulling away quickly or fail to catch high-closing-speed rear approaches.

- **Decision 3: Higher-Clarity Primary 3D Instrument Cluster & Clean HUD Suppression**
  - *Chosen Approach*: Remove the 2D bottom-right speedometer/tachometer/NOS overlay completely in cockpit mode while increasing the 3D gauge cluster texture resolution, sharpening digit weight and NOS/temp/boost bars, and ensuring every critical drivetrain state (MPH, RPM, gear, boost PSI, engine temp, NOS charge, overheat/EMP status) is clearly legible inside the binnacle.
  - *Why*: Eliminates redundant gauges blocking the lower-right windshield corner while preserving 100% of the driving telemetry needed at 200+ MPH.
  - *Alternatives Considered*: Keeping a miniature 2D NOS bar in the corner—rejected because the user asked for the speedometer block to be removed in first-person and handled by the car's own dashboard.

---

## 4. Technical Architecture & Data Strategy *(Technical Reference)*

### Architecture & Component Diagram

```text
┌──────────────────────────────────────────────────────────────────────────┐
│                        LIVE DRIVING STATE & WORLD                        │
│  Player (x, z, vx, speed, yaw, rpm, gear, nos, boost, temp)              │
│  Traffic NPCs + Remote Racers/Cops + Highway Bounds / Forks / Roadwork   │
└───────────────┬─────────────────────────────────────────┬────────────────┘
                │                                         │
                ▼                                         ▼
┌────────────────────────────────────┐   ┌─────────────────────────────────┐
│   KINEMATIC BLIND-SPOT PREDICTOR   │   │       2D HUD LAYER (REACT)      │
│  • Pure deterministic swept-turn   │   │  • Chase Mode: Minimap +        │
│    trajectory simulator (0..0.75s) │   │    Retro Speedometer / NOS      │
│  • Oriented car hitbox & yaw swing │   │  • Cockpit Mode: Hides BOTH     │
│  • Speed-delta vs NPC/rival/oncom. │   │    2D Minimap/Radar AND 2D      │
│  • Classifies impact corner:       │   │    Bottom-Right Speedometer     │
│    front_corner / side /           │   │    (keeps critical alerts only) │
│    rear_corner / wall / safe       │   └─────────────────────────────────┘
└───────────────┬────────────────────┘
                │
                ▼
┌──────────────────────────────────────────────────────────────────────────┐
│                      3D COCKPIT RIG (WORLD SPACE)                        │
│                                                                          │
│  ┌──────────────────────────────┐   ┌─────────────────────────────────┐  │
│  │  WINDSHIELD TRANSPARENT HUD  │   │   LEFT-DASH 3D PROXIMITY RADAR  │  │
│  │  • Lower windshield above    │   │  • Compact angled dash screen   │  │
│  │    gauge hood (transparent,  │   │    on left deck below mirror    │  │
│  │    depthWrite: false)        │   │  • Full surrounding road lanes, │  │
│  │  • Rear-biased player car    │   │    forks, closures, traffic,    │  │
│  │    silhouette (not an arrow) │   │    rivals & cops around car     │  │
│  │  • Left/Right safe/danger    │   │    silhouette (no blind-spot    │  │
│  │    arcs + highlighted clip   │   │    clutter mixed in)            │  │
│  │    corner + threat blips     │   └─────────────────────────────────┘  │
│  └──────────────────────────────┘                                        │
│                    ┌──────────────────────────────┐                      │
│                    │  UPGRADED 3D GAUGE CLUSTER   │                      │
│                    │  • High-res RPM dial, MPH,   │                      │
│                    │    Gear, Boost PSI, Temp &   │                      │
│                    │    prominent NOS bar         │                      │
│                    └──────────────────────────────┘                      │
└──────────────────────────────────────────────────────────────────────────┘
```

### Data Model & State

- **Swept-Turn Lane Assessment**: For both `left` and `right` adjacent lanes, the pure kinematic evaluator outputs:
  - `status`: `'safe' | 'danger' | 'wall'`
  - `reason`: `'clear' | 'blindspot' | 'rear_corner' | 'front_corner' | 'closing' | 'oncoming' | 'barrier' | 'construction' | 'fork'`
  - `impactCorner`: `'none' | 'front' | 'side' | 'rear'` (maps directly to which corner of the player car silhouette glows red on the windshield HUD)
  - `timeToImpactSec`: estimated seconds until contact if turning immediately (`null` when safe)
  - `threatIds` and normalized nearby threat coordinates for crisp HUD blips.
- **Cockpit Canvas Textures**: Three independent procedural 2D canvases bound to 3D cockpit meshes (primary gauge cluster, left-dash proximity radar, and transparent windshield blind-spot HUD), updated smoothly inside the cockpit render loop at balanced cadence without allocating per-frame objects or triggering React re-renders.
- **Testable State Attributes**: Expose live cockpit blind-spot assessment status (`left` / `right` status & impact corner) cleanly on the viewport wrapper so automated browser verification can assert real-time cockpit HUD state alongside visual screenshots, plus comprehensive deterministic unit tests covering swept rear-corner clips, high-speed overtakes, oncoming traffic, and clear merges.

### Interactive Component & State Mapping

- **Camera Toggle (`[C]` / HUD button)**: Switching into `cockpit` activates all three 3D cockpit displays (gauge cluster, left-dash radar, windshield HUD) and unmounts the 2D bottom-right speedometer block and 2D bottom-left radar/minimap; switching back to `chase` restores the full 2D chase HUD cleanly.
- **Live Steering, Speed & Traffic Changes**: Every throttle, brake, NOS boost, steering input, or traffic velocity change feeds directly into the swept-turn predictor and updates the windshield HUD corner highlights, left-dash radar positions, and 3D gauge cluster needles/bars in real time.
- **Camera Side Glances (`Q` / `E`) & Car Switching (`[G]`)**: Switching vehicles dynamically updates the 3D gauge cluster theme, left-dash bezel trim, and car silhouette color; side glances naturally pivot the camera inside the cockpit while keeping all three in-car displays locked to the chassis.
