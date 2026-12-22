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
- **Spare Lives vs. Hit Squad Lethality:** Runs start with `1` spare life (capped at `2` via Loot Rooms), triggering a brief `0.65s` hit-stop heart-break animation and progressively bruised HUD portrait on lethal hazards. However, getting caught directly by the rappelling **Mafia Hit Squad** ends the run immediately (bypassing spare lives and Moonshine Grace).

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
| `flesh_abyss` | `0.7%` (`0.007`, `roll >= 0.993`) | `2.4%` (`0.024`, `roll >= 0.976`) |
| `alien_station` | `0.4%` (`0.004`, `roll >= 0.996`) | `1.5%` (`0.015`, `roll >= 0.985`) |

- `low` restores the original `e9de1df` rarity (plus proportionally scaled deep biomes).
- `high` preserves the boosted `88b8962` / `4e7089c` rates for fast Enlightened chaining.

## Next Phase — Chaotic Multiplayer Dig Race
- **Concept:** A chaotic "dig down the fastest" real-time multiplayer race where multiple Ricks dig simultaneously inside the same shared cavern box—supporting both **friends** (private room codes) and **strangers** (public drop-in/matchmade lobbies).
- **Shared World & Friendly Fire:** Everyone carves the same seeded terrain, competes for the same pickups and checkpoint Loot Rooms, and can freely sabotage each other using TNT/bore-bomb blasts, falling gravel drops, tar/acid/shock traps, shovel knockback, and head-stomps ("CRUMPED!") while a shared Hit Squad pursuit line chases the pack down.
- **Regroup Milestones (Stage Stops):** Periodic depth checkpoints act like Tour de France stage stops where everyone pauses and waits for the pack to regroup so the gap between players never grows too wide; the **first player to reach the checkpoint** earns a **run buff** plus a **score multiplier buff** before the next leg starts.
- **Win Conditions:** The winner is either the player with the **highest score** or the **last Rick standing**.

## Planned Future Features (Not Yet Implemented / Partial)
1. **1 Unique Block per Biome (Partially Implemented):** Signature interactive/environmental tiles beyond each stratum's base earth block:
   - **Still needed:** Unique signature blocks for **Topsoil**, **Clay & Mains**, **Crypts**, and **Bedrock**.
   - *(Already implemented: Hollow Earth `bounce_cap`, Infernal Core `tar_oil`, Ancient Ruins `shock_relic`, Flesh Abyss `bile_acid`, and Alien Station `station_alloy` circuit/machinery tiles.)*
