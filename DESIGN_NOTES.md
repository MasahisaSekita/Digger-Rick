# Digger Rick — Balance & Design Notes

## Core Loop & Two-Phase Pacing Philosophy

Game balance is built around alternating between two distinct, high-contrast gameplay phases:

### 1. The "Hot Streak" Phase (Euphoric Momentum)
- **Feel:** Fast, chaotic, invincible flow state where chaining pickups snowballs into sustained speed and destruction.
- **Core Drivers:** Chaining **Enlightened** (Moonshine + Shrooms) and **Gold Rush** activations back-to-back.
- **Role in the Loop:**
  - Lets Rick carve straight through hazards, turn dynamite into instant blasts, ignore or deflect the Hit Squad's shots, and blast rapidly through deeper layers.
  - Serves as the primary reward window and score/depth accelerator—while building or topping up your 2-slot flare belt for when the streak eventually cools down.

### 2. The "Normal / Survival" Phase (High-Pressure Recovery)
- **Feel:** Tense, deliberate survival between streaks, especially at deep depths where the Hit Squad's pursuit speed ramps up aggressively.
- **Core Drivers:** Stored **Flares** (belt capacity of `2`; `Space` to throw, auto-throw on 3rd pickup), careful hazard navigation (TNT, steam pipes, falling gravel, crypt pillars), and staying out of the spotlight cone.
- **Role in the Loop:**
  - When a Hot Streak ends while the rappelling Hit Squad is descending rapidly, flares become a **deliberate survival resource** rather than passive pickup fodder.
  - Players time flare throws (`Space`) to blind the squad, knock back their pursuit line, and clear breathing room long enough to locate Moonshine, Mushrooms, or Loot to ignite the next Hot Streak.

## Tuning Guidelines
- **Harder to Ignite, Easier to Sustain:** Hitting a Hot Streak (especially Enlightened + Gold Rush chaining) should take deliberate effort and lucky/smart routing to ignite (higher Gold Rush meter cost, rare mushrooms), while maintaining it once rolling should feel fast and forgiving (Gold Rush refreshes Enlightened and holds it active even at `0.0s` until Gold Rush ends, final-2s `+0.3s` clutch gold extensions, Hot-Streak gold magnet).
- Keep **Enlightened** and **Gold Rush** impactful and chainable once rolling, without making them so effortless to maintain forever that stored flares lose value.
- Scale deep-zone Hit Squad pressure so that surviving "down" phases at high depth genuinely rewards carrying `1–2` flares out of each Hot Streak.
- Keep normal shovel digging streamlined (full power swing on directional movement/aim) so players focus cognitive load during Normal phases on routing, hazard dodging, and flare timing.

## Spawn Rate Tuning Reference (Mushrooms)

Controlled by `ACTIVE_MUSHROOM_PRESET` & `MUSHROOM_SPAWN_PRESETS` in `apps/web/src/game/constants.ts`:

| Zone | Low / Rare Preset (`low` — Active) | High / Hot-Streak Preset (`high`) |
| --- | --- | --- |
| `topsoil` (depth >= 18m) | `0.5%` (`0.005`, `roll >= 0.995`) | `2.0%` (`0.020`, `roll >= 0.980`) |
| `clay_mains` | `0.7%` (`0.007`, `roll >= 0.993`) | `2.6%` (`0.026`, `roll >= 0.974`) |
| `crypts` | `0.8%` (`0.008`, `roll >= 0.992`) | `2.8%` (`0.028`, `roll >= 0.972`) |
| `bedrock` | `0.7%` (`0.007`, `roll >= 0.993`) | `2.6%` (`0.026`, `roll >= 0.974`) |
| `ancient_ruins` | `0.6%` (`0.006`, `roll >= 0.994`) | `2.2%` (`0.022`, `roll >= 0.978`) |
| `hollow_earth` | `1.5%` (`0.015`, `roll >= 0.985`) | `5.5%` (`0.055`, `roll >= 0.945`) |
| `infernal_core` | `0.4%` (`0.004`, `roll >= 0.996`) | `1.5%` (`0.015`, `roll >= 0.985`) |

- `low` restores the original `e9de1df` rarity (plus proportionally scaled deep biomes from `4e7089c`).
- `high` preserves the boosted `88b8962` / `4e7089c` rates for fast Enlightened chaining.

