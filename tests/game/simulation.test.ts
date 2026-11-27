import { describe, expect, it } from 'bun:test';
import {
  createGameState,
  getActivePowerUps,
  GAME_WIDTH,
  MAX_REPLAY_TICKS,
  replayGame,
  SIMULATION_STEP_MS,
  stepGame,
  type ReplayInput,
  type ReplaySegment,
} from '../../src/game/simulation';
import { POWER_UP_DURATION_MS } from '../../src/game/powerUps';

function createLosingReplay(seed: number): ReplaySegment[] {
  const gameState = createGameState(seed);
  const segments: ReplaySegment[] = [];

  for (let tick = 0; tick < MAX_REPLAY_TICKS; tick += 1) {
    const input: ReplayInput = {
      pointerX: 0,
      left: false,
      right: false,
      launch: gameState.status === 'ready',
      advanceLevel: gameState.status === 'level-complete',
    };
    stepGame(gameState, input);
    const previous = segments[segments.length - 1];
    if (previous && sameInput(previous, input)) previous.ticks += 1;
    else segments.push({ ...input, ticks: 1 });
    if (gameState.status === 'lost' || gameState.status === 'won') return segments;
  }
  throw new Error(`Seed ${seed} did not finish within the replay limit`);
}

function sameInput(segment: ReplaySegment, input: ReplayInput) {
  return (
    segment.pointerX === input.pointerX &&
    segment.left === input.left &&
    segment.right === input.right &&
    segment.launch === input.launch &&
    segment.advanceLevel === input.advanceLevel
  );
}

function createDoubleScoringReplay(seed: number) {
  const state = createGameState(seed);
  const segments: ReplaySegment[] = [];
  let doubleCollected = false;
  let scoreBeforeDoubledHit: number | null = null;
  let scoreAfterDoubledHit: number | null = null;

  for (let tick = 0; tick < MAX_REPLAY_TICKS; tick += 1) {
    let pointerX: number | null = null;
    if (scoreAfterDoubledHit !== null) {
      pointerX = 0;
    } else if (state.status === 'playing') {
      const fallingPowerUp = state.powerUps.find((powerUp) => powerUp.y > 475);
      if (fallingPowerUp) {
        pointerX = fallingPowerUp.x;
      } else if (state.ballVelocityY > 0) {
        pointerX = predictLandingX(state);
      }
    }

    const input: ReplayInput = {
      pointerX,
      left: false,
      right: false,
      launch: state.status === 'ready',
      advanceLevel: state.status === 'level-complete',
    };
    const previous = segments[segments.length - 1];
    if (previous && sameInput(previous, input)) previous.ticks += 1;
    else segments.push({ ...input, ticks: 1 });

    const events = stepGame(state, input);
    if (events.some((event) => event.type === 'power-up-collected' && event.powerUp === 'double')) {
      doubleCollected = true;
      scoreBeforeDoubledHit = state.score;
    } else if (
      doubleCollected &&
      scoreAfterDoubledHit === null &&
      events.some((event) => event.type === 'brick-hit')
    ) {
      scoreAfterDoubledHit = state.score;
    }

    if (state.status === 'lost' || state.status === 'won') {
      return { segments, scoreBeforeDoubledHit, scoreAfterDoubledHit };
    }
  }
  throw new Error(`Seed ${seed} did not finish within the replay limit`);
}

function predictLandingX(state: ReturnType<typeof createGameState>) {
  const ballRadius = 9;
  const targetY = 548 - 8 - ballRadius;
  const frames = Math.max(0, (targetY - state.ballY) / state.ballVelocityY);
  const wallSpan = GAME_WIDTH - ballRadius * 2;
  const period = wallSpan * 2;
  const wrapped =
    (((state.ballX + state.ballVelocityX * frames - ballRadius) % period) + period) % period;
  return wrapped <= wallSpan ? ballRadius + wrapped : ballRadius + period - wrapped;
}

describe('deterministic game simulation', () => {
  it('replays a completed game deterministically and derives its score', () => {
    const seed = 12_345;
    const input = createLosingReplay(seed);
    const first = replayGame(seed, input);
    const second = replayGame(seed, input);

    expect(first.valid).toBe(true);
    expect(second.valid).toBe(true);
    if (!first.valid || !second.valid) return;
    expect(first.state.status).toBe('lost');
    expect(first.state.score).toBeGreaterThanOrEqual(0);
    expect(second.state).toEqual(first.state);
  });

  it('rejects invalid input and input after the terminal state', () => {
    const invalidInput: ReplaySegment[] = [
      { pointerX: GAME_WIDTH + 1, left: false, right: false, launch: false, advanceLevel: false, ticks: 1 },
    ];
    expect(replayGame(1, invalidInput)).toEqual({
      valid: false,
      reason: 'invalid_replay_input',
    });

    const losingReplay = createLosingReplay(12_345);
    losingReplay.push({
      pointerX: null,
      left: false,
      right: false,
      launch: false,
      advanceLevel: false,
      ticks: 1,
    });
    expect(replayGame(12_345, losingReplay)).toEqual({
      valid: false,
      reason: 'input_after_game_over',
    });
  });

  it('does not accept an unfinished run as a completed replay', () => {
    const unfinished = replayGame(7, [
      {
        pointerX: null,
        left: false,
        right: false,
        launch: false,
        advanceLevel: false,
        ticks: 1,
      },
    ]);

    expect(unfinished.valid).toBe(true);
    if (unfinished.valid) expect(unfinished.state.status).toBe('ready');
  });

  it('doubles brick points while the effect is active and expires it after its duration', () => {
    const state = createGameState(1);
    const targetBrick = state.bricks[0];
    state.status = 'playing';
    state.ballX = targetBrick.x;
    state.ballY = targetBrick.y + 27;
    state.ballVelocityY = -600;
    state.powerUps = [{ id: 1, type: 'double', x: state.paddleX, y: 527 }];

    const events = stepGame(state, {
      pointerX: null,
      left: false,
      right: false,
      launch: false,
      advanceLevel: false,
    });

    expect(events).toContainEqual(
      expect.objectContaining({ type: 'power-up-collected', powerUp: 'double' }),
    );
    expect(events).toContainEqual(expect.objectContaining({ type: 'brick-hit' }));
    expect(state.score).toBe(20);
    expect(state.doubleRemainingMs).toBe(POWER_UP_DURATION_MS);
    expect(getActivePowerUps(state)).toContain('double');

    state.status = 'level-complete';
    const ticksToExpire = Math.ceil(POWER_UP_DURATION_MS / SIMULATION_STEP_MS);
    for (let tick = 0; tick < ticksToExpire; tick += 1) {
      stepGame(state, {
        pointerX: null,
        left: false,
        right: false,
        launch: false,
        advanceLevel: false,
      });
    }

    expect(state.doubleRemainingMs).toBe(0);
    expect(getActivePowerUps(state)).not.toContain('double');
  });

  it('replays a completed run with double points computed from the collected power-up', () => {
    const seed = 3;
    const generated = createDoubleScoringReplay(seed);
    const verified = replayGame(seed, generated.segments);

    expect(generated.scoreBeforeDoubledHit).toBe(50);
    expect(generated.scoreAfterDoubledHit).toBe(70);
    expect(verified.valid).toBe(true);
    if (!verified.valid) return;
    expect(verified.state.status).toBe('lost');
    expect(verified.state.score).toBe(130);
  });
});
