import { getLevelDefinition, LEVELS } from './levels';
import {
  addLife,
  MAX_LIVES,
  POWER_UP_DROP_CHANCE,
  POWER_UP_DURATION_MS,
  type PowerUpType,
  type TimedPowerUpType,
} from './powerUps';

export const GAME_WIDTH = 960;
export const GAME_HEIGHT = 600;
export const SIMULATION_STEP_MS = 1000 / 60;
export const MAX_REPLAY_TICKS = 36_000;
export const MAX_REPLAY_SEGMENTS = 36_000;
const BALL_RADIUS = 9;
const PADDLE_Y = 548;
const PADDLE_HEIGHT = 16;
const PADDLE_WIDTH = 124;
const WIDE_PADDLE_WIDTH = 186;
const PADDLE_SPEED = 560;
const SLOW_BALL_MULTIPLIER = 0.72;
const POWER_UP_SPEED = 155;
const BALL_COLORS_BY_ROW = [0xff647c, 0xffa45b, 0xffd166, 0x65e6a5, 0x55c7ff];

export type SimulationStatus = 'ready' | 'playing' | 'level-complete' | 'won' | 'lost';

export interface ReplayInput {
  pointerX: number | null;
  left: boolean;
  right: boolean;
  launch: boolean;
  advanceLevel: boolean;
}

export interface ReplaySegment extends ReplayInput {
  ticks: number;
}

export interface SimulationBrick {
  id: string;
  x: number;
  y: number;
  color: number;
}

export interface SimulationPowerUp {
  id: number;
  type: PowerUpType;
  x: number;
  y: number;
}

export interface SimulationState {
  status: SimulationStatus;
  score: number;
  lives: number;
  level: number;
  paddleX: number;
  ballX: number;
  ballY: number;
  ballVelocityX: number;
  ballVelocityY: number;
  randomState: number;
  tickCount: number;
  slowRemainingMs: number;
  wideRemainingMs: number;
  doubleRemainingMs: number;
  nextPowerUpId: number;
  bricks: SimulationBrick[];
  powerUps: SimulationPowerUp[];
}

export type SimulationEvent =
  | { type: 'brick-hit'; x: number; y: number; color: number }
  | { type: 'power-up-collected'; powerUp: PowerUpType; x: number; y: number }
  | { type: 'level-advanced'; level: number }
  | { type: 'finished'; status: 'won' | 'lost' };

export type ReplayResult =
  | { valid: true; state: SimulationState }
  | { valid: false; reason: string };

export function createGameState(seed: number): SimulationState {
  return {
    status: 'ready',
    score: 0,
    lives: 3,
    level: 1,
    paddleX: GAME_WIDTH / 2,
    ballX: GAME_WIDTH / 2,
    ballY: PADDLE_Y - 22,
    ballVelocityX: 0,
    ballVelocityY: 0,
    randomState: seed >>> 0 || 0x6d2b79f5,
    tickCount: 0,
    slowRemainingMs: 0,
    wideRemainingMs: 0,
    doubleRemainingMs: 0,
    nextPowerUpId: 1,
    bricks: createBricks(1),
    powerUps: [],
  };
}

export function getActivePowerUps(state: SimulationState): TimedPowerUpType[] {
  const active: TimedPowerUpType[] = [];
  if (state.wideRemainingMs > 0) active.push('wide');
  if (state.slowRemainingMs > 0) active.push('slow');
  if (state.doubleRemainingMs > 0) active.push('double');
  return active;
}

export function stepGame(state: SimulationState, input: ReplayInput): SimulationEvent[] {
  const events: SimulationEvent[] = [];
  if (state.status === 'won' || state.status === 'lost') return events;
  state.tickCount += 1;

  updateEffects(state);
  movePaddle(state, input);
  updatePowerUps(state, events);

  if (state.status === 'level-complete') {
    if (input.advanceLevel) advanceLevel(state, events);
    return events;
  }

  if (state.status === 'ready') {
    state.ballX = state.paddleX;
    state.ballY = PADDLE_Y - 22;
    if (input.launch) launchBall(state);
    return events;
  }

  stepBall(state, events);
  return events;
}

