/// <reference types="bun-types" />

import { Database } from 'bun:sqlite';
import { Elysia, t } from 'elysia';
import {
  GAME_WIDTH,
  MAX_REPLAY_SEGMENTS,
  replayGame,
  type ReplaySegment,
} from '../game/simulation';
import {
  detectReplayAnomalies,
  FixedWindowRateLimiter,
  resolveClientIp,
  trustedProxySet,
} from './abuseProtection';
import { cleanupExpiredSessions } from './sessionCleanup';

const db = new Database(Bun.env.SQLITE_PATH ?? 'brick-breaker.sqlite');

db.exec(`
  CREATE TABLE IF NOT EXISTS scores (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 16),
    score INTEGER NOT NULL CHECK(score >= 0),
    session_id TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS game_sessions (
    id TEXT PRIMARY KEY,
    seed INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    submitted_at INTEGER
  )
`);

const scoreColumns = db.query('PRAGMA table_info(scores)').all() as { name: string }[];
if (!scoreColumns.some((column) => column.name === 'session_id')) {
  db.exec('ALTER TABLE scores ADD COLUMN session_id TEXT');
}
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_scores_session_id ON scores(session_id) WHERE session_id IS NOT NULL');
db.exec('CREATE INDEX IF NOT EXISTS idx_game_sessions_expires_at ON game_sessions(expires_at)');

interface StoredGameSession {
  id: string;
  seed: number;
  expires_at: number;
  submitted_at: number | null;
}

const SESSION_DURATION_MS = 2 * 60 * 60 * 1000;
const RATE_LIMIT_WINDOW_MS = 60_000;
const sessionCreationLimiter = new FixedWindowRateLimiter();
const scoreSubmissionLimiter = new FixedWindowRateLimiter();
const trustedProxies = trustedProxySet(Bun.env.TRUSTED_PROXY_IPS);

function logAbuseEvent(event: string, reason: string, status?: number) {
  console.warn(JSON.stringify({
    event,
    reason,
    ...(status === undefined ? {} : { status }),
    timestamp: new Date().toISOString(),
  }));
}

function clientIp(request: Request, server: { requestIP(request: Request): { address: string } | null } | null) {
  return resolveClientIp(request, server?.requestIP(request)?.address ?? null, trustedProxies);
}

cleanupExpiredSessions(db);
const sessionCleanupTimer = setInterval(() => {
  const removed = cleanupExpiredSessions(db);
  if (removed > 0) {
    console.info(JSON.stringify({ event: 'expired_game_sessions_removed', count: removed }));
  }
}, 60 * 60 * 1000);

