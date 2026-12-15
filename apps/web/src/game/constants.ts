import type { CauseOfEnd, StratumId, ZoneSegment } from './types';

export const GRID_COLS = 31;
export const TILE_SIZE = 52;
export const PLAYFIELD_WIDTH = GRID_COLS * TILE_SIZE; // 1612px (~2.9x screen width, ~50% wider cavern)
export const SUB_RES = 4;
export const SUB_SIZE = TILE_SIZE / SUB_RES; // 13px
export const SUB_FULL_MASK = 0xffff;
export const BRUSH_RADIUS = 28;
export const POWER_BRUSH_RADIUS = 35;
export const SWEEP_RADIUS = 38;
export const POWER_SWEEP_RADIUS = 45;
export const SHOVEL_REACH = 36;
export const MAX_POINTER_RANGE = 112;
export const DEPTH_BAR_WIDTH = 42;
export const CANVAS_WIDTH = 560;
export const CANVAS_HEIGHT = 720;
export const MAX_MOBILE_CANVAS_HEIGHT = 1040;

export const METERS_PER_ROW = 1;
export const SURFACE_GROUND_ROW = 3;
export const MOB_ALERT_DEPTH_METERS = 7;
export const CHECKPOINT_INTERVAL_ROWS = 200; // 200m, 400m, 600m...
export const ESCAPE_SCORE_MULTIPLIER = 1.25;
export const STARTING_EXTRA_LIVES = 1;
export const MAX_EXTRA_LIVES = 2;
export const LIFE_BREAK_FREEZE_DURATION = 0.65;
export const LOOT_ROOM_TURBO_DURATION = 20;
export const LOOT_ROOM_ENLIGHTENED_DURATION = 15;

export type LootRoomBuffType = 'extra_life' | 'turbo_drill' | 'astral_flask' | 'flare_pack';

export const LOOT_ROOM_BUFF_TYPES: readonly LootRoomBuffType[] = [
  'extra_life',
  'turbo_drill',
  'astral_flask',
  'flare_pack',
];

export const LOOT_ROOM_BUFF_INFO: Record<
  LootRoomBuffType,
  { title: string; summary: string; accent: string; auraRgb: string; sparkle: string }
> = {
  extra_life: {
    title: 'SPARE LIFE',
    summary: 'Survive 1 fatal hit (max 2)',
    accent: '#34d399',
    auraRgb: '52, 211, 153',
    sparkle: '#d1fae5',
  },
  turbo_drill: {
    title: 'TURBO AUGER',
    summary: '20s super dig & bedrock break',
    accent: '#38bdf8',
    auraRgb: '56, 189, 248',
    sparkle: '#e0f2fe',
  },
  astral_flask: {
    title: 'TRANCE BREW',
    summary: '15s Enlightened surge',
    accent: '#e879f9',
    auraRgb: '232, 121, 249',
    sparkle: '#fae8ff',
  },
  flare_pack: {
    title: 'EQUIPMENT CACHE',
    summary: 'Max flares + Gold bar + Drill',
    accent: '#fbbf24',
    auraRgb: '251, 191, 36',
    sparkle: '#fef9c3',
  },
};

export const PLAYER_WIDTH = 28;
export const PLAYER_HEIGHT = 36;
export const GRAVITY = 1280;
export const MAX_FALL_SPEED = 560;
export const MOVE_SPEED = 245;
export const JUMP_VELOCITY = -470;
export const DIG_COOLDOWN = 0.175;
export const POWER_DIG_COOLDOWN = 0.175;
export const MAX_STORED_FLARES = 2;

/**
 * Mushroom spawn probabilities per earth-grid roll (0..1), tuned alongside DESIGN_NOTES.md.
 * Switch ACTIVE_MUSHROOM_PRESET between 'low' (rare/original) and 'high' (hot-streak heavy).
 */