export function replayGame(seed: number, segments: readonly ReplaySegment[]): ReplayResult {
  if (segments.length === 0 || segments.length > MAX_REPLAY_SEGMENTS) {
    return { valid: false, reason: 'invalid_replay_length' };
  }

  let totalTicks = 0;
  for (const segment of segments) {
    if (
      !Number.isInteger(segment.ticks) ||
      segment.ticks < 1 ||
      typeof segment.left !== 'boolean' ||
      typeof segment.right !== 'boolean' ||
      typeof segment.launch !== 'boolean' ||
      typeof segment.advanceLevel !== 'boolean' ||
      (segment.pointerX !== null &&
        (!Number.isFinite(segment.pointerX) ||
          segment.pointerX < 0 ||
          segment.pointerX > GAME_WIDTH))
    ) {
      return { valid: false, reason: 'invalid_replay_input' };
    }

    totalTicks += segment.ticks;
    if (totalTicks > MAX_REPLAY_TICKS) {
      return { valid: false, reason: 'replay_too_long' };
    }
  }

  const state = createGameState(seed);
  for (const segment of segments) {
    const { ticks, ...input } = segment;
    for (let tick = 0; tick < ticks; tick += 1) {
      if (state.status === 'won' || state.status === 'lost') {
        return { valid: false, reason: 'input_after_game_over' };
      }
      stepGame(state, input);
    }
  }

  return { valid: true, state };
}

function createBricks(level: number): SimulationBrick[] {
  const layout = getLevelDefinition(level).layout;
  const columns = 10;
  const brickWidth = 78;
  const brickHeight = 22;
  const gap = 10;
  const startX = (GAME_WIDTH - (columns * brickWidth + (columns - 1) * gap)) / 2;
  const bricks: SimulationBrick[] = [];

  for (let row = 0; row < layout.length; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      if (layout[row][column] !== '1') continue;
      bricks.push({
        id: `${row}:${column}`,
        x: startX + column * (brickWidth + gap) + brickWidth / 2,
        y: 82 + row * (brickHeight + gap) + brickHeight / 2,
        color: BALL_COLORS_BY_ROW[row % BALL_COLORS_BY_ROW.length],
      });
    }
  }
  return bricks;
}

function movePaddle(state: SimulationState, input: ReplayInput) {
  if (input.pointerX !== null) {
    state.paddleX = input.pointerX;
  } else {
    const direction = Number(input.right) - Number(input.left);
    state.paddleX += direction * PADDLE_SPEED * (SIMULATION_STEP_MS / 1000);
  }
  const halfWidth = state.wideRemainingMs > 0 ? WIDE_PADDLE_WIDTH / 2 : PADDLE_WIDTH / 2;
  state.paddleX = clamp(state.paddleX, halfWidth, GAME_WIDTH - halfWidth);
}

function updateEffects(state: SimulationState) {
  const previousSlow = state.slowRemainingMs;
  state.slowRemainingMs = Math.max(0, state.slowRemainingMs - SIMULATION_STEP_MS);
  state.wideRemainingMs = Math.max(0, state.wideRemainingMs - SIMULATION_STEP_MS);
  state.doubleRemainingMs = Math.max(0, state.doubleRemainingMs - SIMULATION_STEP_MS);
  if (previousSlow > 0 && state.slowRemainingMs === 0) {
    state.ballVelocityX /= SLOW_BALL_MULTIPLIER;
    state.ballVelocityY /= SLOW_BALL_MULTIPLIER;
  }
}

function updatePowerUps(state: SimulationState, events: SimulationEvent[]) {
  const remaining: SimulationPowerUp[] = [];
  const paddleWidth = state.wideRemainingMs > 0 ? WIDE_PADDLE_WIDTH : PADDLE_WIDTH;
  const paddleTop = PADDLE_Y - PADDLE_HEIGHT / 2;

  for (const powerUp of state.powerUps) {
    powerUp.y += POWER_UP_SPEED * (SIMULATION_STEP_MS / 1000);
    const caught =
      state.status === 'playing' &&
      powerUp.y >= paddleTop - 12 &&
      powerUp.y <= PADDLE_Y + PADDLE_HEIGHT / 2 + 12 &&
      Math.abs(powerUp.x - state.paddleX) <= paddleWidth / 2 + 12;

    if (caught) {
      collectPowerUp(state, powerUp, events);
    } else if (powerUp.y <= GAME_HEIGHT + 24) {
      remaining.push(powerUp);
    }
  }
  state.powerUps = remaining;
}

