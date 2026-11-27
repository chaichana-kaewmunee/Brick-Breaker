import type { PowerUpType } from '../game/powerUps';
import type { GameDebugState } from '../game/BrickBreakerScene';

declare global {
  interface Window {
    __BRICK_BREAKER_E2E__?: {
      spawnPowerUp: (type: PowerUpType) => void;
      clearLevel: () => void;
      loseLife: () => void;
    };
    __BRICK_BREAKER_E2E_OBSERVER__?: {
      getState: () => GameDebugState;
    };
  }
}

export {};
