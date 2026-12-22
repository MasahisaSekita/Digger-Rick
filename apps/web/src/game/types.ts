export type GamePhase = 'title' | 'intro' | 'playing' | 'paused' | 'dying' | 'gameover';

export type ControlMode = 'mouse_keyboard' | 'keyboard';

export interface AudioSettings {
  muted: boolean;
  masterVolume: number;
  musicVolume: number;
  sfxVolume: number;
}

export type StratumId =
  | 'topsoil'
  | 'clay_mains'
  | 'crypts'
  | 'bedrock'
  | 'ancient_ruins'
  | 'hollow_earth'
  | 'infernal_core'
  | 'flesh_abyss'
  | 'alien_station';

export interface ZoneSegment {
  minDepth: number;
  maxDepth: number;
  id: StratumId;
}

export type EarthTileType =
  | 'dirt'
  | 'clay'
  | 'rock'
  | 'ruin_stone'
  | 'moss_earth'
  | 'hellstone'
  | 'flesh_mass'
  | 'station_alloy';

export type TileType =
  | 'empty'
  | EarthTileType
  | 'root'
  | 'coffin'
  | 'pipe'
  | 'steam_pipe'
  | 'boulder'
  | 'gravel'
  | 'crypt_brick'
  | 'vault_brick'
  | 'vault_chest'
  | 'dynamite'
  | 'escape_hatch'
  | 'loot'
  | 'sharp_edge'
  | 'lantern_flare'
  | 'bore_bomb'
  | 'moonshine'
  | 'mushroom'
  | 'bounce_cap'
  | 'tar_oil'
  | 'bile_acid'
  | 'shock_relic'
  | 'extra_life'
  | 'turbo_drill'
  | 'astral_flask'
  | 'flare_pack';

export type TileDecorKind =
  | 'saddam_head'
  | 'saddam_legs'
  | 'obsidian'
  | 'vesuvius_l'
  | 'vesuvius_r'
  | 'ruins_mural_l'
  | 'ruins_mural_r'
  | 'ruins_free_gold_hand'
  | 'ruins_lintel'
  | 'ruins_column'
  | 'fossil_skull'
  | 'fossil_spine'
  | 'fossil_rib_top'
  | 'fossil_rib_bot'
  | 'fossil_tail'
  | 'cavern_tree_trunk'
  | 'cavern_tree_canopy'
  | 'giant_shroom_stem'
  | 'giant_shroom_cap'
  | 'kaiju_skull_back'
  | 'kaiju_skull_snout'
  | 'kaiju_neck_jaw'
  | 'kaiju_jaw_lower'
  | 'kaiju_dorsal'
  | 'kaiju_rib_l'
  | 'kaiju_rib_r'
  | 'kaiju_arm'
  | 'kaiju_pelvis'
  | 'kaiju_leg'
  | 'kaiju_foot'
  | 'kaiju_tail'
  | 'kaiju_tail_bend'
  | 'kaiju_tail_tip'
  | 'ribcage_vault_top'
  | 'ribcage_vault_mid'
  | 'ribcage_vault_base'
  | 'flesh_eye'
  | 'organ_heart_tl'
  | 'organ_heart_tr'
  | 'organ_heart_bl'
  | 'organ_heart_br'
  | 'organ_stomach_wall'
  | 'organ_gut'
  | 'organ_lung'
  | 'station_conduit'
  | 'station_vent'
  | 'station_pod_bot'
  | 'station_pod_top'
  | 'station_console'
  | 'station_server'
  | 'station_holo'
  | 'lizard_scientist'
  | 'lizard_security'
  | 'ruins_bookshelf'
  | 'ruins_lectern'
  | 'ruins_brazier';

