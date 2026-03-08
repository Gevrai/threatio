# THREATIO — Design Document v0.3

THREATIO is a real-time mobile map-conquest game where territory is your economy and armies grow from what you can keep connected. You drag to attack, cut supply lines to starve enemies, and win by capturing and holding enemy Capitals long enough to erase them from the board. It plays like the best five minutes of a game of Risk — every time.

---

## Tech stack

- Strict TypeScript, with PixiJS for rendering
- WebRTC P2P multiplayer initiated by PeerJS
- Hosted on github pages (see @.github/workflows/deploy.yml)

## Design Principles

- Clear component - entity - system architecture for maintainability and future extensibility
- Keep 'constants' and 'statistics' in easy to tweak config files for rapid iteration on balance and mechanics
- Single gamemode for MVP, but design with future gamemodes in mind (e.g. free-for-all, team-based, capture-the-flag) — modular mechanics that can be toggled on/off per gamemode
- Use domain language in code and documentation to keep design intent clear (e.g. "Capital", "Supply Chain", "BLITZ", "Order", "Siege", "Last Stand")
- Keep code well documeneted

## aesthetic

- Clean, modern, and minimalistic UI with a sci-fi theme
- Galaxy map with planets as nodes and supply lines as edges, color-coded by player ownership
- Glow effects, nice particle effects for combat, and smooth animations for movement and captures
- Color palette: dark space background, vibrant player colors, and distinct colors for different planet types and order icons
- Intuitive and responsive touch controls with clear visual feedback for gestures, selections, and combat outcomes
- Simple sound effects for actions like sending armies, capturing planets, activating orders, and winning/losing

---

## Core Design Philosophy

- **Territory is the economy.** No resource pools, no counters, no crafting recipes. The map IS your economy.
- **Supply lines are the hero mechanic.** The game's identity. Everything else serves them.
- **One thumb, no menus.** Every action is a gesture on the map.
- **5–10 minutes. A complete story.** Every match has a beginning, a crisis, and an ending.
- **Aggression wins, but supply lines keep it honest.** Attacker advantage rewards pressure. Supply status tempers it.

---

## Core Loop

```
Expand → Connect → Pressure capitals → Hold 20s → Eliminate → Win
```

1. Send armies to capture neutral planets (drag gesture)
2. Your territory auto-generates armies — more connected planets = faster growth
3. Cut enemy supply chains to starve their armies
4. Hold an enemy's Capital for 20 continuous seconds → they enter Last Stand (8s)
5. Survive the Last Stand → enemy is eliminated, you inherit all their territory
6. Last player standing wins

---

## Win Condition: Capital Elimination

**Hold enemy Capital for 20 seconds → SIEGE COMPLETE**

- The host owns and broadcasts the siege timer (elapsed ticks)
- Defender has a **Last Stand**: 8 seconds after siege completes to retake their Capital
  - If defender retakes Capital within 8s: siege resets, they survive, crown stays intact
  - If defender fails to retake: ELIMINATED
- On elimination: attacker inherits ALL of the eliminated player's territory
  - **Garrison drop**: inherited planets immediately lose 30% of their army garrison
  - Inherited planets flicker and appear visually unstable (see UX)
- The conquered Capital becomes a normal Forge World planet (no longer a Capital)
  - Its Capital siege rules no longer apply — only one valid Capital per player
- **Last player standing wins**

### Remnant Window

When your Capital is under siege and you have no armies nearby, you are in "Remnant" mode — a desperate 20-second window to fight your way back. There is no roaming Remnant Fleet. You fight or you fall.

---

## Attacker Advantage

Attackers gain a combat bonus scaled to their supply status:

| Supply Status | Attacker Bonus |
|---|---|
| Fully supplied (S = 1.0) | **+10%** |
| Partially supplied (S = 0.5) | **+5%** |
| Supply cut (S = 0.0) | **+0%** (no bonus) |

- Bonus is computed at fleet **launch tick** (not arrival tick) — snapshotted, deterministic
- Attacker wins combat ties (even at +0% supply cut)
- **Threat Bar** on defending planets shows expected combat outcome (red / amber / green)
  - Equal armies + full supply attacker = red (defender losing)
  - Defender needs ~22 armies to hold against 20 attacking = amber
  - Supply-cut attacker + equal armies = amber
  - This bar reflects actual P2P combat calc; no math shown

