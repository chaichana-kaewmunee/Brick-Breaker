import { expect, test, type Page } from '@playwright/test';
import type { PowerUpType } from '../../src/game/powerUps';
import type { GameDebugState } from '../../src/game/BrickBreakerScene';
import {
  createGameState,
  GAME_WIDTH,
  MAX_REPLAY_TICKS,
  replayGame,
  stepGame,
  type ReplayInput,
  type ReplaySegment,
} from '../../src/game/simulation';
import { LEVELS } from '../../src/game/levels';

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

async function openGame(page: Page) {
  page.on('pageerror', (error) =>
    console.error(`[browser page error] ${error.stack ?? error.message}`),
  );
  page.on('console', (message) => {
    if (message.type() === 'error') console.error(`[browser console error] ${message.text()}`);
  });
  page.on('response', (response) => {
    if (response.status() >= 400) {
      console.error(`[browser response error] ${response.status()} ${response.url()}`);
    }
  });
  await page.goto('/');
  await expect(page.locator('.powerup-title')).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => Boolean(window.__BRICK_BREAKER_E2E__)))
    .toBe(true);
}

async function startGame(page: Page) {
  await page.getByRole('button', { name: /เริ่มเล่น/ }).click();
  await expect(page.locator('.game-overlay')).toBeHidden();
}

async function spawnPowerUp(page: Page, type: PowerUpType) {
  await page.evaluate((powerUpType) => {
    window.__BRICK_BREAKER_E2E__?.spawnPowerUp(powerUpType);
  }, type);
}

async function playUntilGameOverUsingMouse(page: Page) {
  const canvas = page.locator('.game-host canvas');
  const box = await canvas.boundingBox();
  if (!box) throw new Error('Game canvas is not visible');

  await startGame(page);
  const deadline = Date.now() + 55_000;
  while (Date.now() < deadline) {
    const state = await page.evaluate(() => {
      const observer = window.__BRICK_BREAKER_E2E_OBSERVER__;
      if (!observer) throw new Error('Read-only game observer is unavailable');
      return observer.getState();
    });

    if (state.status === 'lost' || state.status === 'won') return state;
    if (state.status === 'ready') {
      await page.getByRole('button', { name: /เริ่มเล่น/ }).click();
    } else if (state.status === 'playing' && state.ballVelocityY > 0) {
      const landingX = predictLandingX(state);
      const missTargetX = landingX > GAME_WIDTH / 2 ? 30 : GAME_WIDTH - 30;
      await page.mouse.move(
        box.x + (missTargetX / GAME_WIDTH) * box.width,
        box.y + box.height * 0.85,
      );
    }
    await page.waitForFunction(
      (previous) => {
        const observer = window.__BRICK_BREAKER_E2E_OBSERVER__;
        if (!observer) return false;
        const next = observer.getState();
        return (
          next.status !== previous.status ||
          next.score !== previous.score ||
          next.lives !== previous.lives ||
          next.ballX !== previous.ballX ||
          next.ballY !== previous.ballY
        );
      },
      {
        status: state.status,
        score: state.score,
        lives: state.lives,
        ballX: state.ballX,
        ballY: state.ballY,
      },
      { timeout: 2_000 },
    );
  }
  throw new Error('The game did not reach a terminal state using mouse controls');
}

function predictLandingX(state: GameDebugState) {
  const ballRadius = 9;
  const targetY = 548 - 8 - ballRadius;
  const frames = Math.max(0, (targetY - state.ballY) / state.ballVelocityY);
  const wallSpan = GAME_WIDTH - ballRadius * 2;
  const period = wallSpan * 2;
  const wrapped = (((state.ballX + state.ballVelocityX * frames - ballRadius) % period) + period) % period;
  return wrapped <= wallSpan
    ? ballRadius + wrapped
    : ballRadius + period - wrapped;
}

