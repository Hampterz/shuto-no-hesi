# Shuto No Hesi — Major Gameplay, Cockpit, Highway & Multiplayer Overhaul

This update fixes the detached Grotti Cheetah body, introduces true 360° customizable underglow and upgraded first-person interiors for every car (including F40 and Cheetah), overhauls engine audio and highway dynamics (JCT forks, construction zones, tunnel truck pileups, slipstream, engine heat, and anti-lag), and delivers full Cop abilities, escalating 1★–5★ AI Heat levels, and a clean multiplayer Party Lobby, Pause, and Spectator experience.

---

## User Review & Critical Decisions

> [!IMPORTANT]
> All four design choices confirmed during clarification are locked into this plan, alongside your additional Garage and Underglow specifications. Review the scope below and click **Proceed** to start building.

- **Confirmed Decision 1 — Cop Active Powers**: Both PvP Player Cops and AI Cops receive two cooldown abilities: **Siren EMP** (disables nearby Robbers' NOS briefly) and **Pit Ram Burst** (short high-stability ramming surge dealing bonus HP damage), plus a stronger localized NPC siren-yield radius.
- **Confirmed Decision 2 — F40 & Grotti Cheetah Interiors**: Both Ferrari F40 and Grotti Cheetah switch from their static GLB cabin views to the heavily upgraded custom first-person cockpit with working gauges, reworked GPS map, live mirrors, and per-car interior styling.
- **Confirmed Decision 3 — Engine Temperature Penalty**: Sustained redline and NOS use builds Engine Temp; overheating locks NOS until the engine cools back down into the safe temperature band.
- **Confirmed Decision 4 — Non-Admin Mid-Race Return**: Clicking Return to Lobby mid-race sends a non-admin player back to the waiting Party Lobby where they can inspect the roster/map and open the Garage to switch, customize, and tune cars while waiting for the next round.
- **Confirmed Decision 5 — GLB Garage Cleanup & True Full-Car Underglow**: Unsupported procedural body mods (widebody kits, custom rims, hood scoops, roof caps, spoiler/exhaust meshes) are hidden for GLB cars, leaving working options (Chassis, Paint/Accent, Ride Height/Stance, Window Tint, Headlight/Flame Tint, and a brand-new full-perimeter customizable neon underglow beneath and around the entire car).

---

## 1. Overview & Core Concept

- **What It Does**: Transforms Shuto No Hesi into a deeper, more realistic midnight expressway racer with distinct per-car cockpits, realistic combustion audio, dynamic highway hazards (2-lane JCT splits, roadwork lane closures, jackknifed tunnel truck jams), escalating police chases with tactical abilities, and clean server-authoritative multiplayer party flow.
- **Target Audience**: Solo Wangan runners and multiplayer friend lobbies playing Endless, Sprint, and PvP/AI Cops & Robbers sessions for long playtimes.
- **Key Value**: Eliminates visual/UI friction (Grotti Cheetah bug, awkward rear-only glow, cluttered HUD, accidental auto-lobbies, dead GLB garage buttons) while adding high-skill driving decisions at 180+ MPH.

---

## 2. User Experience & Visual Design

### Visual Identity & Spatial HUD Direction
- **Aesthetic Direction**: Midnight Tokyo retro-pixel 3D expressway immersion paired with sharp, minimal dark-slate HUD telemetry (`#070b14` translucent panels, crisp tabular numerals, amber `#F59E0B` warnings, electric cyan `#06B6D4` telemetry, racing crimson `#EF4444` pursuit/heat alerts). Zero cluttered pill stacks or decorative pulsing indicators.
- **Typography & Hierarchy**: Existing pixel/arcade display headers paired with crisp tabular monospace gauges (`tabular-nums`) for MPH, PSI boost, Engine Temp, and cooldown timers.
- **Viewport Presence & Radar Transparency**:
  - **Lower-Left Radar**: Reworked with significantly higher transparency (`rgba` translucent road/backing, lightweight hairline frame) so the asphalt and traffic underneath remain visible instead of an opaque block.
  - **Compact Active Controls Strip**: Replaces `[H] HAZ` and `[I] LED` (both removed completely, including the tachometer hazard button) with a tight single-row utility/ability strip showing only actionable controls (`[F] BEAMS`, `[C] CAM`, `[L] FOG`, `[B] GHOST` when enabled, and for Cops: `[K] SIREN`, `[E] EMP`, `[R] PIT RAM` with live cooldown bars).
  - **Multiplayer Top-Right Discipline**: During live multiplayer matches against human players, all top-right utility buttons are hidden except the **Pause** button. `[G]` car swap and `[X]` AWD/RWD switching are disabled in multiplayer.
- **1-Second Hover Tooltips**: Hovering over any setting button or slider in Solo Setup, Create Lobby, or Garage for 1 second reveals a crisp, non-blocking floating tooltip card explaining exactly what that option changes.

### Key User Flows
1. **Clean Title Entry (No Auto-Lobby)**: Launching the game lands cleanly on the Title screen without joining or displaying a pre-created room code unless the user opened an explicit invite link (`?room=...`).
2. **Streamlined Garage & True Underglow**:
   - Garage shows only customization tabs and controls that visually affect the 3D GLB car: **Car Chassis**, **Paint & Trim**, **Stance / Ride Height**, **Window Tint**, **Headlight & Exhaust Flame Tint**, and **Full-Car Underglow** (color + toggle), alongside **Performance Tuning** and **Graphics**.
   - Full-car underglow renders a smooth, continuous perimeter neon pool illuminating the asphalt under the side skirts, front splitter, and rear diffuser (replacing the old rear-only checkered taillight smear), matching the selected color in both Showroom and Highway.
3. **Polished First-Person Cockpit (All Cars)**:
   - Every car (including Ferrari F40 and Grotti Cheetah) uses the upgraded enclosed cockpit with distinct per-car interior trims, dash accent lighting, steering wheel finish, and gauge backlighting.
   - Live animated instrument cluster displays **RPM**, **MPH**, **Turbo Boost (PSI)**, **Engine Temp (°C)** with overheat alert, **NOS pressure**, and **Gear**, alongside a **reworked high-clarity GPS highway map** showing upcoming JCT forks, construction closures, traffic, and police threats.
4. **Multiplayer Party Lobby, Live Pause & Spectating**:
   - **Admin in Race**: Pressing Pause opens an overlay while the admin's car continues cruising straight. No room settings appear in Pause; admin can choose **Freeze Game for Everyone** (server-synced global pause/resume), **Return Everyone to Party Lobby**, local audio/graphics, or **Resume**.
   - **Non-Admin in Race**: Pressing Pause keeps their car cruising straight and offers **Resume**, local audio/graphics, or **Return to Party Lobby** (where they wait for the next round while freely opening Garage to change/tune cars, viewing the player roster and active map).
   - **Cops & Robbers Caught Behavior**:
     - PvP Cops & Robbers lobby includes a 2-way toggle: **Turn Caught into Cop** or **Spectate Survivors** (cycle camera between active players with left/right keys or compact spectator bar).
     - Multiplayer AI Cops & Robbers defaults caught players to **Spectate Any Active Player**; Solo AI Cops & Robbers shows the Busted summary screen.

---

## 3. Key Product Decisions & Trade-Offs

- **Fixing Grotti Cheetah Detached Body via Static Mesh Baking**
  - *Chosen Approach*: The Grotti Cheetah `.glb` stores its body panels as non-animated `SkinnedMesh` nodes bound to a skeleton; standard cloning leaves those meshes reading the unmounted template's bone origin (`0, 0, 0`), pinning the body in the center lane while non-skinned wheels move normally. At load time, bake static `SkinnedMesh` transforms into standard `Mesh` instances so body and wheels move as one unified chassis.
  - *Why*: Zero runtime skinning cost, 100% immune to clone/skeleton desync, and keeps all centered wheel pivots intact.
- **Speed- & Mass-Scaled Collision Physics + Tunnel Truck Jams**
  - *Chosen Approach*: Replace flat low-speed launch kicks with momentum-scaled impulse curves (`relSpeed²` scaled by mass ratio). Heavy trucks (`semi_truck`, `box_truck`, `bus`) resist deflection at moderate speeds, while severe high-speed collisions inside tunnel zones can jackknife a truck diagonally across 2–3 lanes, prompting trailing NPC traffic to brake with hazards and form an authentic tunnel traffic jam with a narrow squeeze gap or forced braking.
  - *Why*: Slow brushes feel grounded and predictable, trucks feel genuinely heavy, and tunnel crashes create memorable high-stakes moments.
- **Deterministic Highway JCT Forks & Construction Zones**
  - *Chosen Approach*: Integrate 2-lane **JCT Fork Splits** (central gore divider with overhead green Tokyo expressway signage splitting Left Ramp vs Right Mainline for ~600m before merging back) and **Construction Zones** (orange cones, blinking amber arrow boards, lane-closure barriers) into the deterministic road layout function shared by client rendering, physics bounds, radar/GPS, and server traffic AI.
  - *Why*: Keeping forks and roadwork deterministic by world `Z` ensures server-synced NPC traffic, AI Cops, multiplayer racers, and radar/GPS maps all agree on exact lane walls with zero extra network bandwidth.
- **Multi-Harmonic Engine Sound & Thermal/Slipstream Loop**
  - *Chosen Approach*: Rebuild the Web Audio engine synthesizer around cylinder-order harmonic stacks + resonant intake/exhaust formants + throttle-load dynamics + turbo spool/BOV flutter + off-throttle anti-lag exhaust pops, paired with Slipstream drafting (faster NOS gain + subtle dirty-air buffeting), Engine Temp (overheat locks NOS until cooled), and enhanced blue/purple flames on high-power builds.
  - *Why*: Replaces the monotone buzz with distinctive, responsive mechanical character per engine family without requiring external audio files.
- **AI Police Heat System & Cop Abilities**
  - *Chosen Approach*: Add a 2-option AI Cop mode selector (**Static Patrol** vs **Escalating Heat 1★→5★**) in Solo Setup and Party Admin. Escalating Heat progresses from rear cruisers (`1–2★`) → rolling roadblocks / flare chokepoints (`3★`) → twin Interceptor bosses + EMP bursts + sweeping overhead Helicopter spotlight cone (`4–5★`). Both PvP and AI Cops share the same **Siren EMP** and **Pit Ram Burst** rules and stronger NPC siren-yield radius.
  - *Why*: Gives casual players predictable pursuit runs when desired and deep escalating survival runs for long play sessions.

---

## 4. Technical Architecture & Data Strategy *(Technical Reference)*

### System Architecture & Real-Time Flow

```
┌────────────────────────────────────────────────────────────────────────────┐
│                        EXPRESS + WEBSOCKET SERVER                          │
│  • Authoritative Room State (phase: lobby | racing | globalPaused)         │
│  • Room Rules (pvpCaughtMode, aiHeatMode, map, weather, density)           │
│  • Deterministic Road Layout (JCT Forks, Construction Zones, Tunnels)      │
│  • Server Traffic AI (Mass/Speed Crash Jams, Stronger Cop Yield)           │
│  • Pursuit Engine (Static vs Heat 1★–5★, Roadblocks, Heli Sweep, EMP/RAM)  │
└───────────────────┬────────────────────────────────────┬───────────────────┘
                    │ Delta State / Ability / Pause Sync │
                    ▼                                    ▼
┌──────────────────────────────────────┐  ┌──────────────────────────────────┐
│        REACT APP & OVERLAYS          │  │     THREE.JS RENDER & AUDIO      │
│  • Title (No Auto-Lobby on Boot)     │  │  • GLB Loader (SkinnedMesh Bake, │
│  • Party Lobby (Admin vs Player UI)  │  │    All Cars -> Custom Cockpit)   │
│  • Live Pause (Cruise-Straight,      │  │  • Vehicle Rig (True 360° Neon   │
│    Global Freeze, Return to Lobby)   │  │    Underglow + High-Power Flames)│
│  • Spectator HUD & Camera Switcher   │  │  • Cockpit Rig (Per-Car Themes,  │
│  • Streamlined HUD + Translucent     │  │    Boost/Temp Gauges, New GPS)   │
│    Radar + Cop Ability Cooldowns     │  │  • Highway World (JCT Forks,     │
│  • GLB-Filtered Garage + 1s Tooltips │  │    Construction Cones, Heli Cone)│
│                                      │  │  • Overhauled Combustion Audio   │
└──────────────────────────────────────┘  └──────────────────────────────────┘
```

### Core State & Protocol Additions
- **Room Settings**:
  - `pvpCaughtMode`: `'turn_cop' | 'spectate'` (PvP Cops & Robbers toggle; AI multiplayer defaults caught players to `'spectate'`).
  - `aiCopHeatMode`: `'static' | 'escalating'` (Solo Setup & Party Admin toggle).
- **Multiplayer Session Controls**:
  - Explicit lobby connection only when creating/joining a room or opening an invite URL (never auto-creating/auto-joining on default page load).
  - Server events for `admin_global_pause` (freezes simulation & broadcasts pause banner to all clients), `admin_return_lobby` (returns all room participants to Party Lobby with settings preserved), `player_return_lobby` (transitions a single non-admin player to `inLobby: true` waiting state with Garage access), `cop_use_ability` (`emp` / `pit_ram` validation, cooldown enforcement, and broadcast FX/effects), and `spectate_target` cycling.
- **Player & Vehicle Physics State**:
  - `engineTemp` (`75–130°C`), `nosOverheated` (locks NOS until `< 95°C`), `turboBoostPsi` (`-5..28 PSI`), `slipstreamCharge` (`0..1`), `dirtyAirShake` (`0..1`), `antiLagPopTimer`, `empDisabledTimer`, `pitRamTimer`, `empCooldown`, `pitRamCooldown`.
  - NPC `jackknifed` / `tunnelJam` state triggered by high-speed heavy-truck collisions inside tunnels, causing upstream NPCs to brake, flash hazards, and queue behind the wreck.
  - Road layout queries returning active **JCT fork divider wall bounds** (left ramp lanes vs right mainline lanes) and **construction zone blocked lanes** so physics, AI traffic, 3D visuals, radar, and cockpit GPS stay 100% synchronized.

### Interactive Component & Verification Plan
- **Automated Tests**: Expand engine unit test suite to cover speed/mass collision scaling, tunnel truck jackknife jams, JCT fork & construction lane boundaries, slipstream & engine overheat NOS lockout, Cop EMP/Pit Ram cooldowns & heat escalation tiers, and Grotti Cheetah static-mesh conversion.
- **Live Verification**: Compile, lint, restart server, and visually verify via browser checks: Grotti Cheetah unified body/wheels driving, full-car customizable neon underglow, upgraded F40 & per-car first-person interiors with working gauges/GPS, transparent radar & cleaned HUD, Garage GLB-only controls + 1-second tooltips, no default lobby on boot, and multiplayer pause/lobby/Cops & Robbers flows.