export const MUSHROOM_SPAWN_PRESETS: Record<'low' | 'high', Record<StratumId, number>> = {
  low: {
    topsoil: 0.005, // 0.5% (depth >= 18m) — original e9de1df baseline
    clay_mains: 0.007, // 0.7%
    crypts: 0.008, // 0.8%
    bedrock: 0.007, // 0.7%
    ancient_ruins: 0.006, // 0.6%
    hollow_earth: 0.015, // 1.5%
    infernal_core: 0.004, // 0.4%
    flesh_abyss: 0.007, // 0.7%
    alien_station: 0.004, // 0.4%
  },
  high: {
    topsoil: 0.02, // 2.0% (depth >= 18m) — boosted 88b8962 / 4e7089c baseline
    clay_mains: 0.026, // 2.6%
    crypts: 0.028, // 2.8%
    bedrock: 0.026, // 2.6%
    ancient_ruins: 0.022, // 2.2%
    hollow_earth: 0.055, // 5.5%
    infernal_core: 0.015, // 1.5%
    flesh_abyss: 0.024, // 2.4%
    alien_station: 0.015, // 1.5%
  },
};

export const ACTIVE_MUSHROOM_PRESET: 'low' | 'high' = 'low';
export const MUSHROOM_SPAWN_RATES: Record<StratumId, number> =
  MUSHROOM_SPAWN_PRESETS[ACTIVE_MUSHROOM_PRESET];

export const ENLIGHTENED_DURATION = 7.5;
export const MOONSHINE_DURATION = 7.5;
export const NAUSEA_DURATION = 7.0;
export const SHARP_EDGE_DURATION = 7.5;
export const FLARE_BLIND_DURATION = 5.5;
export const FLARE_CREATURE_BLIND_RADIUS_PX = TILE_SIZE * 6.5;
export const HANGOVER_DURATION = 15.0;
export const TAR_BLIND_DURATION = 4.0;
export const TAR_FIRE_DURATION = 5.0;
export const SHOCK_WINDUP_DURATION = 0.85;
export const SHOCK_STUN_DURATION = 1.05;
export const SHOCK_RADIUS_PX = TILE_SIZE * 2.25;
export const TNT_FUSE_DURATION = 1.05;
export const BILE_SPIDER_CHASE_SPEED = 150;
export const BILE_GAS_CLOUD_DURATION = 2.8;
export const MAX_ENLIGHTENED_CHAIN = 5;
export const GOLD_RUSH_DURATION = 10;
export const GOLD_RUSH_CLUTCH_WINDOW = 2.0;
export const GOLD_RUSH_CLUTCH_EXTEND = 0.3;

export interface EnlightenedChainTier {
  level: number;
  grade: string;
  title: string;
  color: string;
  accent: string;
  border: string;
  bg: string;
  glow: string;
  label: string;
  bonus: number;
}