**Why attacker bonus instead of defender bonus:** To reward aggression, reduce stalemates, and keep 5-minute games moving. Supply-scaling preserves logistics as the deciding edge.

---

## BLITZ Order (Universal Starting Ability)

Every player starts the match with the **BLITZ** order pre-loaded in their leftmost pip slot.

- **Effect:** +50% attack bonus for 10 seconds
- **Visible:** from T=0 (immediately, permanent leftmost pip)
- **Activatable:** after **60-second lockout** from match start
  - During lockout: pip is desaturated with a lock icon + 60s countdown ring
  - At T=60: lock shatters, ring flashes, color surges, "BLITZ READY" toast, double haptic
- **Activation:** 0.8s long-press on pip
  - At 0.4s: single haptic tick, pip begins glowing (confirmation feedback mid-hold)
  - At 0.8s: double haptic burst, amber glow activates on all your armies, 10s countdown ring begins
- **Single-use per match**; spent pip goes grey, remains visible

**Why 60s lockout:** Prevents opening-script simultaneous BLITZ from all players (renders it a reflex, not a decision). T=60 coincides with first Order Planet contests beginning — first meaningful mid-game inflection point.

---

## Order System

Beyond BLITZ, players can hold **one additional Order** (hard cap: 2 total including BLITZ).

### Command Relay Planets

- **Count:** 2 per map for 2–4 players; 3 per map for 5–6 players
- **Position:** contested center-lane planets, equidistant from all starting Capitals
- **Capture mechanics:** standard territory capture (drag armies, win combat)
- **Order unlock:** hold a Command Relay for 10 continuous seconds → the Order loads into your second pip slot
- **Losing the relay:** Order expires after a 5-second grace period — pip shatters with a crumble animation
- **Cap:** player can hold BLITZ + 1 relay Order = 2 orders maximum

### Order Pool (per match, randomly assigned to Command Relays at game start)

| Order Name | Effect | Duration |
|---|---|---|
| **RUPTURE** | Target planet: reduce enemy garrison by 20% | Instant |
| **OVERDRIVE** | +30% army generation rate for all your planets | 15s |
| **EMBER** | +30% defense on all your planets | 10s |
| **WARP JAM** | Target enemy planet: cannot send armies from it | 8s |

Each Command Relay on the map is assigned one order from this pool at game start (visible on the planet as a floating icon). The same order can appear on both relays in a match.

---

## Planet Types

| Type | Base Gen Rate | Special Rule |
|---|---|---|
| **Capital** | +1.2 armies/tick | Starting planet; becomes Forge World after conquest |
| **Forge World** | +0.4 armies/tick bonus | Additive to base |
| **Agri World** | +0 armies/tick | Supply stabilizer: adjacent planets use 0.75× instead of 0.5× gen rate when supply is contested |
| **Gas Giant** | +0 armies/tick | +20% fleet movement speed for all your fleets passing through |
| **Asteroid Belt** | +0 armies/tick | +15% defense bonus (applies to defender, partially offsets attacker advantage) |
| **Ocean World** | +0 armies/tick | +1 supply depth (extends supply chain reach by 1 hop) |
| **Command Relay** | +0 armies/tick | Holds an Order; standard capture rules |
| **Normal** | base only | No bonus |

---

## Army Generation Formula

```
R_total = Σ(planet ∈ owned) (B_p + T_p) × S_p
```

Where:
- `B_p` = base generation rate per planet (default 0.8/tick for normal, see table above)
- `T_p` = type bonus (Forge World +0.4, Capital +1.2, etc.)
- `S_p` = supply modifier: 1.0 (fully supplied), 0.75 (Agri-adjacent contested), 0.5 (contested), 0.0 (supply cut)

**Starter example** (Capital + 3 normals + 1 Forge World):
`R = (1.2 + 0.8×3 + 0.8+0.4) × 1.0 = 4.4/tick`

Armies are fractional internally; displayed as integers (floor). Popultion Cap is dependant for each planet depending on their size. Hard cap at 99 per planet (for display reasons). Capital planets have a soft cap of 50 armies until they are conquered, at which point they become Forge Worlds and can grow to 99.

---

## Supply Chain System

**Rule:** A planet is "supplied" if there is a path from it to your Capital through only planets you own.

- Supply status is recalculated every tick via BFS from Capital outward
- BFS depth cap: 8 hops (Ocean World extends effective reach by +1)
- Supply modifiers: fully connected = 1.0, contested path = 0.5, no path = 0.0 (Agri-adj: 0.75)