function collectPowerUp(
  state: SimulationState,
  powerUp: SimulationPowerUp,
  events: SimulationEvent[],
) {
  if (powerUp.type === 'wide') {
    state.wideRemainingMs = POWER_UP_DURATION_MS;
  } else if (powerUp.type === 'slow') {
    if (state.slowRemainingMs === 0) {
      state.ballVelocityX *= SLOW_BALL_MULTIPLIER;
      state.ballVelocityY *= SLOW_BALL_MULTIPLIER;
    }
    state.slowRemainingMs = POWER_UP_DURATION_MS;
  } else if (powerUp.type === 'double') {
    state.doubleRemainingMs = POWER_UP_DURATION_MS;
  } else {
    state.lives = addLife(Math.min(state.lives, MAX_LIVES));
  }
  events.push({
    type: 'power-up-collected',
    powerUp: powerUp.type,
    x: powerUp.x,
    y: powerUp.y,
  });
}

function launchBall(state: SimulationState) {
  state.status = 'playing';
  const speed = getLevelDefinition(state.level).ballSpeed *
    (state.slowRemainingMs > 0 ? SLOW_BALL_MULTIPLIER : 1);
  const horizontal = (nextRandom(state) * 260) - 130;
  state.ballVelocityX = horizontal;
  state.ballVelocityY = -Math.sqrt(speed ** 2 - horizontal ** 2);
}

function stepBall(state: SimulationState, events: SimulationEvent[]) {
  const previousX = state.ballX;
  const previousY = state.ballY;
  state.ballX += state.ballVelocityX * (SIMULATION_STEP_MS / 1000);
  state.ballY += state.ballVelocityY * (SIMULATION_STEP_MS / 1000);

  if (state.ballX < BALL_RADIUS) {
    state.ballX = BALL_RADIUS;
    state.ballVelocityX = Math.abs(state.ballVelocityX);
  } else if (state.ballX > GAME_WIDTH - BALL_RADIUS) {
    state.ballX = GAME_WIDTH - BALL_RADIUS;
    state.ballVelocityX = -Math.abs(state.ballVelocityX);
  }
  if (state.ballY < BALL_RADIUS) {
    state.ballY = BALL_RADIUS;
    state.ballVelocityY = Math.abs(state.ballVelocityY);
  }
  if (state.ballY > GAME_HEIGHT + 16) {
    loseLife(state, events);
    return;
  }

  if (hitPaddle(state, previousY)) return;
  hitBrick(state, previousX, previousY, events);
}

function hitPaddle(state: SimulationState, previousY: number): boolean {
  if (state.ballVelocityY <= 0) return false;
  const width = state.wideRemainingMs > 0 ? WIDE_PADDLE_WIDTH : PADDLE_WIDTH;
  const paddleTop = PADDLE_Y - PADDLE_HEIGHT / 2;
  const crossedPaddle =
    previousY + BALL_RADIUS <= paddleTop &&
    state.ballY + BALL_RADIUS >= paddleTop &&
    Math.abs(state.ballX - state.paddleX) <= width / 2 + BALL_RADIUS;
  if (!crossedPaddle) return false;

  state.ballY = paddleTop - BALL_RADIUS;
  const offset = (state.ballX - state.paddleX) / (width / 2);
  const speed =
    getLevelDefinition(state.level).ballSpeed *
    (state.slowRemainingMs > 0 ? SLOW_BALL_MULTIPLIER : 1);
  const maxHorizontalVelocity = Math.min(290, speed * 0.8);
  state.ballVelocityX = clamp(offset * 300, -maxHorizontalVelocity, maxHorizontalVelocity);
  state.ballVelocityY = -Math.sqrt(speed ** 2 - state.ballVelocityX ** 2);
  return true;
}