function createLosingReplay(seed: number): ReplaySegment[] {
  const state = createGameState(seed);
  const replay: ReplaySegment[] = [];

  for (let tick = 0; tick < MAX_REPLAY_TICKS; tick += 1) {
    const input: ReplayInput = {
      pointerX: 0,
      left: false,
      right: false,
      launch: state.status === 'ready',
      advanceLevel: state.status === 'level-complete',
    };
    stepGame(state, input);
    const previous = replay[replay.length - 1];
    if (previous && sameInput(previous, input)) previous.ticks += 1;
    else replay.push({ ...input, ticks: 1 });
    if (state.status === 'lost' || state.status === 'won') return replay;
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

test('collects power-ups, expires timed effects, and caps extra lives', async ({ page }) => {
  await openGame(page);
  await startGame(page);

  await spawnPowerUp(page, 'wide');
  await expect(page.locator('.powerup-chip.powerup-wide')).toBeVisible();
  await spawnPowerUp(page, 'slow');
  await expect(page.locator('.powerup-chip.powerup-slow')).toBeVisible();

  const lives = page.locator('.game-stats .lives');
  for (const expectedLives of [4, 5, 5]) {
    await spawnPowerUp(page, 'life');
    await expect(lives).toHaveText('♥ '.repeat(expectedLives).trim());
  }

  await expect(page.locator('.powerup-chip')).toHaveCount(0, { timeout: 12_000 });
});

test('advances through all levels and displays a win without trusting test-hook scores', async ({ page }) => {
  await openGame(page);
  await startGame(page);

  for (let level = 1; level <= LEVELS.length; level += 1) {
    await page.evaluate(() => window.__BRICK_BREAKER_E2E__?.clearLevel());

    if (level < LEVELS.length) {
      await expect(page.getByRole('heading', { name: `ผ่านด่าน ${level} แล้ว!` })).toBeVisible();
      await page.getByRole('button', { name: new RegExp(`ไปด่าน ${level + 1}`) }).click();
      await expect(page.locator('.game-stats strong').nth(3)).toHaveText(
        `${String(level + 1).padStart(2, '0')} / ${String(LEVELS.length).padStart(2, '0')}`,
      );
      await startGame(page);
    } else {
      await expect(page.getByRole('heading', { name: 'ยอดเยี่ยม!' })).toBeVisible();
    }
  }

  const expectedScore =
    LEVELS.reduce(
      (total, level) =>
        total + level.layout.reduce(
          (levelTotal, row) => levelTotal + [...row].filter((cell) => cell === '1').length,
          0,
        ),
      0,
    ) * 10;
  await expect(page.locator('.game-stats strong').first()).toHaveText(
    String(expectedScore).padStart(4, '0'),
  );
  await expect(page.getByLabel('ชื่อผู้เล่น')).toHaveCount(0);
  await expect(page.getByText('ไม่พบข้อมูลการเล่นที่ตรวจสอบได้')).toBeVisible();
});

test('plays to a real game over and saves a server-verified replay through the UI', async ({ page }) => {
  test.setTimeout(70_000);
  await page.goto('/');
  await expect(page.locator('.game-host canvas')).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => Boolean(window.__BRICK_BREAKER_E2E_OBSERVER__)))
    .toBe(true);

  const finalState = await playUntilGameOverUsingMouse(page);
  expect(finalState.status).toBe('lost');
  expect(finalState.score).toBeGreaterThan(0);
  if (!finalState.sessionId || finalState.seed === null) {
    throw new Error('The active game session was not exposed to the read-only observer');
  }
  await expect(page.getByLabel('ชื่อผู้เล่น')).toBeVisible();

  const playerName = `Mouse ${Date.now() % 100_000}`;
  await page.getByLabel('ชื่อผู้เล่น').fill(playerName);
  const scoreResponsePromise = page.waitForResponse(
    (response) =>
      response.url().endsWith('/api/scores') &&
      response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'บันทึกคะแนน' }).click();
  const scoreResponse = await scoreResponsePromise;
  expect(scoreResponse.status()).toBe(201);

  const submitted = scoreResponse.request().postDataJSON() as {
    sessionId: string;
    name: string;
    replay: ReplaySegment[];
  };
  expect(submitted.sessionId).toBe(finalState.sessionId);
  expect(submitted.name).toBe(playerName);
  const verified = replayGame(finalState.seed, submitted.replay);
  expect(verified.valid).toBe(true);
  if (!verified.valid) return;
  expect(verified.state.status).toBe('lost');
  expect(verified.state.score).toBe(finalState.score);

  const savedScore = (await scoreResponse.json()) as { score: number };
  expect(savedScore.score).toBe(verified.state.score);
  await expect(
    page.locator('.score-row').filter({ hasText: playerName }).locator('strong'),
  ).toHaveText(savedScore.score.toLocaleString());
});

test('preserves the local high score after refresh and a lower-scoring run', async ({ page }) => {
  test.setTimeout(70_000);
  await page.addInitScript(() => {
    if (sessionStorage.getItem('high-score-seeded') !== 'true') {
      localStorage.setItem('brick-breaker-high-score', '900');
      sessionStorage.setItem('high-score-seeded', 'true');
    }
  });
  await openGame(page);

  const highScore = page.locator('.game-stats strong').nth(1);
  await expect(highScore).toHaveText('0900');

  const finalState = await playUntilGameOverUsingMouse(page);
  expect(finalState.status).toBe('lost');
  expect(finalState.score).toBeGreaterThan(0);
  expect(finalState.score).toBeLessThan(900);
  await expect(highScore).toHaveText('0900');
  expect(
    await page.evaluate(() => localStorage.getItem('brick-breaker-high-score')),
  ).toBe('900');

  await page.reload();
  await expect(page.locator('.game-host canvas')).toBeVisible();
  await expect(page.locator('.game-stats strong').nth(1)).toHaveText('0900');
  expect(
    await page.evaluate(() => localStorage.getItem('brick-breaker-high-score')),
  ).toBe('900');
});