export function getEnlightenedChainTier(chain: number): EnlightenedChainTier {
  const level = Math.max(1, Math.min(MAX_ENLIGHTENED_CHAIN, Math.floor(chain)));
  if (level >= 5) {
    return {
      level: 5,
      grade: '5x',
      title: 'ASCENDED!!',
      color: '#fef08a',
      accent: '#fb7185',
      border: 'rgba(250, 204, 21, 0.94)',
      bg: 'linear-gradient(135deg, rgba(136, 19, 55, 0.94), rgba(88, 28, 135, 0.94))',
      glow: '0 6px 24px rgba(251, 113, 133, 0.48), 0 0 18px rgba(250, 204, 21, 0.38)',
      label: 'ASCENDED x5!',
      bonus: 1000,
    };
  }
  if (level === 4) {
    return {
      level: 4,
      grade: '4x',
      title: 'COSMIC VISION!',
      color: '#fde047',
      accent: '#f59e0b',
      border: 'rgba(245, 158, 11, 0.88)',
      bg: 'linear-gradient(135deg, rgba(69, 26, 3, 0.92), rgba(120, 53, 15, 0.9))',
      glow: '0 4px 18px rgba(245, 158, 11, 0.4)',
      label: 'COSMIC x4!',
      bonus: 700,
    };
  }
  if (level === 3) {
    return {
      level: 3,
      grade: '3x',
      title: 'TRANSCENDING',
      color: '#f5d0fe',
      accent: '#e879f9',
      border: 'rgba(217, 70, 239, 0.85)',
      bg: 'linear-gradient(135deg, rgba(59, 7, 100, 0.92), rgba(112, 26, 117, 0.9))',
      glow: '0 4px 16px rgba(217, 70, 239, 0.36)',
      label: 'ENLIGHTENED x3!',
      bonus: 400,
    };
  }
  if (level === 2) {
    return {
      level: 2,
      grade: '2x',
      title: 'THIRD EYE',
      color: '#bae6fd',
      accent: '#38bdf8',
      border: 'rgba(56, 189, 248, 0.82)',
      bg: 'linear-gradient(135deg, rgba(8, 47, 73, 0.92), rgba(15, 23, 42, 0.9))',
      glow: '0 4px 14px rgba(56, 189, 248, 0.3)',
      label: 'ENLIGHTENED x2!',
      bonus: 200,
    };
  }
  return {
    level: 1,
    grade: '1x',
    title: 'ENLIGHTENED',
    color: '#fbcfe8',
    accent: '#f472b6',
    border: 'rgba(236, 72, 153, 0.78)',
    bg: 'linear-gradient(135deg, rgba(80, 7, 36, 0.9), rgba(59, 7, 100, 0.88))',
    glow: '0 4px 12px rgba(236, 72, 153, 0.25)',
    label: 'ENLIGHTENED!',
    bonus: 0,
  };
}
export const GOLD_RUSH_LOOT_CHARGE = 4;
export const GOLD_RUSH_GOLD_TEETH_CHARGE = 2;
export const GOLD_RUSH_COFFIN_CHARGE = 0;
export const VAULT_BRICK_HP = 8;
export const VAULT_CHEST_HP = 2;
export const VAULT_CHEST_GOLD_RUSH_CHARGE = 50;
export const VAULT_CHEST_SCORE = 1200;

export const STALL_GRACE_SECONDS = 2.75;
export const STALL_CREEP_BASE_SPEED = 36;
export const STALL_CREEP_MAX_SPEED = 86;
export const SURFACE_LOITER_GRACE_SECONDS = 4.5;
export const SURFACE_LOITER_LIMIT_SECONDS = 10.5;

export const STRATA_CONFIG: Record<
  StratumId,
  {
    label: string;
    minDepth: number;
    bgTop: string;
    bgBottom: string;
    wallColor: string;
    ambientDarkness: number;
  }
> = {
  topsoil: {
    label: 'Graveyard Loam',
    minDepth: 0,
    bgTop: '#161311',
    bgBottom: '#211913',
    wallColor: '#120e0b',
    ambientDarkness: 0.25,
  },
  clay_mains: {
    label: 'Clay & Utility Mains',
    minDepth: 60,
    bgTop: '#1b1410',
    bgBottom: '#281812',
    wallColor: '#140d0a',
    ambientDarkness: 0.35,
  },
  crypts: {
    label: 'Forgotten Crypts',
    minDepth: 160,
    bgTop: '#12151c',
    bgBottom: '#181e29',
    wallColor: '#0d1016',
    ambientDarkness: 0.44,
  },
  bedrock: {
    label: 'Deep Smuggler Bedrock',
    minDepth: 300,
    bgTop: '#0d0e14',
    bgBottom: '#14121d',
    wallColor: '#09090e',
    ambientDarkness: 0.5,
  },
  ancient_ruins: {
    label: 'Buried Civilization',
    minDepth: 460,
    bgTop: '#19130b',
    bgBottom: '#261b0e',
    wallColor: '#120d07',
    ambientDarkness: 0.4,
  },
  hollow_earth: {
    label: 'Hollow-Earth Ecosystem',
    minDepth: 460,
    bgTop: '#071a1c',
    bgBottom: '#0b2729',
    wallColor: '#051214',
    ambientDarkness: 0.22,
  },
  infernal_core: {
    label: 'Infernal Core',
    minDepth: 460,
    bgTop: '#1a0808',
    bgBottom: '#2b0b09',
    wallColor: '#120505',
    ambientDarkness: 0.48,
  },
  flesh_abyss: {
    label: 'The Flesh Abyss',
    minDepth: 460,
    bgTop: '#1b070d',
    bgBottom: '#2e0b16',
    wallColor: '#13050a',
    ambientDarkness: 0.4,
  },
  alien_station: {
    label: 'Reptilian Xeno-Station',
    minDepth: 460,
    bgTop: '#07141c',
    bgBottom: '#0d222e',
    wallColor: '#050d13',
    ambientDarkness: 0.24,
  },
};

