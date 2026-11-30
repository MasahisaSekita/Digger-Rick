import { describe, expect, it } from 'vitest';
import { CHECKPOINT_INTERVAL_ROWS, GRID_COLS } from './constants';
import { WorldGenerator, isPassableOrBreakable } from './generator';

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

  it('places escape hatch checkpoints at every 150m interval', () => {
    const gen = new WorldGenerator(createSeededRng(1337));
    const rows = gen.generateRows(0, 320);

    const firstCheckpointWindow = rows.slice(CHECKPOINT_INTERVAL_ROWS, CHECKPOINT_INTERVAL_ROWS + 3);
    const hasFirstHatch = firstCheckpointWindow.some((row) =>
      row.some((tile) => tile.type === 'escape_hatch')
    );
    expect(hasFirstHatch).toBe(true);

    const secondCheckpointWindow = rows.slice(
      CHECKPOINT_INTERVAL_ROWS * 2,
      CHECKPOINT_INTERVAL_ROWS * 2 + 3
    );
    const hasSecondHatch = secondCheckpointWindow.some((row) =>
      row.some((tile) => tile.type === 'escape_hatch')
    );
    expect(hasSecondHatch).toBe(true);
  });
});