test('verifies replay scores server-side and rejects incomplete, expired, duplicate, direct, and spam submissions', async ({ page }) => {
  const sessionResponse = await page.request.post('/api/game-sessions');
  expect(sessionResponse.ok()).toBe(true);
  const session = (await sessionResponse.json()) as { id: string; seed: number };
  const replay = createLosingReplay(session.seed);
  const expected = replayGame(session.seed, replay);
  expect(expected.valid).toBe(true);
  if (!expected.valid) return;

  const submission = {
    sessionId: session.id,
    name: 'Verified Player',
    replay,
  };
  const response = await page.request.post('/api/scores', { data: submission });
  expect(response.status()).toBe(201);
  expect(await response.json()).toMatchObject({ name: submission.name, score: expected.state.score });

  const unfinishedSessionResponse = await page.request.post('/api/game-sessions');
  const unfinishedSession = (await unfinishedSessionResponse.json()) as { id: string };
  const unfinished = await page.request.post('/api/scores', {
    data: {
      sessionId: unfinishedSession.id,
      name: 'Unfinished Player',
      replay: [{
        pointerX: null,
        left: false,
        right: false,
        launch: false,
        advanceLevel: false,
        ticks: 1,
      }],
    },
  });
  expect(unfinished.status()).toBe(400);

  const expiredSessionResponse = await page.request.post('/api/game-sessions');
  const expiredSession = (await expiredSessionResponse.json()) as { id: string };
  const expireResponse = await page.request.post('/api/__e2e/expire-session', {
    data: { sessionId: expiredSession.id },
  });
  expect(expireResponse.ok()).toBe(true);
  expect(await expireResponse.json()).toEqual({ expired: true });
  const expired = await page.request.post('/api/scores', {
    data: {
      sessionId: expiredSession.id,
      name: 'Expired Player',
      replay: [{
        pointerX: null,
        left: false,
        right: false,
        launch: false,
        advanceLevel: false,
        ticks: 1,
      }],
    },
  });
  expect(expired.status()).toBe(410);

  const directScore = await page.request.post('/api/scores', {
    data: { name: 'Forged Player', score: 10_000_000 },
  });
  expect(directScore.ok()).toBe(false);

  const duplicate = await page.request.post('/api/scores', { data: submission });
  expect(duplicate.status()).toBe(409);
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const repeat = await page.request.post('/api/scores', { data: submission });
    if (repeat.status() === 429) break;
    expect(repeat.status()).toBe(409);
  }
  const rateLimited = await page.request.post('/api/scores', { data: submission });
  expect(rateLimited.status()).toBe(429);
});

test('shows the loss state after all lives are spent', async ({ page }) => {
  await openGame(page);
  await startGame(page);

  await page.evaluate(() => {
    const controls = window.__BRICK_BREAKER_E2E__;
    controls?.loseLife();
    controls?.loseLife();
    controls?.loseLife();
  });

  await expect(page.getByRole('heading', { name: 'จบเกมแล้ว' })).toBeVisible();
  await expect(page.locator('.game-stats .lives')).toHaveText('—');
  await expect(page.getByLabel('ชื่อผู้เล่น')).toHaveCount(0);
});

test('toggles sound and keeps the game controls usable on a mobile viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openGame(page);

  const muteButton = page.getByRole('button', { name: 'ปิดเสียง' });
  await expect(muteButton).toHaveAttribute('aria-pressed', 'false');
  await muteButton.click();
  const unmuteButton = page.getByRole('button', { name: 'เปิดเสียง' });
  await expect(unmuteButton).toHaveAttribute('aria-pressed', 'true');
  await unmuteButton.click();

  await expect(page.locator('.game-host canvas')).toBeVisible();
  await expect(page.getByRole('button', { name: /เริ่มเล่น/ })).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
  ).toBe(true);
});

test('switches between Thai and English and persists the selection after refresh', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openGame(page);
  await expect(page.getByRole('heading', { name: 'พร้อมหรือยัง?' })).toBeVisible();

  const englishButton = page.getByRole('button', { name: 'English' });
  await englishButton.click();
  await expect(page.getByRole('heading', { name: 'Ready to play?' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start game' })).toBeVisible();
  await expect(page.locator('.powerup-title')).toHaveText('POWER-UPS');
  await expect(englishButton).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => document.documentElement.lang)).toBe('en');
  expect(
    await page.evaluate(() => localStorage.getItem('brick-breaker-language')),
  ).toBe('en');
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
  ).toBe(true);

  await page.getByRole('button', { name: 'Start game' }).click();
  await expect(page.locator('.game-overlay')).toBeHidden();
  await spawnPowerUp(page, 'double');
  await expect(page.locator('.powerup-chip.powerup-double')).toHaveText('★ Double Score');

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Ready to play?' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'English' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  await page.getByRole('button', { name: 'ไทย' }).click();
  await expect(page.getByRole('heading', { name: 'พร้อมหรือยัง?' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'เริ่มเล่น' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.lang)).toBe('th');
});