const app = new Elysia()
  .onError(({ code }) => {
    if (code === 'VALIDATION') {
      logAbuseEvent('leaderboard_submission_rejected', 'request_validation_failed', 422);
    }
  })
  .get('/api/health', () => ({ status: 'ok' }))
  .get('/api/scores', () =>
    db
      .query(
        'SELECT id, name, score, created_at AS createdAt FROM scores ORDER BY score DESC, created_at ASC LIMIT 10',
      )
      .all(),
  )
  .post('/api/game-sessions', ({ request, server, set }) => {
    const ip = clientIp(request, server);
    if (sessionCreationLimiter.isLimited(`session:${ip}`, 30, RATE_LIMIT_WINDOW_MS)) {
      set.status = 429;
      logAbuseEvent('game_session_creation_rejected', 'rate_limited', 429);
      return { error: 'สร้างเกมบ่อยเกินไป กรุณารอสักครู่' };
    }

    const id = crypto.randomUUID();
    const seed = crypto.getRandomValues(new Uint32Array(1))[0];
    const now = Date.now();
    db.query(
      'INSERT INTO game_sessions (id, seed, created_at, expires_at) VALUES ($id, $seed, $createdAt, $expiresAt)',
    ).run({
      $id: id,
      $seed: seed,
      $createdAt: now,
      $expiresAt: now + SESSION_DURATION_MS,
    });

    return { id, seed };
  })
  .post(
    '/api/scores',
    ({ body, request, server, set }) => {
      const name = body.name.trim();
      if (!name || name.length > 16) {
        set.status = 400;
        logAbuseEvent('leaderboard_submission_rejected', 'invalid_player_name', 400);
        return { error: 'ชื่อผู้เล่นต้องมีความยาว 1–16 ตัวอักษร' };
      }
      const ip = clientIp(request, server);
      if (scoreSubmissionLimiter.isLimited(`score:${ip}`, 10, RATE_LIMIT_WINDOW_MS)) {
        set.status = 429;
        logAbuseEvent('leaderboard_submission_rejected', 'rate_limited', 429);
        return { error: 'บันทึกคะแนนบ่อยเกินไป กรุณารอสักครู่' };
      }

      const result = db.transaction(
        (sessionId: string, playerName: string, replay: ReplaySegment[]) => {
          const session = db
            .query(
              'SELECT id, seed, expires_at, submitted_at FROM game_sessions WHERE id = $id',
            )
            .get({ $id: sessionId }) as StoredGameSession | null;
          if (!session) {
            logAbuseEvent('leaderboard_submission_rejected', 'session_not_found', 404);
            return { status: 404, error: 'ไม่พบ game session' };
          }
          if (session.expires_at <= Date.now()) {
            logAbuseEvent('leaderboard_submission_rejected', 'session_expired', 410);
            return { status: 410, error: 'game session หมดอายุแล้ว' };
          }
          if (session.submitted_at !== null) {
            logAbuseEvent('leaderboard_submission_rejected', 'session_already_used', 409);
            return { status: 409, error: 'game session นี้ถูกใช้บันทึกคะแนนแล้ว' };
          }

          const verified = replayGame(session.seed, replay);
          if (!verified.valid) {
            logAbuseEvent('leaderboard_submission_rejected', verified.reason, 400);
            return { status: 400, error: 'replay ไม่ถูกต้อง' };
          }
          if (verified.state.status !== 'won' && verified.state.status !== 'lost') {
            logAbuseEvent('leaderboard_submission_rejected', 'game_not_finished', 400);
            return { status: 400, error: 'เกมยังไม่จบ' };
          }

          for (const reason of detectReplayAnomalies(replay, verified.state)) {
            logAbuseEvent('leaderboard_replay_anomaly', reason);
          }

          const now = Date.now();
          db.query('UPDATE game_sessions SET submitted_at = $now WHERE id = $id').run({
            $now: now,
            $id: sessionId,
          });
          const score = db
            .query(
              'INSERT INTO scores (name, score, session_id) VALUES ($name, $score, $sessionId) RETURNING id, name, score, created_at AS createdAt',
            )
            .get({
              $name: playerName,
              $score: verified.state.score,
              $sessionId: sessionId,
            });
          return { status: 201, score };
        },
      )(body.sessionId, name, body.replay);

      set.status = result.status;
      if ('error' in result) return { error: result.error };
      return result.score;
    },
    {
      body: t.Object({
        sessionId: t.String({ minLength: 1, maxLength: 64 }),
        name: t.String({ minLength: 1, maxLength: 64 }),
        replay: t.Array(
          t.Object({
            pointerX: t.Nullable(t.Number({ minimum: 0, maximum: GAME_WIDTH })),
            left: t.Boolean(),
            right: t.Boolean(),
            launch: t.Boolean(),
            advanceLevel: t.Boolean(),
            ticks: t.Integer({ minimum: 1, maximum: 36_000 }),
          }),
          { minItems: 1, maxItems: MAX_REPLAY_SEGMENTS },
        ),
      }),
    },
  );

if (Bun.env.E2E_TESTS === 'true') {
  app.post(
    '/api/__e2e/expire-session',
    ({ body }) => ({
      expired:
        db
          .query('UPDATE game_sessions SET expires_at = 0 WHERE id = $id')
          .run({ $id: body.sessionId }).changes === 1,
    }),
    {
      body: t.Object({ sessionId: t.String({ minLength: 1, maxLength: 64 }) }),
    },
  );
  app.post('/api/__e2e/shutdown', () => {
    clearInterval(sessionCleanupTimer);
    setTimeout(() => {
      try {
        db.close();
        process.exit(0);
      } catch (error) {
        console.error('E2E server shutdown failed', error);
        process.exit(1);
      }
    }, 100);
    return { status: 'stopping' };
  });
}

app.listen(Number(Bun.env.PORT ?? 3001));

console.log(`Brick Breaker API is running at http://localhost:${app.server?.port}`);
