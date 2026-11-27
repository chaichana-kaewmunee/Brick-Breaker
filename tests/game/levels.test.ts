import { describe, expect, it } from 'bun:test';
import {
  getLevelClearResult,
  getLevelDefinition,
  LEVELS,
} from '../../src/game/levels';

function countBricks(level: number) {
  return getLevelDefinition(level).layout.reduce(
    (total, row) => total + [...row].filter((cell) => cell === '1').length,
    0,
  );
}

describe('level progression', () => {
  it('uses distinct layouts with valid columns and different brick counts', () => {
    const layouts = LEVELS.map((level) => level.layout.join(''));
    const brickCounts = LEVELS.map((_, index) => countBricks(index + 1));

    expect(new Set(layouts).size).toBe(LEVELS.length);
    expect(brickCounts[0]).not.toBe(brickCounts[1]);
    expect(brickCounts[1]).not.toBe(brickCounts[2]);
    expect(LEVELS.every((level) => level.layout.every((row) => row.length === 10))).toBe(true);
  });

  it('increases ball speed on each level', () => {
    expect(LEVELS[0].ballSpeed).toBeLessThan(LEVELS[1].ballSpeed);
    expect(LEVELS[1].ballSpeed).toBeLessThan(LEVELS[2].ballSpeed);
  });

  it('moves to the next level and wins only when the final level is cleared', () => {
    expect(getLevelClearResult(1)).toEqual({ status: 'level-complete', nextLevel: 2 });
    expect(getLevelClearResult(2)).toEqual({ status: 'level-complete', nextLevel: 3 });
    expect(getLevelClearResult(3)).toEqual({ status: 'level-complete', nextLevel: 4 });
    expect(getLevelClearResult(4)).toEqual({ status: 'level-complete', nextLevel: 5 });
    expect(getLevelClearResult(5)).toEqual({ status: 'won', nextLevel: null });
  });

  it('rejects invalid level numbers', () => {
    expect(() => getLevelClearResult(0)).toThrow(RangeError);
    expect(() => getLevelDefinition(LEVELS.length + 1)).toThrow(RangeError);
  });
});