**Rei's Four BFS Rules (P2P correctness):**
1. Post-combat resolution (BFS runs after combat resolves, not during)
2. BFS is read-only (no mutation during BFS pass)
3. Debounce: 2 ticks between re-runs after a combat event
4. Depth cap: 8 hops hard limit

**Supply cut alert (UX):** When a planet loses supply, its supply thread snaps with a red pulse and a toast notification ("Supply cut — [Planet Name]"). Always-on glowing supply threads connect your territory in your player color.

---

## Movement & Combat

### Gesture: Drag-to-Send
- **Tap-and-hold** on your planet to select; **drag** to target planet
- Drag distance = % of armies to send (50% drag = 50% of garrison sent)
- **Quick flick** = always sends 50% (one-handed default)
- **Long drag to edge** = 100% (commit move)

### Combat Resolution
```
outcome = (attacker_count × (1 + attacker_bonus)) vs defender_count × (1 + defender_bonus)
```
- `attacker_bonus` = supply-scaled (0.10 / 0.05 / 0.00)
- `defender_bonus` = Asteroid Belt planet type (+0.15) where applicable
- Combat is attrition: armies reduce 1:1 until one side reaches 0
- Attacker wins ties

### Three-Way Battle (simultaneous attacks on same planet)
If two or more fleets from different players arrive at the same planet on the same host tick:
- **All attacking fleets are destroyed** (mutual destruction)
- Garrison remains untouched, planet stays with current owner (or neutral if unowned)
- This rule is shown in tutorial: "Two armies clash at the same planet → both are lost"
- Creates strategic timing meta: don't telegraph your attack

---

## Sector Bonuses

A **sector** is a named group of 3–5 adjacent planets. Holding all planets in a sector activates its bonus for as long as you hold complete control.

| Sector Type | Bonus |
|---|---|
| **Industrial Sector** | +0.2 armies/tick per planet in sector |
| **Transit Corridor** | +15% movement speed for all your fleets |
| **Bulwark Sector** | +15% defense on all planets in sector |
| **Deep Logistics Sector** | +1 supply chain depth (stacks with Ocean World) |

Sectors are marked on the map with a thin border outline. Partial control: no bonus. Full control: bonus ring glows with the holding player's color.

---

## Map & Starting Conditions

- **2–6 players** per match
- Player Capitals spawn in **separate sectors** — no two Capitals start in the same sector
- Remaining planets are **neutral** with their bonuses visible but uncaptured
- Command Relay planets are pre-placed in contested center lanes (equidistant from all spawns)
- **Map types:** hand-crafted (2–3 layouts per player count) + procedurally generated (tile-based, balanced spawn distances)
- Maps should feel different but always guarantee: distinct Capital sectors, contested center, symmetrical opportunity

---

## HUD Layout (Jordan's Final Spec)

### TOP BAR (persistent, always visible)

```
[Planet count] [Army count] [+N.N/tick]     [Crown Bar]
```

- **Left cluster**: your planet count, total army count, net generation rate — three numbers, always readable
- **Crown Bar (right side)**: one crown icon per surviving player
  - YOUR crown: leftmost
  - Crown states: solid (safe), pulsing in attacker's color (under siege), cracked (siege >50%), shattered+greyed (eliminated, slides to end)
  - **Territory % chips**: compact player-colored % numbers right-aligned in Crown Bar row; yours is underlined; sorted by territory size (live, smoothly interpolated)

### BOTTOM AREA (conditional)

- **Pip slots** (bottom-left corner): BLITZ pip (always present) + Order pip (only if you own a Command Relay)
- Pips are approximately 56pt diameter, touch zone 64pt, 12pt gap between

### ON-MAP ELEMENTS (per planet)

- **Planet circle** + army count + player ownership color (loudest, always on top)
- **Threat bar**: thin underline arc (bottom 120° of circumference, 3pt tall) — red/amber/green
  - Only visible on planets under active attack or recently contested
- **Hex border tint**: Command Relay planets have signature hex border (visible at default zoom)
- **Floating order icon**: only on long-press inspect OR when order is activated
- **Siege countdown ring**: clockwise-filling ring around Capital in attacker's color
  - Only on Capitals currently under siege
- **Instability flicker**: inherited planets at 60% color saturation, irregular flicker (0.8–1.6Hz), amber army counts, stuttering supply threads. Resolves at instability-end with smooth transition + production rate count-up

