export type PowerUpType = 'wide' | 'slow' | 'life' | 'double';
export type TimedPowerUpType = Exclude<PowerUpType, 'life'>;

export const POWER_UP_DROP_CHANCE = 0.18;
export const POWER_UP_DURATION_MS = 8_000;
export const MAX_LIVES = 5;

export const POWER_UP_PRESENTATION: Record<PowerUpType, { icon: string; label: string }> = {
  wide: { icon: '↔', label: 'แท่นกว้าง' },
  slow: { icon: '◷', label: 'ลูกบอลช้า' },
  life: { icon: '♥', label: 'เพิ่มชีวิต' },
  double: { icon: '★', label: 'คะแนน x2' },
};

const DROP_TYPES: readonly PowerUpType[] = ['wide', 'slow', 'life', 'double'];

export function rollPowerUp(random: () => number = Math.random): PowerUpType | null {
  const roll = random();
  if (roll < 0 || roll >= POWER_UP_DROP_CHANCE) return null;
  const index = Math.floor((roll / POWER_UP_DROP_CHANCE) * DROP_TYPES.length);
  return DROP_TYPES[index];
}

export function addLife(lives: number): number {
  return Math.min(lives + 1, MAX_LIVES);
}
