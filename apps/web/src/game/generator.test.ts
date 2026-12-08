import { describe, expect, it } from 'vitest';
import {
  CHECKPOINT_INTERVAL_ROWS,
  GRID_COLS,
  LOOT_ROOM_BUFF_TYPES,
  SUB_FULL_MASK,
  SUB_SIZE,
  SURFACE_GROUND_ROW,
  TILE_SIZE,
} from './constants';
import {
  PICKUP_LANES,
  WorldGenerator,
  carveSubMaskCircle,
  carveSubMaskSweep,
  castSpotlightRayY,
  createTile,
  findTopDugOpeningX,
  getSteamJetReachPx,
  getSteamPipeActiveDirections,
  getSteamPipeOpenDirections,
  isPassableOrBreakable,
  isSafeEscapeTile,
  isSubCellSolid,
  revertGoldRushBonusTiles,
} from './generator';

function createSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

describe('WorldGenerator', () => {
  it('generates 500 rows with at least two passable/breakable columns per row', () => {
    const gen = new WorldGenerator(createSeededRng(42));
    const rows = gen.generateRows(0, 500);

    expect(rows).toHaveLength(500);

    rows.forEach((row, rowIndex) => {
      expect(row).toHaveLength(GRID_COLS);
      const navigableCols = row.filter((tile) => isPassableOrBreakable(tile.type));
      expect(
        navigableCols.length,
        `Row ${rowIndex} must have at least 2 navigable columns`
      ).toBeGreaterThanOrEqual(2);
    });
  });

  it('places escape hatch checkpoints at every 200m interval', () => {
    const gen = new WorldGenerator(createSeededRng(1337));
    const rows = gen.generateRows(0, 420);

    const offset = SURFACE_GROUND_ROW - 1;
    const firstCheckpointWindow = rows.slice(
      offset + CHECKPOINT_INTERVAL_ROWS,
      offset + CHECKPOINT_INTERVAL_ROWS + 3
    );
    const hasFirstHatch = firstCheckpointWindow.some((row) =>
      row.some((tile) => tile.type === 'escape_hatch')
    );
    expect(hasFirstHatch).toBe(true);

    const secondCheckpointWindow = rows.slice(
      offset + CHECKPOINT_INTERVAL_ROWS * 2,
      offset + CHECKPOINT_INTERVAL_ROWS * 2 + 3
    );
    const hasSecondHatch = secondCheckpointWindow.some((row) =>
      row.some((tile) => tile.type === 'escape_hatch')
    );
    expect(hasSecondHatch).toBe(true);

    const midCol = Math.floor(GRID_COLS / 2);
    const farHatchCol = GRID_COLS - 3;
    expect(firstCheckpointWindow[1]?.[farHatchCol]?.type).toBe('escape_hatch');
    expect(firstCheckpointWindow[1]?.[farHatchCol]?.checkpointRoom).toBe(CHECKPOINT_INTERVAL_ROWS);

    const centerTile = firstCheckpointWindow[1]?.[midCol];
    expect(centerTile?.checkpointRoom).toBe(CHECKPOINT_INTERVAL_ROWS);
    expect(LOOT_ROOM_BUFF_TYPES).toContain(centerTile?.type);
    expect(firstCheckpointWindow[0]?.[midCol]?.type).toBe('crypt_brick');
  });

  it('carves diagonal/circular sub-cells cleanly while preserving untouched corners', () => {
    const dirt = createTile('dirt');
    expect(dirt.subMask).toBe(SUB_FULL_MASK);

    const rows = [[dirt]];
    // Carve top-left corner at (6, 6) with radius 18px
    const carved = carveSubMaskCircle(dirt, 0, 0, 6, 6, 18);
    expect(carved).toBeGreaterThan(0);
    expect(carved).toBeLessThan(16);

    // Sub-cell (0, 0) center is at (6.5, 6.5) -> carved out
    expect(isSubCellSolid(rows, 0, 0)).toBe(false);
    // Bottom-right sub-cell (3, 3) center is at (45.5, 45.5) -> still solid
    expect(isSubCellSolid(rows, 3, 3)).toBe(true);
    expect(SUB_SIZE).toBe(13);
  });

  it('auto-crumbles 1-2 leftover stray micro sub-cells when carving most of a tile', () => {
    const dirt = createTile('dirt');
    // Pre-set mask so only 3 sub-cells remain (bits 0, 1, 15)
    dirt.subMask = (1 << 0) | (1 << 1) | (1 << 15);
    // Carve bit 0 at (6, 6) with radius 10px -> leaves 2 stray bits (1 and 15) -> auto-clears to 0
    const carved = carveSubMaskCircle(dirt, 0, 0, 6, 6, 10);
    expect(carved).toBe(3);
    expect(dirt.subMask).toBe(0);
  });

  it('carves a 180-degree forward sweep ahead of Rick without carving behind', () => {
    const dirtRight = createTile('dirt');
    const dirtLeft = createTile('dirt');
    const rows = [[dirtLeft, dirtRight]];

    // Rick stands right at the seam (x = 50, y = 26) aiming straight right (angle = 0)
    const originX = 50;
    const originY = 26;
    carveSubMaskSweep(dirtRight, 0, 1, 76, 26, 24, originX, originY, 0, 38);
    carveSubMaskSweep(dirtLeft, 0, 0, 76, 26, 24, originX, originY, 0, 38);

    // Front column of right tile should be carved out for smooth clearance
    expect(isSubCellSolid(rows, 1, 4)).toBe(false);
    expect(isSubCellSolid(rows, 2, 4)).toBe(false);
    // Far left sub-cell behind Rick remains solid
    expect(isSubCellSolid(rows, 1, 0)).toBe(true);
  });

  it('tracks the top player-dug opening, ignores untouched air pockets, and stops rays on solid earth', () => {
    const gen = new WorldGenerator(createSeededRng(7));
    const rows = gen.generateRows(0, 10);

    // Untouched natural air pocket on col 7 (playerDug = false/undefined)
    rows[3][7] = createTile('empty');
    // Player-dug opening on col 2
    rows[3][2] = { ...createTile('empty'), playerDug: true };
    rows[4][2] = { ...createTile('empty'), playerDug: true };

    const startY = SURFACE_GROUND_ROW * TILE_SIZE;
    // Even if targetWorldX is near col 7, spotlight ignores the untouched air pocket
    const openingX = findTopDugOpeningX(rows, startY, 7 * TILE_SIZE + 26);
    expect(openingX).toBeGreaterThanOrEqual(2 * TILE_SIZE);
    expect(openingX).toBeLessThanOrEqual(3 * TILE_SIZE);

    // Ray down col 2 passes through rows 3..4 and stops on solid dirt at row 5
    const hitY = castSpotlightRayY(rows, 2 * TILE_SIZE + 26, 2 * TILE_SIZE + 26, startY, 340);
    expect(hitY).toBeGreaterThanOrEqual(5 * TILE_SIZE);
    expect(hitY).toBeLessThan(6 * TILE_SIZE);
  });

  it('spawns jackhammers, lantern flares, and bore charges evenly across horizontal lanes without clumping', () => {
    const gen = new WorldGenerator(createSeededRng(99));
    const rows = gen.generateRows(0, 145);

    expect(PICKUP_LANES.length).toBeGreaterThanOrEqual(3);

    for (const lane of PICKUP_LANES) {
      const sharpRows: number[] = [];
      const flareRows: number[] = [];
      const boreRows: number[] = [];

      for (let r = 10; r < rows.length; r++) {
        const laneTiles = rows[r].slice(lane.minCol, lane.maxCol + 1);
        const sharpCount = laneTiles.filter((t) => t.type === 'sharp_edge').length;
        const flareCount = laneTiles.filter((t) => t.type === 'lantern_flare').length;
        const boreCount = laneTiles.filter((t) => t.type === 'bore_bomb').length;

        // Never clump multiple power-ups in the same horizontal lane on the same row
        expect(sharpCount + flareCount + boreCount).toBeLessThanOrEqual(1);
        if (sharpCount === 1) sharpRows.push(r);
        if (flareCount === 1) flareRows.push(r);
        if (boreCount === 1) boreRows.push(r);
      }

      // Every horizontal lane receives consistent coverage of all 3 power-ups
      expect(sharpRows.length).toBeGreaterThanOrEqual(4);
      expect(flareRows.length).toBeGreaterThanOrEqual(3);
      expect(boreRows.length).toBeGreaterThanOrEqual(3);

      for (let i = 1; i < sharpRows.length; i++) {
        expect(sharpRows[i] - sharpRows[i - 1]).toBeGreaterThanOrEqual(20);
        expect(sharpRows[i] - sharpRows[i - 1]).toBeLessThanOrEqual(32);
      }
      for (let i = 1; i < flareRows.length; i++) {
        expect(flareRows[i] - flareRows[i - 1]).toBeGreaterThanOrEqual(22);
        expect(flareRows[i] - flareRows[i - 1]).toBeLessThanOrEqual(34);
      }
      for (let i = 1; i < boreRows.length; i++) {
        expect(boreRows[i] - boreRows[i - 1]).toBeGreaterThanOrEqual(23);
        expect(boreRows[i] - boreRows[i - 1]).toBeLessThanOrEqual(36);
      }
    }
  });

  it('dramatically increases flare, jackhammer, and bore charge spawns during Gold Rush', () => {
    const normalGen = new WorldGenerator(createSeededRng(77));
    const rushGen = new WorldGenerator(createSeededRng(77));

    const normalRows = normalGen.generateRows(0, 120, false);
    const rushRows = rushGen.generateRows(0, 120, true);

    const countType = (rows: ReturnType<WorldGenerator['generateRows']>, type: string) =>
      rows.slice(12).reduce((sum, row) => sum + row.filter((t) => t.type === type).length, 0);

    const normalFlares = countType(normalRows, 'lantern_flare');
    const rushFlares = countType(rushRows, 'lantern_flare');
    const normalSharps = countType(normalRows, 'sharp_edge');
    const rushSharps = countType(rushRows, 'sharp_edge');
    const normalBores = countType(normalRows, 'bore_bomb');
    const rushBores = countType(rushRows, 'bore_bomb');

    expect(normalBores).toBeGreaterThanOrEqual(9);
    expect(rushBores).toBeGreaterThanOrEqual(normalBores * 8);
    expect(rushFlares).toBeGreaterThanOrEqual(normalFlares * 2);
    expect(rushSharps).toBeGreaterThanOrEqual(normalSharps * 2);

    // Bore Charges should make up ~50-75% of Gold Rush utility pickups
    const totalRushPickups = rushBores + rushFlares + rushSharps;
    expect(totalRushPickups).toBeGreaterThanOrEqual(120);
    expect(rushBores / totalRushPickups).toBeGreaterThanOrEqual(0.5);
    expect(rushBores / totalRushPickups).toBeLessThanOrEqual(0.75);

    // Reverting Gold Rush bonus tiles immediately restores normal pickup density
    const reverted = revertGoldRushBonusTiles(rushRows, createSeededRng(77));
    expect(reverted).toBeGreaterThanOrEqual(100);

    const remainingFlares = countType(rushRows, 'lantern_flare');
    const remainingSharps = countType(rushRows, 'sharp_edge');
    const remainingBores = countType(rushRows, 'bore_bomb');
    const remainingBonusTags = rushRows.reduce(
      (sum, row) => sum + row.filter((t) => t.goldRushBonus).length,
      0
    );

    expect(remainingBonusTags).toBe(0);
    expect(remainingFlares).toBeLessThanOrEqual(normalFlares + 4);
    expect(remainingSharps).toBeLessThanOrEqual(normalSharps + 4);
    expect(remainingBores).toBeLessThanOrEqual(normalBores + 4);
  });

  it('never generates unjumpable boulder stacks or sealed dead-end pockets across chunks', () => {
    const seeds = [1, 42, 1337, 9001, 20261201];

    for (const seed of seeds) {
      const gen = new WorldGenerator(createSeededRng(seed));
      const rows = [];
      // Generate 600 rows in realistic 24-row chunks to cover chunk boundaries & all strata
      for (let start = 0; start < 600; start += 24) {
        rows.push(...gen.generateRows(start, start + 24));
      }

      for (let r = SURFACE_GROUND_ROW; r < rows.length - 1; r++) {
        const curr = rows[r];
        const next = rows[r + 1];

        // 1. No boulder ever sits directly beneath an indestructible tile
        for (let c = 0; c < GRID_COLS; c++) {
          if (next[c].type === 'boulder') {
            expect(
              isPassableOrBreakable(curr[c].type),
              `Seed ${seed} row ${r + 1} col ${c}: boulder stacked under ${curr[c].type}`
            ).toBe(true);
          }
        }

        // 2. Every contiguous passable/breakable horizontal run on row r has a safe downward exit on row r+1
        let c = 0;
        while (c < GRID_COLS) {
          if (!isPassableOrBreakable(curr[c].type)) {
            c++;
            continue;
          }
          const startCol = c;
          while (c < GRID_COLS && isPassableOrBreakable(curr[c].type)) {
            c++;
          }
          const endCol = c - 1;

          let hasSafeDownExit = false;
          for (let col = startCol; col <= endCol; col++) {
            if (isSafeEscapeTile(next[col].type)) {
              hasSafeDownExit = true;
              break;
            }
          }

          expect(
            hasSafeDownExit,
            `Seed ${seed} row ${r} cols [${startCol}..${endCol}] is a sealed dead-end pocket`
          ).toBe(true);
        }
      }
    }
  });

  it('detects open cardinal steam pipe vent directions and vents only in its assigned direction', () => {
    const makeRow = () => Array.from({ length: GRID_COLS }, () => createTile('clay'));
    const rows = [makeRow(), makeRow(), makeRow(), makeRow(), makeRow()];
    // Place steam pipe at (2, 5), fully buried initially, pointed downward
    const pipe = createTile('steam_pipe');
    pipe.steamDir = 'down';
    rows[2][5] = pipe;
    expect(getSteamPipeOpenDirections(rows, 2, 5)).toEqual([]);
    expect(getSteamPipeActiveDirections(rows, 2, 5)).toEqual([]);

    // Open space below and to the right: active vent only shoots down (its randomized direction)
    rows[3][5] = createTile('empty');
    rows[2][6] = createTile('empty');
    expect(getSteamPipeOpenDirections(rows, 2, 5)).toEqual(['down', 'right']);
    expect(getSteamPipeActiveDirections(rows, 2, 5)).toEqual(['down']);
    expect(getSteamJetReachPx(rows, 2, 5, 'down')).toBe(TILE_SIZE);
    expect(getSteamJetReachPx(rows, 2, 5, 'up')).toBe(0);
  });

  it('never traps the player with wall or mid-cavern pipes across 10 seeds x 600 rows', () => {
    const seeds = [1, 7, 42, 99, 256, 777, 1337, 4096, 9001, 20261201];
    const isPipeTile = (t: string) => t === 'pipe' || t === 'steam_pipe';

    for (const seed of seeds) {
      const gen = new WorldGenerator(createSeededRng(seed));
      const rows = [];
      for (let start = 0; start < 600; start += 24) {
        rows.push(...gen.generateRows(start, start + 24));
      }

      // 1. No pipe stacks directly beneath an indestructible tile (prevents unjumpable 2-high barriers)
      //    and every pipe run has safe diggable clearance at its free end(s)
      for (let r = SURFACE_GROUND_ROW + 1; r < rows.length; r++) {
        const prev = rows[r - 1];
        const curr = rows[r];

        let c = 0;
        while (c < GRID_COLS) {
          if (!isPipeTile(curr[c].type)) {
            c++;
            continue;
          }
          const runStart = c;
          while (c < GRID_COLS && isPipeTile(curr[c].type)) {
            expect(
              isPassableOrBreakable(prev[c].type),
              `Seed ${seed} row ${r} col ${c}: pipe stacked under ${prev[c].type}`
            ).toBe(true);
            c++;
          }
          const runEnd = c - 1;

          const anchoredLeft = runStart === 0 || curr[runStart - 1].type === 'crypt_brick';
          const anchoredRight =
            runEnd === GRID_COLS - 1 || curr[runEnd + 1].type === 'crypt_brick';

          // Non-border end(s) must have safe diggable clearance so players can always route around
          if (!anchoredLeft) {
            expect(
              isSafeEscapeTile(curr[runStart - 1].type),
              `Seed ${seed} row ${r} pipe [${runStart}..${runEnd}] blocked on left by ${curr[runStart - 1].type}`
            ).toBe(true);
          }
          if (!anchoredRight) {
            expect(
              isSafeEscapeTile(curr[runEnd + 1].type),
              `Seed ${seed} row ${r} pipe [${runStart}..${runEnd}] blocked on right by ${curr[runEnd + 1].type}`
            ).toBe(true);
          }
        }
      }

      // 2. Bottom-up reachability: EVERY safe/passable tile anywhere in the 600-row cavern
      //    must have a TNT-free downward path all the way to the bottom row (no multi-row traps)
      let canReachBottom = rows[rows.length - 1].map((t) => isSafeEscapeTile(t.type));
      for (let r = rows.length - 2; r >= SURFACE_GROUND_ROW; r--) {
        const curr = rows[r];
        const nextReachable = new Array<boolean>(GRID_COLS).fill(false);

        let c = 0;
        while (c < GRID_COLS) {
          if (!isSafeEscapeTile(curr[c].type)) {
            c++;
            continue;
          }
          const start = c;
          while (c < GRID_COLS && isSafeEscapeTile(curr[c].type)) {
            c++;
          }
          const end = c - 1;

          let segmentEscapes = false;
          for (let col = start; col <= end; col++) {
            if (canReachBottom[col]) {
              segmentEscapes = true;
              break;
            }
          }
          expect(
            segmentEscapes,
            `Seed ${seed} row ${r} cols [${start}..${end}] cannot reach bottom without hitting TNT/traps`
          ).toBe(true);

          for (let col = start; col <= end; col++) {
            nextReachable[col] = segmentEscapes;
          }
        }

        canReachBottom = nextReachable;
      }
    }
  });

  it('preserves full checkpoint chambers and crypt rooms across mid-chamber chunk boundaries', () => {
    const gen = new WorldGenerator(createSeededRng(42));
    // First chunk ends right after row 202 (the ceiling row r0 of the 200m checkpoint chamber)
    const rows = [
      ...gen.generateRows(0, 203),
      ...gen.generateRows(203, 206), // ends right after row 205 (r0 of depthRow=203 crypt room)
      ...gen.generateRows(206, 220),
    ];

    expect(rows).toHaveLength(220);
    // Row 203 (r1 of checkpoint chamber) must still contain escape hatch and buff pedestal
    expect(rows[203].some((t) => t.type === 'escape_hatch')).toBe(true);
    expect(
      rows[203].some((t) =>
        LOOT_ROOM_BUFF_TYPES.includes(t.type as (typeof LOOT_ROOM_BUFF_TYPES)[number])
      )
    ).toBe(true);
    // Row 204 (r2 floor) must still contain crypt_brick anchors
    expect(rows[204].some((t) => t.type === 'crypt_brick')).toBe(true);

    // Row 206 (r1 of depthRow=203 crypt room) must still contain coffins & loot
    expect(rows[206].some((t) => t.type === 'coffin')).toBe(true);
    expect(rows[206].some((t) => t.type === 'loot')).toBe(true);
    // Row 207 (r2 floor) must still contain steam pipes
    expect(rows[207].some((t) => t.type === 'steam_pipe')).toBe(true);
  });

  it('cycles Buried Civilization, Hollow Earth, Infernal Core, Flesh Abyss, and Alien Station periodically past 2800m', () => {
    const gen = new WorldGenerator(createSeededRng(99));
    const rows = gen.generateRows(0, 2800);
    const segments = gen.getZoneSegments();
    const deepSegs = segments.filter((s) => s.minDepth >= 460);

    expect(deepSegs.length).toBeGreaterThanOrEqual(10);
    expect(deepSegs.some((s) => s.id === 'ancient_ruins')).toBe(true);
    expect(deepSegs.some((s) => s.id === 'hollow_earth')).toBe(true);
    expect(deepSegs.some((s) => s.id === 'infernal_core')).toBe(true);
    expect(deepSegs.some((s) => s.id === 'flesh_abyss')).toBe(true);
    expect(deepSegs.some((s) => s.id === 'alien_station')).toBe(true);
    for (let i = 1; i < deepSegs.length; i++) {
      expect(deepSegs[i].id).not.toBe(deepSegs[i - 1].id);
    }

    let ruinCount = 0;
    let mossCount = 0;
    let hellCount = 0;
    let fleshCount = 0;
    let alloyCount = 0;
    let lizardStationCount = 0;
    for (let r = 460; r < rows.length; r++) {
      for (const tile of rows[r]) {
        if (tile.type === 'ruin_stone') ruinCount++;
        if (tile.type === 'moss_earth') mossCount++;
        if (tile.type === 'hellstone') hellCount++;
        if (tile.type === 'flesh_mass') fleshCount++;
        if (tile.type === 'station_alloy') alloyCount++;
        if (
          tile.decor === 'lizard_scientist' ||
          tile.decor === 'lizard_security' ||
          tile.decor === 'station_pod_bot'
        ) {
          lizardStationCount++;
        }
      }
    }
    expect(ruinCount).toBeGreaterThan(0);
    expect(mossCount).toBeGreaterThan(0);
    expect(hellCount).toBeGreaterThan(0);
    expect(fleshCount).toBeGreaterThan(0);
    expect(alloyCount).toBeGreaterThan(0);
    expect(lizardStationCount).toBeGreaterThan(0);
  });

  it('spawns rare moonshine pickups and toxic cave mushrooms in deeper strata', () => {
    const gen = new WorldGenerator(createSeededRng(42));
    const rows = gen.generateRows(0, 260);

    let moonshineCount = 0;
    let mushroomCount = 0;
    for (let r = SURFACE_GROUND_ROW; r < rows.length; r++) {
      for (const tile of rows[r]) {
        if (tile.type === 'moonshine') moonshineCount++;
        if (tile.type === 'mushroom') mushroomCount++;
      }
    }

    expect(moonshineCount).toBeGreaterThan(0);
    expect(mushroomCount).toBeGreaterThan(0);
    expect(moonshineCount).toBeLessThan(mushroomCount + 12);
  });

  it('spawns sealed treasure vault chambers in crypts/ancient_ruins and bouncy mushrooms in hollow_earth', () => {
    const gen = new WorldGenerator(createSeededRng(77));
    const rows = gen.generateRows(0, 1400);

    // Every generated row including vaults & bounce_caps remains navigable
    for (let r = SURFACE_GROUND_ROW; r < rows.length; r++) {
      const navCols = rows[r].filter((t) => isPassableOrBreakable(t.type)).length;
      expect(navCols).toBeGreaterThanOrEqual(2);
    }

    // Rare breakable brick vault (e.g. depthRow 190 -> 190 % 113 === 77) seals Moonshine + Vault Chest + Mushroom inside vault_brick walls
    let foundVaultInterior = false;
    for (let r = SURFACE_GROUND_ROW + 185; r < SURFACE_GROUND_ROW + 350; r++) {
      const row = rows[r];
      for (let c = 2; c < GRID_COLS - 4; c++) {
        const hasComboLeft =
          row[c].type === 'moonshine' && row[c + 2].type === 'mushroom';
        const hasComboRight =
          row[c].type === 'mushroom' && row[c + 2].type === 'moonshine';
        if (
          row[c - 1].type === 'vault_brick' &&
          (hasComboLeft || hasComboRight) &&
          row[c + 1].type === 'vault_chest' &&
          row[c + 3].type === 'vault_brick'
        ) {
          foundVaultInterior = true;
        }
      }
    }
    expect(foundVaultInterior).toBe(true);
    expect(isPassableOrBreakable('vault_brick')).toBe(true);
    expect(isPassableOrBreakable('vault_chest')).toBe(true);

    // Hollow Earth bounce caps, Ancient Ruins geared shock relics, Infernal Core tar blocks, and Flesh Abyss bile acid / organs / eyes spawn cleanly
    let bounceCapCount = 0;
    let shockRelicCount = 0;
    let tarOilCount = 0;
    let bileAcidCount = 0;
    let fleshEyeCount = 0;
    let organDecorCount = 0;
    for (let r = 460; r < rows.length; r++) {
      for (const tile of rows[r]) {
        if (tile.type === 'bounce_cap') bounceCapCount++;
        if (tile.type === 'shock_relic') shockRelicCount++;
        if (tile.type === 'tar_oil') tarOilCount++;
        if (tile.type === 'bile_acid') bileAcidCount++;
        if (tile.decor === 'flesh_eye') fleshEyeCount++;
        if (
          tile.decor === 'organ_heart_tl' ||
          tile.decor === 'organ_stomach_wall' ||
          tile.decor === 'organ_gut' ||
          tile.decor === 'organ_lung'
        ) {
          organDecorCount++;
        }
      }
    }
    expect(isPassableOrBreakable('bounce_cap')).toBe(true);
    expect(isPassableOrBreakable('tar_oil')).toBe(true);
    expect(isPassableOrBreakable('bile_acid')).toBe(true);
    expect(bounceCapCount).toBeGreaterThan(0);
    expect(shockRelicCount).toBeGreaterThan(0);
    expect(tarOilCount).toBeGreaterThan(0);
    expect(bileAcidCount).toBeGreaterThan(0);
    expect(fleshEyeCount).toBeGreaterThan(0);
    expect(organDecorCount).toBeGreaterThan(0);
  });

  it('uses active deep zoneSegments as fallback when reverting Gold Rush bonus tiles', () => {
    const gen = new WorldGenerator(createSeededRng(123));
    const rows = gen.generateRows(0, 700);
    const segments = gen.getZoneSegments();
    const targetRow = SURFACE_GROUND_ROW - 1 + 480;
    const expectedStratum = gen.getStratumForDepth(480);
    const expectedTile =
      expectedStratum === 'hollow_earth'
        ? 'moss_earth'
        : expectedStratum === 'infernal_core'
        ? 'hellstone'
        : expectedStratum === 'flesh_abyss'
        ? 'flesh_mass'
        : expectedStratum === 'alien_station'
        ? 'station_alloy'
        : 'ruin_stone';

    rows[targetRow][5] = {
      ...createTile('bore_bomb'),
      goldRushBonus: true,
    };
    rows[targetRow - 1][5] = createTile('rock');
    rows[targetRow + 1][5] = createTile('rock');
    rows[targetRow][4] = createTile('rock');
    rows[targetRow][6] = createTile('rock');

    const reverted = revertGoldRushBonusTiles(rows, createSeededRng(1), {
      zoneSegments: segments,
    });
    expect(reverted).toBe(1);
    expect(rows[targetRow][5].type).toBe(expectedTile);
  });

  it('generates embedded ruins temples, giant fossils, and open Hollow Earth caverns with trees & giant mushrooms', () => {
    const gen = new WorldGenerator(createSeededRng(2026));
    const rows = gen.generateRows(0, 1800);

    let ruinsColumns = 0;
    let ruinsLintels = 0;
    let fossilSkulls = 0;
    let fossilRibs = 0;
    let treeTrunks = 0;
    let treeCanopies = 0;
    let giantStems = 0;
    let giantCaps = 0;
    let hollowCavernShrooms = 0;

    for (let r = SURFACE_GROUND_ROW; r < rows.length; r++) {
      const row = rows[r];
      for (let c = 0; c < GRID_COLS; c++) {
        const d = row[c].decor;
        if (d === 'ruins_column') ruinsColumns++;
        if (d === 'ruins_lintel') ruinsLintels++;
        if (d === 'fossil_skull') fossilSkulls++;
        if (d === 'fossil_rib_top' || d === 'fossil_rib_bot') fossilRibs++;
        if (d === 'cavern_tree_trunk') {
          treeTrunks++;
          if (row[Math.max(0, c - 1)]?.type === 'mushroom') hollowCavernShrooms++;
          if (row[Math.min(GRID_COLS - 1, c + 1)]?.type === 'mushroom') hollowCavernShrooms++;
        }
        if (d === 'cavern_tree_canopy') treeCanopies++;
        if (d === 'giant_shroom_stem') {
          giantStems++;
          if (row[Math.max(0, c - 1)]?.type === 'mushroom') hollowCavernShrooms++;
          if (row[Math.min(GRID_COLS - 1, c + 1)]?.type === 'mushroom') hollowCavernShrooms++;
        }
        if (d === 'giant_shroom_cap') giantCaps++;
      }
    }

    expect(ruinsColumns).toBeGreaterThan(0);
    expect(ruinsLintels).toBeGreaterThan(0);
    expect(fossilSkulls).toBeGreaterThan(0);
    expect(fossilRibs).toBeGreaterThan(0);
    expect(treeTrunks).toBeGreaterThan(0);
    expect(treeCanopies).toBe(treeTrunks);
    expect(giantStems).toBeGreaterThan(0);
    expect(giantCaps).toBe(giantStems);
    expect(hollowCavernShrooms).toBeGreaterThanOrEqual(4);
  });

  it('spawns hollow ribcage caverns and giant fossil skeletons facing left and right', () => {
    const gen = new WorldGenerator(createSeededRng(2026));
    const rows = gen.generateRows(0, 4200);

    let ribSkullLeft = 0;
    let ribSkullRight = 0;
    let kaijuDorsals = 0;
    let kaijuFeet = 0;
    let fossilLeft = 0;
    let fossilRight = 0;
    let ribVaultTops = 0;
    let ribVaultMids = 0;
    let ribVaultBases = 0;

    for (let r = SURFACE_GROUND_ROW; r < rows.length; r++) {
      for (let c = 0; c < GRID_COLS; c++) {
        const t = rows[r][c];
        const d = t.decor;
        if (d === 'kaiju_skull_back') {
          if (t.decorFlip) ribSkullLeft++;
          else ribSkullRight++;
        }
        if (d === 'kaiju_dorsal') kaijuDorsals++;
        if (d === 'kaiju_foot') kaijuFeet++;
        if (d === 'fossil_skull') {
          if (t.decorFlip) fossilLeft++;
          else fossilRight++;
        }
        if (d === 'ribcage_vault_top') {
          ribVaultTops++;
          expect(t.type).toBe('empty');
        }
        if (d === 'ribcage_vault_mid') {
          ribVaultMids++;
          expect(t.type).toBe('empty');
        }
        if (d === 'ribcage_vault_base') {
          ribVaultBases++;
          expect(t.type).toBe('empty');
        }
      }
    }

    expect(kaijuFeet).toBe(0);
    expect(ribSkullLeft).toBeGreaterThan(0);
    expect(ribSkullRight).toBeGreaterThan(0);
    expect(fossilLeft).toBeGreaterThan(0);
    expect(fossilRight).toBeGreaterThan(0);
    expect(kaijuDorsals).toBeGreaterThan(0);
    expect(ribVaultTops).toBeGreaterThan(0);
    expect(ribVaultMids).toBe(ribVaultTops * 2);
    expect(ribVaultBases).toBe(ribVaultTops);
  });

  it('generates buried temple libraries and man-made caverns in ancient_ruins', () => {
    const gen = new WorldGenerator(createSeededRng(2026));
    const rows = gen.generateRows(0, 2400);

    let ruinsBookshelves = 0;
    let ruinsLecterns = 0;
    let ruinsBraziers = 0;
    let cavernDecor = 0;

    for (let r = SURFACE_GROUND_ROW; r < rows.length; r++) {
      const depth = r - SURFACE_GROUND_ROW + 1;
      if (gen.getStratumForDepth(depth) !== 'ancient_ruins') continue;
      for (let c = 0; c < GRID_COLS; c++) {
        const t = rows[r][c];
        if (t.decor === 'ruins_bookshelf') ruinsBookshelves++;
        if (t.decor === 'ruins_lectern') ruinsLecterns++;
        if (t.decor === 'ruins_brazier') {
          ruinsBraziers++;
          expect(t.type).toBe('empty');
        }
        if (
          t.type === 'empty' &&
          (t.decor === 'ruins_column' ||
            t.decor === 'ruins_lintel' ||
            t.decor === 'ruins_bookshelf' ||
            t.decor === 'ruins_lectern')
        ) {
          cavernDecor++;
        }
      }
    }

    expect(ruinsBookshelves).toBeGreaterThan(0);
    expect(ruinsLecterns).toBeGreaterThan(0);
    expect(ruinsBraziers).toBeGreaterThan(0);
    expect(cavernDecor).toBeGreaterThan(0);
  });
});