### SCREEN-EDGE CAPITAL SIEGE ALERT

When YOUR Capital is under siege:
- **Four corner triangle pulses** (48pt, in attacker's color) at 1.2Hz
- **16pt edge vignette** expanding inward from all edges
- **Device vibration** (haptic buzz pattern)
- Escalates at ≤5s remaining: pulse rate doubles to 2.4Hz, vignette deepens
- Independent of camera position — always visible even when panned away

### LAST STAND ALERT

When you enter the 8-second Last Stand window:
- Siege ring gains white-hot inner edge
- Countdown switches to tenths-precision at 150% scale with red glow
- Pulse rate: 2.4Hz
- Global toast: persistent **"LAST STAND — RETAKE YOUR CAPITAL"**
- Visually distinct from regular siege in every parameter simultaneously

### ZOOM BEHAVIOR

- **Default zoom**: planet + army count + ownership color + hex border tint (Command Relay) — 4 elements maximum per planet
- **Pinch-zoom in**: full detail layers activate — threat arc expands, floating icons appear, pip slots visible, sector outlines sharpen
- Transition: smooth interpolation

---

## End Screen

- **10-second timelapse replay** of the full match (territory color changes, captures, eliminations)
- **TURNING POINT** annotation: the moment the match's winner took their decisive lead
- Stats: most eliminations, fastest capture, longest supply chain maintained
- **REMATCH CTA** (primary button) — bottom center
- Share replay option

---

## P2P Technical Architecture (Rei's MVP Spec)

### Topology
- **Star topology**: one host, all others are clients. No full mesh.
- Host is the authoritative game server. Clients render results only.

### Libraries & Infra
- **WebRTC + PeerJS** for data channels
- **PeerJS signaling server**: use free public server for MVP; self-hosted in v1.1 if needed for scale
- **STUN**: Google (`stun.l.google.com`) + Cloudflare (`stun.cloudflare.com`) — free
- **TURN relay**: Not in MVP scope; peer connections only established in local/lobby phase. If no direct connection, show "Connection Failed" with reason and return to lobby.

### Data Channels (per peer connection)
- `deltaChan`: ordered, `maxRetransmits: 0` (best-effort, drop stale ticks) — planet state deltas
- `eventChan`: ordered, fully reliable (SCTP) — captures, eliminations, win condition, Order activations

### Tick Rate
- **2Hz (500ms tick)** — battery-conscious for mobile
- Clients interpolate visually at 60fps between ticks (delta compression only changes state)
- Target: **150–260 bytes/tick** delta broadcast (MessagePack binary, changed planets only)

### Host Responsibilities
- Run BFS supply chain each tick (read-only, debounced 2 ticks after combat)
- Resolve combat (attacker bonus lookup, garrison drop on capture)
- Own and broadcast capital siege timers (elapsed ticks)
- Resolve three-way battles (mutual destruction)
- Maintain canonical planet ownership state
- Validate and timestamp all player action events

### Client Responsibilities
- Send gesture events to host (attack, Order activation, etc.)
- Timestamp events at **gesture-commit** (not transmission)
- Render delta broadcasts from host
- Interpolate visuals between ticks
- Show predicted attack paths (client-side prediction, reconcile on host echo)

### Capital Siege Spec (P2P clock-skew tolerant)
- Host owns siege timer, broadcasts `capital_siege_elapsed` every tick
- **2-tick window** for retake events: `retake_event.sender_timestamp >= siege_boundary_tick - 2 × TICK_MS`
- Client timestamps retake at gesture-commit; host validates within ±300ms skew window
- If timestamp within window: siege resets (defender survives)
- If timestamp outside window: siege completes → Last Stand begins (8s)

### Last Stand State Machine
```
NORMAL → SIEGED (20s) → LAST_STAND (8s) → [ELIMINATED | NORMAL (if retake)]
```
- `LAST_STAND` state: host enforces 8.4-second window internally (400ms clock-skew buffer); client UI shows 8.0 seconds
- Fleet committed inside `LAST_STAND` window that arrives after window closes: honored (gesture-commit timestamp wins)

### BLITZ Activation (P2P spec)
- 0.8s long-press → client fires `BLITZ_ACTIVATE` to host via `eventChan`
- Host validates: `match_time >= 60s` AND `player.blitz_used == false`
- Host echoes `BLITZ_ACTIVE` broadcast before client renders amber glow
- Client-side debounce: per-gesture lock flag (reset on finger-up) prevents double-fire
- No optimistic rendering of BLITZ — wait for host echo (~30–60ms latency acceptable)

### Supply Bonus Snapshot
- Attacker bonus is computed from supply status at **launch tick**
- Stored as 1 extra byte per in-flight fleet object: `supply_status_at_launch`
- No retroactive weakening if source loses supply after fleet launches

### Three-Way Battle Resolution
```python
targets = group_attacks_by_target(this_tick_attacks)
for target, attackers in targets:
    if len(attackers) > 1:
        destroy_all_fleets(attackers)  # mutual destruction
    else:
        resolve_single_combat(attackers[0], target)
```

### State Sync
- On player join: full state snapshot broadcast
- On reconnect within 30s: full snapshot resync
- After 30s: player enters spectator mode (no re-join)

### Host Dropout (MVP)
- Game ends immediately
- All clients show recap/end screen with match summary
- REMATCH CTA (rejoins lobby)
- Implementation: ~2 hours

### Host Migration (v1.1 roadmap)
- Clients maintain full `GameState` mirror + 10-snapshot ring buffer (~20KB RAM per client)
- On host dropout: lowest `client_id` becomes new host
- New host collects snapshots, picks highest `tick_seq`, broadcasts canonical state
- Dead-reckoning gap of ≤10 ticks reconciles cleanly

---

## Fog of War (Optional, map-dependent)

- Planets more than 3 hops from your nearest owned planet are hidden
- Visible planets: all planets within your supply chain + 1 hop beyond your border
- Enemy armies on hidden planets: not shown (only planet outline)
- Fog of war can be toggled per-map (some maps are full-visibility for faster play)

---

## Tutorial

- **Learn by doing only.** No tutorial screens or rule dumps.
- First match: single-player vs bots on a 2-planet tutorial island
- Coach marks appear on first occurrence of each mechanic (supply cut, Order unlock, BLITZ unlock, siege ring)
- Supply chain tap-to-highlight: tap any planet → glowing path shows supply route back to Capital + chokepoints highlighted in amber

---

## Bot Support

- Bots fill empty player slots (P2P lobby: human host sets bot count)
- Bot difficulty: 3 levels (Fodder / Rival / Warlord)
- Bots use same attack/defend logic as players; host computes bot decisions each tick (deterministic, no network overhead)

---

## Other Ideas
*(Interesting proposals from brainstorm that don't fit MVP, kept for future reference)*

DO NOT IMPLEMENT THOSE

- **Momentum resource** (Dax): BLITZ unlocks on first combat contact rather than a timer. Creates more organic skill expression but adds a new resource type — defer to v1.1 after playtesting the 60s lockout.
- **Three orders held** (Sam): 2 extras instead of 2 total (BLITZ + 2 relay orders). More decision anguish ("I have 3 orders, which 2 do I use?"). Consider if playtests show 2-total feels too thin.
- **Inheritance Instability (gen-rate delay)** (Alex/Sam): Instead of garrison drop, conquered territory generates at 0× for 10-15s then ramps. Tells the story of a kingdom in chaos more vividly — but Rei flagged 3-way battle edge cases. Revisit as an additive layer on top of garrison drop in v1.1.
- **Timelapse replay system** (Maya): already in v0.2 end screen; carry forward as a polish feature.
- **Domination bar** (v0.2 win condition): keeping only as a reference; replaced by Capital Elimination. Territory % shown in Crown Bar as % chips.
- **Full supply chain complexity viz**: animated, labeled supply threads per player with throughput numbers. Too cluttered for MVP; reserved for zoom-in detail level.
- **Auto-generated maps**: tile-based procedural gen with balanced spawn distances and guaranteed contested center. Low tech risk per Rei. Unlock after 2 hand-crafted maps ship.
- **Sector-holding bonus: Order unlock** (as alternative to Command Relay): hold a complete sector → earn an Order. Interesting alternative to physical Order Planet locations. Adds strategic depth but requires sector UI to communicate "bonus incoming." Consider for v1.1.
- **End-game narrative text**: brief AI-generated recap of the match story. "Alex swept the left flank before the first BLITZ fired. Sam held for 19 seconds. The last stand failed." Low-priority polish.
- **Cross-platform multiplayer lobby** (v1.0+): QR code to invite friends directly from lobby screen.