export interface Tile {
  type: TileType;
  hp: number;
  maxHp: number;
  /** Visual variant index (0-3) for subtle texture variety */
  variant: number;
  /** Optional generated structure / Easter egg visual attached to this physical tile */
  decor?: TileDecorKind;
  /** Horizontally mirrors the tile decor (e.g. left- vs right-facing skeletons) */
  decorFlip?: boolean;
  /** Countdown in seconds when triggered (e.g. dynamite fuse, gravel, or shock_relic wind-up) */
  fuseTimer?: number;
  /** Remaining seconds of burning surface fire ignited when TNT blasts tar_oil */
  fireTimer?: number;
  /** Phase offset for cyclical steam vents */
  steamPhase?: number;
  /** Direction this steam_pipe vents steam when that side is open */
  steamDir?: 'up' | 'down' | 'left' | 'right';
  /** Whether a steam vent is currently erupting */
  steamActive?: boolean;
  /** Whether this tile was already triggered/looted */
  triggered?: boolean;
  /** 16-bit 4x4 sub-cell bitmask for brush-carved earth tiles (0xffff = intact) */
  subMask?: number;
  /** True when the player actually dug or passed through this tile */
  playerDug?: boolean;
  /** True when this pickup was spawned exclusively as a Gold Rush bonus */
  goldRushBonus?: boolean;
  /** Original earth tile replaced by a Gold Rush bonus pickup so it reverts cleanly */
  goldRushOriginalType?: EarthTileType;
  /** Depth marker linking a 200m checkpoint room's item & escape hatch (pick one) */
  checkpointRoom?: number;
  /** Chain detonation hop depth when lit by another blast */
  chainDepth?: number;
}

export type CauseOfEnd =
  | 'spotlight'
  | 'tommy_gun'
  | 'cave_in'
  | 'steam_pipe'
  | 'dynamite'
  | 'tar_fire'
  | 'falling_rubble'
  | 'digworm'
  | 'lizard_shot'
  | 'spider_shock'
  | 'bile_spider'
  | 'escaped';

export interface RunStats {
  id: string;
  depthMeters: number;
  durationSeconds: number;
  obstaclesCleared: number;
  coffinsSmashed: number;
  score: number;
  maxCombo: number;
  escaped: boolean;
  checkpointsReached: number;
  longestEnlightenedSeconds?: number;
  longestGoldRushSeconds?: number;
  soberSeconds?: number;
  endStratum?: StratumId;
  causeOfEnd: CauseOfEnd;
  endQuip?: string;
  playedAt: string;
  dateTag?: string;
  runToken?: string;
}

export interface DeathLogEntry {
  depthMeters: number;
  cause: Exclude<CauseOfEnd, 'escaped'>;
  stratum: StratumId;
  playedAt: string;
  dateTag?: string;
  durationSeconds?: number;
  longestGoldRushSeconds?: number;
  longestEnlightenedSeconds?: number;
  soberSeconds?: number;
  score?: number;
}

export interface GuestProfile {
  bestDepth: number;
  bestScore: number;
  bestEnlightenedSeconds: number;
  totalRuns: number;
  totalEscapes: number;
  causeCounts: Record<CauseOfEnd, number>;
  depthByCause: Record<CauseOfEnd, number>;
  deathsByZone: Record<StratumId, number>;
  deathLog: DeathLogEntry[];
  recentRuns: RunStats[];
  latestClaimableRun: RunStats | null;
}

