import { describe, expect, it } from 'bun:test';
import { addLife, MAX_LIVES, rollPowerUp } from '../../src/game/powerUps';

describe('power-up rules', () => {
  it('rolls each power-up in its drop interval and no drop outside it', () => {
    expect(rollPowerUp(() => 0)).toBe('wide');
    expect(rollPowerUp(() => 0.045)).toBe('slow');
    expect(rollPowerUp(() => 0.09)).toBe('life');
    expect(rollPowerUp(() => 0.135)).toBe('double');
    expect(rollPowerUp(() => 0.18)).toBeNull();
  });

  it('grants an extra life without exceeding the cap', () => {
    expect(addLife(2)).toBe(3);
    expect(addLife(MAX_LIVES)).toBe(MAX_LIVES);
  });
});