2. **Milestones, Flat-Cap Unlocks & Daily Seeded Drop (Partially Implemented):** Add arcade progression unlocks (cosmetic hats / light perks tied to lifetime milestones like deep depth, Enlightened streaks, and escapes) and a seeded **Daily Drop** gameplay mode *(the `daily` leaderboard filter and paginated cross-date run history `GET /me/runs` already exist, but runs aren't daily-seeded yet)*.
3. **Terraria-Style Varied Terrain & Loot Pockets (Partially Implemented):** Strata currently blend adjacent earth types alongside vaults, caverns, and gag chambers; still room for richer multi-material vein layering and frequent small natural open pockets stuffed with loot/pickups scattered through normal earth.
4. **Tutorial Section (Low Priority):** Dedicated interactive/visual guide teaching core mechanics (digging & aiming, Moonshine + Mushroom Enlightened chaining up to `5x`, Gold Rush, Flares, Escape Hatches / Loot Rooms).
5. **Boss Fights:** Full boss encounters during runs (e.g., milestone depth / biome guardians or escalated Hit Squad / monster battles).

## Implemented Features (Moved from Roadmap)
- **Biome-Exclusive Deep Roaming Enemies (`460m+`):** Each deep biome pairs players against a distinct primary threat rather than overlapping multiple hostile enemies at once:
  - **Digworms (`hollow_earth` & `infernal_core`):** Armored burrowing worms that dig toward Rick (`1` HP damage, scattered gibs on death, blinded by Flares, killed by TNT, Bore Bombs, or Enlightened/Gold Rush drills). Explicitly excluded from `ancient_ruins`, `flesh_abyss`, and `alien_station`.
  - **Clockwork Spiders (`ancient_ruins`):** Dwemer-inspired brass spiders in open temple/library rooms that hiss (`0.7s` wind-up) before discharging an arc shock (`1` HP + brief stun, counter-shocking un-immortal shovel swings, killed by drop-stomps, TNT, Bore Bombs, or Enlightened/Gold Rush).
  - **Bile Spiders (`flesh_abyss`):** Wall-crawling volatile spiders (`160 px/s` chase) that wind up and lunge/explode in an acid/TNT blast + toxic gas cloud (halt & hiss before exploding when hit by Flares, or killed by TNT, Bore Bombs, or Enlightened/Gold Rush).
  - **Lizard Security (`alien_station`):** Patrolling guards that alert on sight and fire plasma shots after wind-up (`1` HP damage, drop-stompable, blinded by Flares).
- **Opening Cutscene:** Dedicated 4-beat animated `IntroSlideshow` establishing the surface mobster confrontation before digging begins.
- **Improved Death Visuals:** Dedicated `DeathIllustration` artwork per cause of death alongside in-canvas death sequences and the `0.65s` 1-UP heart-break hit-stop + progressively beat-up HUD portrait (`0 / 1 / 2` spare lives).
- **Buried Structures, Fossils & Open Biomes / Caverns:** Embedded structures & silhouettes (`ruins_temple`, `ruins_library`, fossils, organs), giant kaiju ribcage vaults, Hollow Earth tree & giant-mushroom shroom caverns, and compact man-made temple/library halls in Ancient Ruins.
- **Additional Deep Biomes (`flesh_abyss` & `alien_station`):** Surreal MeatCanyon-inspired **Flesh Abyss** biome (`flesh_mass`, blinking `flesh_eye`, `bile_acid`, organ structures) and sterile subterranean **Alien / Lizard-People Station** (`station_alloy` modular corridors, pipes, and Lizard Folk that panic and sprint away with sweat droplets when facing Rick on the same horizontal Y axis).
- **Biome Environmental Props & Easter Eggs:** Saddam hiding spot, Pompeii/Vesuvius ash cast, Hell glowing brimstone pentagrams & pitchfork imp chalk sketches, Ancient Ruins murals, golden hand trap, bookshelves, lecterns, and flickering braziers.
- **Escape Hatches & Checkpoint Loot Rooms:** Reaching a checkpoint chamber presents one of four centered run buffs (`SPARE LIFE` capped at `2`, `TURBO AUGER` `20s` super dig + unbreakable/bedrock breaching even while sober, `TRANCE BREW` `15s` Enlightened surge, `EQUIPMENT CACHE` max flares + full Gold Rush bar + drill) plus an **Escape** hatch on the far side (`1.25x` run score multiplier; sealing once you claim the center buff).
- **Crushable Underground Critters & Wildlife:** 9 biome-specific scuttling critters (`mole`, `sewer_rat`, `scarab`, `rock_crab`, `clockwork_bug`, `glow_grub`, `magma_imp`, `flesh_maggot`, `lizard_drone`) plus drop-stompable ("CRUMPED!") station Lizard Scientists & Security.
- **Breakable Brick Vaults:** Rare reinforced `vault_brick` bunkers (`185m+`) housing a `vault_chest` (`+50%` Gold Rush charge + big score) alongside guaranteed **Moonshine** + **Mushroom**.

## Tentative / Under Consideration (Unsure)
- **Clutch Survival & Anti-Mob Counterplay Extras:** Ideas under evaluation for Phase 2 survival—`"CLUTCH!"` bonus for triggering flares within `1–2m` of the Hit Squad, hitting lit TNT upward to rattle/stall the squad’s ropes, and Greed Bonuses (`+1 Flare` / Gold Rush charge) for intentionally skipping Escape Hatches.

## Technical & Bundle Size Budget
- **2 MB Browser Cap:** The shipped web game (`apps/web/dist`) should try to **never exceed 2 MB** total in the browser, keeping initial load instant and CloudFront/S3 Free Tier bandwidth usage minimal. Currently builds at ~`810 kB` raw / ~`226 kB` gzipped (`767.45 kB` JS, `37.91 kB` CSS) via procedural Canvas/Web Audio generation with zero heavy external media assets.

## Backend Stack Direction Note
- **Spring Boot for Phase 2 (`apps/api`):** The Phase 2 backend is built on **Spring Boot (Java 21)** instead of ASP.NET Core (`.NET`), reserving `.NET` for a planned future **Godot-powered** game project.

## Rendering Polish Notes
- **Internal 2×2 Diagonal Corners & Airy Items:** Fixed concave corner fillets (`drawTunnelCornerFillets`, `drawSubCellEarth`) so wedges only bridge true L-shaped interior corners (where the diagonal neighbor sub-cell is also solid), preventing opposing wedges from pinching across `2×2` diagonal gaps or sticking out beside airy tiles like `bounce_cap` and open floor pickups (`isBuriedInStratum`). Still worth keeping an eye on adjacent mixed-material diagonal blocks for any subtle rim-junction smoothing needed later.



