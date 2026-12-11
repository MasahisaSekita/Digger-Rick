import { describe, expect, it } from 'vitest';
import { GRID_COLS, SUB_RES, TILE_SIZE } from '../constants';
import { createTile } from '../generator';
import type { Tile } from '../types';
import { getNeighborMask, isSolidEarthCell, isVisualSubSolid } from './earthTerrain';
import { drawCavernBackdrop } from './sprites';

function makeGrid(rowCount: number): Tile[][] {
  return Array.from({ length: rowCount }, () =>
    Array.from({ length: GRID_COLS }, () => createTile('empty'))
  );
}

describe('earthTerrain unburied vs buried conditional earth tiles', () => {
  it('does not merge unburied coffins or pipes with adjacent earth or corner fillets', () => {
    const rows = makeGrid(4);
    for (let c = 0; c < GRID_COLS; c++) {
      rows[2][c] = createTile('rock');
    }
    rows[1][4] = createTile('coffin');
    rows[1][7] = createTile('pipe');

    // Exposed coffin resting on rock floor
    expect(isSolidEarthCell(rows, 1, 4)).toBe(false);
    expect(isVisualSubSolid(rows, 1 * SUB_RES, 4 * SUB_RES)).toBe(false);
    expect(getNeighborMask(rows, 2, 4).top).toBe(false);
    expect(getNeighborMask(rows, 1, 3).right).toBe(false);
    expect(getNeighborMask(rows, 1, 5).left).toBe(false);

    // Exposed pipe in open cavern
    expect(isSolidEarthCell(rows, 1, 7)).toBe(false);
    expect(isVisualSubSolid(rows, 1 * SUB_RES, 7 * SUB_RES)).toBe(false);
    expect(getNeighborMask(rows, 2, 7).top).toBe(false);
    expect(getNeighborMask(rows, 1, 6).right).toBe(false);
    expect(getNeighborMask(rows, 1, 8).left).toBe(false);
  });

  it('merges buried coffins and pipes with surrounding earth', () => {
    const rows = makeGrid(4);
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < GRID_COLS; c++) {
        rows[r][c] = createTile('rock');
      }
    }
    rows[1][4] = createTile('coffin');
    rows[1][7] = createTile('pipe');

    expect(isSolidEarthCell(rows, 1, 4)).toBe(true);
    expect(isVisualSubSolid(rows, 1 * SUB_RES, 4 * SUB_RES)).toBe(true);
    expect(getNeighborMask(rows, 2, 4).top).toBe(true);

    expect(isSolidEarthCell(rows, 1, 7)).toBe(true);
    expect(isVisualSubSolid(rows, 1 * SUB_RES, 7 * SUB_RES)).toBe(true);
    expect(getNeighborMask(rows, 2, 7).top).toBe(true);
  });

  it('draws cavern backdrop with the same alpha as empty tunnel tiles', () => {
    const calls: Array<{ fillStyle: string; rect: [number, number, number, number] }> = [];
    const ctxState = {
      fillStyle: '',
      fillRect(x: number, y: number, w: number, h: number) {
        calls.push({ fillStyle: ctxState.fillStyle, rect: [x, y, w, h] });
      },
    };

    drawCavernBackdrop(ctxState as unknown as CanvasRenderingContext2D, 10, 20, TILE_SIZE);

    expect(calls).toEqual([
      { fillStyle: 'rgba(0, 0, 0, 0.24)', rect: [10, 20, TILE_SIZE, TILE_SIZE] },
    ]);
  });
});