export const CYCLING_DEEP_STRATA: readonly StratumId[] = [
  'ancient_ruins',
  'hollow_earth',
  'infernal_core',
  'flesh_abyss',
  'alien_station',
];

export const DEEP_CYCLE_START_DEPTH = 460;

export function getStratumForDepth(
  depthMeters: number,
  zoneSegments?: readonly ZoneSegment[]
): StratumId {
  if (zoneSegments && zoneSegments.length > 0) {
    for (let i = 0; i < zoneSegments.length; i++) {
      const seg = zoneSegments[i];
      if (depthMeters >= seg.minDepth && depthMeters < seg.maxDepth) {
        return seg.id;
      }
    }
    if (depthMeters >= zoneSegments[zoneSegments.length - 1].maxDepth) {
      return zoneSegments[zoneSegments.length - 1].id;
    }
  }
  if (depthMeters >= 1280) return 'alien_station';
  if (depthMeters >= 1080) return 'flesh_abyss';
  if (depthMeters >= 880) return 'infernal_core';
  if (depthMeters >= 660) return 'hollow_earth';
  if (depthMeters >= 460) return 'ancient_ruins';
  if (depthMeters >= 300) return 'bedrock';
  if (depthMeters >= 160) return 'crypts';
  if (depthMeters >= 60) return 'clay_mains';
  return 'topsoil';
}

export const CAUSE_LABELS: Record<CauseOfEnd, { title: string; quips: string[] }> = {
  spotlight: {
    title: 'Like a Deer in Headlights',
    quips: [
      '"Hold it right there, old timer. Nobody walks out on their own funeral."',
      'Note to self: next time, dig under a shady oak tree first.',
      'Turns out 40 watt flashlights and Tommy guns beat thirty years on the shovel.',
      'Should have kept your head down when the boys peeked into the hole.',
    ],
  },
  tommy_gun: {
    title: 'Gunned Down on the Lawn',
    quips: [
      "Turns out hopping around upstairs wasn't part of the digging plan.",
      '"I said dig six feet, gramps, not tap-dance on the turf!"',
      'Note to self: the mobsters said dig your own grave for a reason.',
      'Pro tip: start digging BEFORE the Tommy gun starts singing.',
    ],
  },
  cave_in: {
    title: 'Cornered by a Hit Squad',
    quips: [
      '"End of the shaft, old timer. Boys on the ropes got you dead to rights."',
      'You should’ve dug faster, maybe then you wouldn’t have been riddled full of holes.',
      'Turns out gravity isn’t the only thing chasing you. Pack more flares next time.',
      '100 .45 ACP rounds to the chest beat thirty years with a shovel.',
    ],
  },
  steam_pipe: {
    title: 'Scalded by Steam Lines',
    quips: [
      'City maintenance never did mark that high-pressure steam line.',
      'Steamed like a street-cart hot dog at 11:55 AM.',
      'Looked for an escape tunnel, found the municipal boiler instead.',
      'Pro tip: when the brass valve glows red, step back.',
    ],
  },
  dynamite: {
    title: 'Blasted by Dynamite',
    quips: [
      'Thirty years of digging, zero years in bomb disposal.',
      'Good news: you cleared the boulders. Bad news: you were cleared too.',
      "The mob didn't even have to pull a trigger for that one.",
      'That fuse was shorter than a Monday morning temper.',
    ],
  },
  tar_fire: {
    title: 'Roasted in Blazing Tar',
    quips: [
      'Turns out TNT and subterranean crude oil make a very lively barbecue.',
      'Note to self: Bore Charges are safer around pitch black tar pits.',
      'The stone survived the fire. Your overalls did not.',
      'Just a little extra crispy and burnt at the bottom.',
    ],
  },
  falling_rubble: {
    title: 'Crushed by Loose Gravel',
    quips: [
      'Never stand under loose gravel when you pull the plug.',
      'Rule #1 of digging: things fall down, not sideways.',
      'Death by falling stones. Not exactly what you’d call a blaze of glory.',
      "That's what happens when you tickle unstable ground.",
    ],
  },
  digworm: {
    title: 'Snatched by a Digworm',
    quips: [
      'Ten feet of subterranean scissor jaws beats one rusty shovel.',
      'Pro tip: save your TNT, Bore Charges, or just be enlightened to face the big worms.',
      'Heard the dirt rumbling behind you, then felt the snap.',
      'Turns out you are not the only thing tunneling down here.',
    ],
  },
  lizard_shot: {
    title: 'Zapped by Lizard Security',
    quips: [
      'The Xeno-Station guards take trespassing way more seriously than the scientists.',
      'Note to self: when the green guy in visor armor flashes red, duck or drop-stomp.',
      'Thirty years dodging mobsters, done in by a subterranean plasma pistol.',
      'Next time, stay out of security sightlines or crump him from above.',
    ],
  },
  spider_shock: {
    title: 'Fried by a Clockwork Spider',
    quips: [
      'Ancients built those brass arachnids to guard the archives still holding a charge.',
      'Note to self: when the brass spider hisses, hop clear or drop stomp its chrome dome.',
      'Poking a live Tesla automaton with an iron shovel was never going to end well.',
      'Tasted like ozone and three thousand years of ancient engineering.',
    ],
  },
  bile_spider: {
    title: '???ed by a Bile Spider',
    quips: [
      'Whatever crawled out of those meat walls carried a sack full of kablooey and regrets.',
      'Note to self: blind the many eyed wall creeper with a flare or blow it up from afar.',
      'Between the blast, the bile hangover, and tar in your eyes, that flesh abyss takes no prisoners.',
      'Unfortunately for you, it lunged faster than a rusty shovel could dig through sinew.',
    ],
  },
  escaped: {
    title: 'Clean Getaway!',
    quips: [
      'Out through the drain tunnel while the boys upstairs are still staring into a hole.',
      'Left your flat cap behind as a decoy. Veteran digger move.',
      "First round at the diner's on whatever gold teeth you pocketed.",
      'Nothing says retirement like vanishing through a storm drain.',
    ],
  },
};

