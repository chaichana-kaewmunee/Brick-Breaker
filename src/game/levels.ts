export interface LevelDefinition {
  name: string;
  ballSpeed: number;
  layout: readonly string[];
}

export type LevelClearResult =
  | { status: 'level-complete'; nextLevel: number }
  | { status: 'won'; nextLevel: null };

export const LEVELS: readonly LevelDefinition[] = [
  {
    name: 'Warm-up',
    ballSpeed: 360,
    layout: ['1111111111', '1111111111', '1111111111', '1111111111', '1111111111'],
  },
  {
    name: 'Diamond',
    ballSpeed: 405,
    layout: [
      '0011111100',
      '0111111110',
      '1111111111',
      '1111111111',
      '0111111110',
      '0011111100',
    ],
  },
  {
    name: 'Pyramid',
    ballSpeed: 450,
    layout: [
      '0000110000',
      '0001111000',
      '0011111100',
      '0111111110',
      '1111111111',
      '0011111100',
      '0011111100',
    ],
  },
  {
    name: 'Fortress',
    ballSpeed: 495,
    layout: [
      '1101111011',
      '1111111111',
      '1011001101',
      '1111111111',
      '1011111101',
      '1100110011',
    ],
  },
  {
    name: 'Crown',
    ballSpeed: 540,
    layout: [
      '1000110001',
      '1101111011',
      '1111111111',
      '1111111111',
      '0111111110',
      '0011111100',
    ],
  },
];

export function getLevelDefinition(level: number): LevelDefinition {
  if (!Number.isInteger(level) || level < 1 || level > LEVELS.length) {
    throw new RangeError(`Unknown level: ${level}`);
  }
  return LEVELS[level - 1];
}

export function getLevelClearResult(level: number): LevelClearResult {
  getLevelDefinition(level);
  return level === LEVELS.length
    ? { status: 'won', nextLevel: null }
    : { status: 'level-complete', nextLevel: level + 1 };
}