## Planned Future Features (Not Yet Implemented)
1. **1 Unique Block per Biome (Partially Implemented):** Give each stratum a signature interactive/environmental tile beyond its base earth block (still need unique blocks for Topsoil, Clay & Mains, Crypts, Bedrock, and additional biomes beyond Hollow Earth's `bounce_cap`):
   - **Infernal Core (Hell) — Oil / Tar Block (Implemented):** Heavy tar-splatter vision blind even while Enlightened; TNT blasts ignite nearby exposed block surfaces with lethal fire without destroying those blocks (Bore Charges blast it cleanly).
   - **Ancient Ruins — Geared Shock Machine / Relic (Implemented):** Clockwork brass-gear relic that winds up when touched and shocks/freezes Rick in range unless Enlightened or in Gold Rush.
2. **Biome-Specific Roaming Monsters (Expanding Giant Worm):** Expand the tunneling Giant Worm boss/chaser concept into unique roaming monsters tailored to different biomes that stalk, patrol, or ambush Digger Rick underground.
3. **Opening Cutscene:** Expand the surface mobster confrontation into a dedicated animated opening cutscene before digging begins.
4. **Improved Death Visuals:** Upgrade in-canvas death animations and Game Over cause visuals for more impact and polish.
5. **Milestones, Flat-Cap Unlocks & Daily Seeded Drop:** Arcade progression unlocks (cosmetic hats / light perks tied to stats milestones like deep depth, Enlightened streaks, and escapes) plus a seeded Daily Drop mode.
6. **Buried Structures & Open Biomes / Caverns:**
   - Embedded visual/structural silhouettes while digging through earth (e.g. buried stone building outlines and columns framed inside contrasting softer earth in Ancient Ruins so you discover shapes naturally as you dig without changing digging feel).
   - Giant fossilized skeleton structures and larger open subterranean caverns—especially in Hollow Earth, including full open cavern chambers featuring subterranean trees and giant mushrooms (both spawning generous clusters of collectible shrooms).
7. **More Biomes:** Expand the underground progression and deep-cycle pool with additional distinct strata beyond the current 7 zones:
   - **Flesh / Body-Horror ("MeatCanyon ARG"-style) Biome:** Uncanny, grotesque fleshy subterranean organic biome inspired by surreal horror/MeatCanyon ARG aesthetics.
   - **Secret Underground Alien / Lizard-People Station:** A sleek, sterile sci-fi subterranean complex full of lizard people, structured as deliberate metallic corridors and small connected rooms—packed with way more pipes, conduits, and machinery in normal generation rather than traditional rough-dug earth/cavern generation.
8. **Terraria-Style Varied Terrain & Loot Pockets:** Add organic multi-material terrain layering and occasional natural open pockets/chambers scattered through the earth with loot, pickups, or props lying inside.
9. **Unique & Funny Biome Environmental Props / Easter Eggs:** Add a ton more distinct, humorous static details that randomly appear as you dig through each zone:
   - **Infernal Core (Hell):** Buried/background gag scenes like someone comically being tormented, glowing chalk/brimstone pentagrams, etc.
   - **Ancient Ruins:** Brainstorm unique humorous/curious buried relics, statues, murals, or trapped/forgotten temple gags specific to the ruins.
10. **Tutorial Section (Low Priority):** Dedicated interactive/visual guide teaching core mechanics (digging & aiming, Moonshine + Mushroom Enlightened chaining up to `5x`, Gold Rush, Flares, Escape Hatches). Hold off until core gameplay settles, since the game is changing rapidly right now.
11. **Escape Doors / Hatches Rework (Loot Room & Buffs):** Rework exit doors into **Loot Rooms**—entering a door should **never end the run**. Instead, opening a door leads into a loot room that grants the player a meaningful run buff—such as a **1-Up style extra life** (surviving a lethal hit without dying), **temporarily increased digging speed**, **temporarily extended Enlightened duration**, or similar rewards/resupplies—and lets the run continue downward.
12. **Stompable / Crushable Underground Critters & Wildlife:** Populate tunnels and open caverns across biomes with general underground wildlife—like burrowing moles in earthy strata, cavern critters in Hollow Earth, beetles, etc.—that scuttle around and can be bug-stomped / crumped to bits when Rick drops onto them.
13. **Boss Fights:** Eventually add full boss fight encounters during runs (e.g., milestone depth / biome guardians or escalated Hit Squad / monster boss battles).
14. **Breakable Brick Vaults Rework:** Turn Brick Vaults into **rare, high-value** diggable structures (not overly common; reinforced brick walls that take noticeably longer than normal earth to breach) containing a large pile of gold alongside both a **Mushroom** and **Moonshine** (rewarding the extra dig time with big score + a guaranteed Enlightened combo).

## Tentative / Under Consideration (Unsure)
- **Clutch Survival & Anti-Mob Counterplay Extras:** Ideas under evaluation for Phase 2 survival—`"CLUTCH!"` bonus for triggering flares within `1–2m` of the Hit Squad, hitting lit TNT upward to rattle/stall the squad’s ropes, and Greed Bonuses (`+1 Flare` / Gold Rush charge) for intentionally skipping Escape Hatches.

## Technical & Bundle Size Budget
- **2 MB Browser Cap:** The shipped web game (`apps/web/dist`) should try to **never exceed 2 MB** total in the browser, keeping initial load instant and CloudFront/S3 Free Tier bandwidth usage minimal. Favor procedural Canvas/Web Audio generation, keep JS lean (code-split non-essential UI if needed), and avoid shipping heavy unoptimized media/assets.

## Backend Stack Direction Note
- **Spring Boot for Phase 2 (`apps/api`):** The Phase 2 backend is built on **Spring Boot (Java 21)** instead of ASP.NET Core (`.NET`), reserving `.NET` for a planned future **Godot-powered** game project.

## Rendering Polish Notes
- **Internal 2×2 Diagonal Corners & Airy Items:** Fixed concave corner fillets (`drawTunnelCornerFillets`, `drawSubCellEarth`) so wedges only bridge true L-shaped interior corners (where the diagonal neighbor sub-cell is also solid), preventing opposing wedges from pinching across `2×2` diagonal gaps or sticking out beside airy tiles like `bounce_cap` and open floor pickups (`isBuriedInStratum`). Still worth keeping an eye on adjacent mixed-material diagonal blocks for any subtle rim-junction smoothing needed later.