export interface LifeBreakFx {
  timer: number;
  duration: number;
  remainingLives: number;
  originX: number;
  originY: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  depthMeters: number;
  score: number;
  combo: number;
  maxCombo: number;
  durationSeconds: number;
  suspicion: number; // 0..100
  heatDistanceMeters: number;
  stratum: StratumId;
  stratumLabel: string;
  sharpEdgeTimer: number;
  flareBlindTimer: number;
  storedFlares: number;
  goldRushCharge: number; // 0..100
  goldRushTimer: number; // >0 when active
  moonshineTimer: number; // >0 when Moonshine fast dig is active
  moonshineGrace: boolean; // true while Moonshine 1-hit shield is intact
  extraLives: number; // banked 1-Up rescues from Loot Rooms (0..2)
  lifeLostFreezeTimer: number; // >0 brief hit-stop while spare-life heart breaks
  turboDigTimer: number; // >0 when Turbo Auger overdrive digging is active
  nauseaTimer: number; // >0 when dizzy from mushrooms
  enlightenedStreakSeconds: number; // active continuous Moonshine + Mushroom streak
  longestEnlightenedSeconds: number; // longest Enlightened streak in this run
  enlightenedActive: boolean; // true while Enlightened is active (including 0.0s held by Gold Rush)
  enlightenedChain: number; // Moonshine/Mushroom pickups chained in current Enlightened streak
  hangoverTimer: number; // >0 cooldown after Enlightened ends before re-entering Enlightened
  pukeTimer: number; // >0 brief reaction when consuming booze/shrooms during Hangover
  flinchTimer: number; // >0 brief startled reaction on grace hit-save or nearby TNT blast
  tarBlindTimer: number; // >0 heavy tar-splatter blindness duration
  shockTimer: number; // >0 stun freeze duration from Ancient Ruins shock relic
  nearEscapeHatch: boolean;
  checkpointsReached: number;
  obstaclesCleared: number;
  coffinsSmashed: number;
  lastRun: RunStats | null;
  introBeat: number;
  muted: boolean;
  mobAlerted: boolean;
  controlMode: ControlMode;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

export interface FloatingText {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export type PickupTileType =
  | 'loot'
  | 'sharp_edge'
  | 'lantern_flare'
  | 'bore_bomb'
  | 'moonshine'
  | 'mushroom'
  | 'bounce_cap'
  | 'extra_life'
  | 'turbo_drill'
  | 'astral_flask'
  | 'flare_pack';

export interface FallingPickup {
  type: PickupTileType;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vrot: number;
  variant: number;
  settled?: boolean;
  goldRushBonus?: boolean;
  goldRushOriginalType?: EarthTileType;
  checkpointRoom?: number;
}

export interface FallingRubble {
  x: number;
  y: number;
  vx?: number;
  vy: number;
  bounced?: boolean;
}

export interface RicochetBullet {
  startX: number;
  startY: number;
  hitX: number;
  hitY: number;
  endX: number;
  endY: number;
  timer: number;
  duration: number;
}

export interface BoreBlastEffect {
  x: number;
  y: number;
  angle: number;
  timer: number;
  duration: number;
  golden: boolean;
}

export interface TntBlastEffect {
  x: number;
  y: number;
  timer: number;
  duration: number;
}

export type CritterKind =
  | 'mole'
  | 'sewer_rat'
  | 'scarab'
  | 'rock_crab'
  | 'clockwork_bug'
  | 'clockwork_spider'
  | 'bile_spider'
  | 'glow_grub'
  | 'magma_imp'
  | 'flesh_maggot'
  | 'lizard_drone'
  | 'lizard_scientist'
  | 'lizard_security';

export interface Critter {
  x: number;
  y: number;
  vx: number;
  vy: number;
  dir: -1 | 1;
  kind: CritterKind;
  speed: number;
  phase: number;
  squishColor: string;
  squishedTimer?: number;
  panicTimer?: number;
  /** Lizard security alert/aim wind-up before firing, or Clockwork Spider hiss wind-up */
  alertTimer?: number;
  alertMaxTimer?: number;
  aimAngle?: number;
  shotCooldown?: number;
  blindTimer?: number;
  /** Bile Spider wall-aggro, pre-lunge swell, lunge timer, TNT-style fuse timer, and melee clang throttle */
  wallAlerted?: boolean;
  lungeWindupTimer?: number;
  lungeTimer?: number;
  fuseTimer?: number;
  fuseFromFlare?: boolean;
  clangCooldown?: number;
}

export interface DigwormSegment {
  x: number;
  y: number;
}

export interface Digworm {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  speed: number;
  phase: number;
  alerted: boolean;
  alertFlashTimer: number;
  jawSnapTimer: number;
  blindTimer: number;
  digSoundCooldown: number;
  clangCooldown: number;
  segments: DigwormSegment[];
}

export type CreatureGibKind =
  | 'head'
  | 'segment'
  | 'jaw'
  | 'bile_eye'
  | 'bile_sac'
  | 'bile_leg';

export interface CreatureGib {
  kind: CreatureGibKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vrot: number;
  radius: number;
  colorIndex: number;
  life: number;
  maxLife: number;
}

export interface GasCloudEffect {
  x: number;
  y: number;
  radius: number;
  timer: number;
  duration: number;
}

export interface LizardProjectile {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
}

export interface PlayerState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: -1 | 1;
  grounded: boolean;
  digSwingTimer: number;
  powerStrikeTimer: number;
  walkPhase: number;
  aimAngle: number;
}

export interface AimTarget {
  brushX: number;
  brushY: number;
  radius: number;
  row: number;
  col: number;
  isDigging: boolean;
  isDestructible: boolean;
  inRange: boolean;
}

export interface DeathSequence {
  cause: CauseOfEnd;
  timer: number;
  duration: number;
  originX: number;
  originY: number;
  hatOffsetY: number;
  hatVy: number;
  hatVx: number;
  hatRot: number;
  impactX?: number;
  impactY?: number;
}

export type MobBarkTone = 'blinded' | 'alert' | 'angry';

export interface MobBark {
  text: string;
  timer: number;
  maxTimer: number;
  tone: MobBarkTone;
}

export interface FlareProjectile {
  startX: number;
  startY: number;
  x: number;
  y: number;
  timer: number;
  duration: number;
  arcOffset: number;
  targetWorm?: Digworm;
  targetCritter?: Critter;
  targetX?: number;
  targetY?: number;
}

export interface FlareBurst {
  x: number;
  y: number;
  timer: number;
  duration: number;
}

export interface DiscardedTool {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vrot: number;
  life: number;
  maxLife: number;
}

export interface TouchStickState {
  active: boolean;
  anchorX: number;
  anchorY: number;
  currentX: number;
  currentY: number;
}

export interface ShockArcEffect {
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  hitPlayer: boolean;
  timer: number;
  duration: number;
}

export interface RenderState {
  phase: GamePhase;
  introBeat: number;
  time: number;
  rows: Tile[][];
  player: PlayerState;
  cameraX: number;
  cameraY: number;
  collapseY: number;
  spotlightX: number;
  suspicion: number;
  flareBlindTimer: number;
  storedFlares: number;
  sharpEdgeTimer: number;
  goldRushTimer: number;
  moonshineTimer: number;
  moonshineGrace: boolean;
  extraLives: number;
  turboDigTimer: number;
  graceInvulnTimer: number;
  nauseaTimer: number;
  enlightenedActive: boolean;
  enlightenedChain: number;
  hangoverTimer: number;
  pukeTimer: number;
  tarBlindTimer: number;
  shockTimer: number;
  shakeAmount: number;
  particles: Particle[];
  floatingTexts: FloatingText[];
  fallingRubble: FallingRubble[];
  fallingPickups: FallingPickup[];
  critters: Critter[];
  digworms: Digworm[];
  creatureGibs: CreatureGib[];
  lizardProjectiles: LizardProjectile[];
  nearEscapeHatch: boolean;
  depthMeters: number;
  bestDepthMeters: number;
  passedBestDepth: boolean;
  zoneSegments: readonly ZoneSegment[];
  deathSequence: DeathSequence | null;
  lifeBreakFx: LifeBreakFx | null;
  aimTarget: AimTarget | null;
  mobAlerted: boolean;
  mobBark: MobBark | null;
  activeFlares: FlareProjectile[];
  flareBursts: FlareBurst[];
  discardedTools: DiscardedTool[];
  ricochetBullets: RicochetBullet[];
  boreBlasts: BoreBlastEffect[];
  tntBlasts: TntBlastEffect[];
  shockArcs: ShockArcEffect[];
  gasClouds: GasCloudEffect[];
  touchStick: TouchStickState;
  viewHeight: number;
}