export function pickCauseQuip(cause: CauseOfEnd, rng: () => number = Math.random): string {
  const pool = CAUSE_LABELS[cause].quips;
  return pool[Math.floor(rng() * pool.length) % pool.length];
}

export const MOB_BARKS = {
  blinded: [
    'MY EYES! WHO THREW A FLARE?!',
    "AGH! I CAN'T SEE A THING!",
    'DID HE JUST FLASHBANG US?!',
    "MY RETINAS! WHERE'D HE GO?!",
  ],
  alert: [
    "HOLD IT RIGHT THERE, POPS!",
    "WE SEE YOUR SHOVEL! DON'T MOVE!",
    'LIGHT HIM UP, BOYS!',
  ],
  coffin: [
    'DID HE JUST SMASH A COFFIN?!',
    'HEY! SHOW SOME RESPECT DOWN THERE!',
  ],
  dynamite: [
    'WAS THAT DYNAMITE?!',
    "WHERE'D THE OLD MAN GET TNT?!",
  ],
  immortal: [
    'THE BULLETS ARE BOUNCING OFF HIM?!',
    'IS THE OLD MAN SOLID GOLD?!',
    "HE'S BULLETPROOF?!",
    "NOTHING'S EVEN SCRATCHING HIM!",
  ],
  stalling: [
    "HE'S STALLING! CLOSE IN, BOYS!",
    "NO MORE HIDIN'! PUSH DOWN!",
    'WE GOT HIM CORNERED UP HERE!',
  ],
  ambient: [
    "WHERE'D THE OLD MAN GO?!",
    "STOP DIGGIN' AND GET BACK HERE!",
    'HOW DEEP DOES THIS GRAVEYARD GO?!',
    'CHECK THE OTHER SHAFT!',
    "HE'S STILL DOWN THERE SOMEWHERE!",
  ],
} as const;