function hitBrick(
  state: SimulationState,
  previousX: number,
  previousY: number,
  events: SimulationEvent[],
) {
  for (let index = 0; index < state.bricks.length; index += 1) {
    const brick = state.bricks[index];
    const left = brick.x - 39;
    const right = brick.x + 39;
    const top = brick.y - 11;
    const bottom = brick.y + 11;
    const closestX = clamp(state.ballX, left, right);
    const closestY = clamp(state.ballY, top, bottom);
    const dx = state.ballX - closestX;
    const dy = state.ballY - closestY;
    if (dx * dx + dy * dy > BALL_RADIUS * BALL_RADIUS) continue;

    if (previousY + BALL_RADIUS <= top || previousY - BALL_RADIUS >= bottom) {
      state.ballVelocityY = previousY < brick.y
        ? -Math.abs(state.ballVelocityY)
        : Math.abs(state.ballVelocityY);
      state.ballY = previousY < brick.y ? top - BALL_RADIUS : bottom + BALL_RADIUS;
    } else if (previousX + BALL_RADIUS <= left || previousX - BALL_RADIUS >= right) {
      state.ballVelocityX = previousX < brick.x
        ? -Math.abs(state.ballVelocityX)
        : Math.abs(state.ballVelocityX);
      state.ballX = previousX < brick.x ? left - BALL_RADIUS : right + BALL_RADIUS;
    } else if (Math.abs(dx) > Math.abs(dy)) {
      state.ballVelocityX *= -1;
    } else {
      state.ballVelocityY *= -1;
    }

    state.bricks.splice(index, 1);
    state.score += state.doubleRemainingMs > 0 ? 20 : 10;
    maybeDropPowerUp(state, brick.x, brick.y);
    events.push({ type: 'brick-hit', x: brick.x, y: brick.y, color: brick.color });
    if (state.bricks.length === 0) clearLevel(state, events);
    return;
  }
}

function maybeDropPowerUp(state: SimulationState, x: number, y: number) {
  if (nextRandom(state) >= POWER_UP_DROP_CHANCE) return;
  const types: readonly PowerUpType[] = ['wide', 'slow', 'life', 'double'];
  const roll = nextRandom(state);
  const index = Math.floor(roll * types.length);
  state.powerUps.push({ id: state.nextPowerUpId, type: types[index], x, y });
  state.nextPowerUpId += 1;
}

function clearLevel(state: SimulationState, events: SimulationEvent[]) {
  if (state.level === LEVELS.length) {
    state.status = 'won';
    resetPowerUps(state);
    state.ballVelocityX = 0;
    state.ballVelocityY = 0;
    events.push({ type: 'finished', status: 'won' });
    return;
  }

  state.status = 'level-complete';
  resetPowerUps(state);
  state.ballVelocityX = 0;
  state.ballVelocityY = 0;
}

function advanceLevel(state: SimulationState, events: SimulationEvent[]) {
  if (state.level >= LEVELS.length) return;
  state.level += 1;
  state.bricks = createBricks(state.level);
  state.ballX = state.paddleX;
  state.ballY = PADDLE_Y - 22;
  state.ballVelocityX = 0;
  state.ballVelocityY = 0;
  state.status = 'ready';
  events.push({ type: 'level-advanced', level: state.level });
}

function loseLife(state: SimulationState, events: SimulationEvent[]) {
  state.lives -= 1;
  if (state.lives === 0) {
    state.status = 'lost';
    resetPowerUps(state);
    events.push({ type: 'finished', status: 'lost' });
    return;
  }
  state.status = 'ready';
  state.ballX = state.paddleX;
  state.ballY = PADDLE_Y - 22;
  state.ballVelocityX = 0;
  state.ballVelocityY = 0;
}

function resetPowerUps(state: SimulationState) {
  if (state.slowRemainingMs > 0) {
    state.ballVelocityX /= SLOW_BALL_MULTIPLIER;
    state.ballVelocityY /= SLOW_BALL_MULTIPLIER;
  }
  state.slowRemainingMs = 0;
  state.wideRemainingMs = 0;
  state.doubleRemainingMs = 0;
  state.powerUps = [];
}

function nextRandom(state: SimulationState): number {
  let value = state.randomState;
  value ^= value << 13;
  value ^= value >>> 17;
  value ^= value << 5;
  state.randomState = value >>> 0;
  return state.randomState / 0x1_0000_0000;
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}
