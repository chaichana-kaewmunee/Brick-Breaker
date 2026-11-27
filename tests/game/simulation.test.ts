import { describe, expect, it } from 'bun:test';
import {
  createGameState,
  GAME_WIDTH,
  MAX_REPLAY_TICKS,
  replayGame,
  stepGame,
  type ReplayInput,
  type ReplaySegment,
} from '../../src/game/simulation';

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
});
