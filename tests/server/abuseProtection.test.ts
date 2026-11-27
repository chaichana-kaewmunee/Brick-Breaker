import { describe, expect, it } from 'bun:test';
import { Database } from 'bun:sqlite';
import {
  detectReplayAnomalies,
  FixedWindowRateLimiter,
  normalizeIpAddress,
  resolveClientIp,
  trustedProxySet,
} from '../../src/server/abuseProtection';
import { createGameState, type ReplaySegment } from '../../src/game/simulation';
import { cleanupExpiredSessions } from '../../src/server/sessionCleanup';

describe('leaderboard abuse protection', () => {
  it('uses the socket address unless the proxy is explicitly trusted', () => {
    const request = new Request('http://localhost/api/scores', {
      headers: { 'x-real-ip': '203.0.113.8' },
    });

    expect(resolveClientIp(request, '198.51.100.4', new Set())).toBe('198.51.100.4');
    expect(resolveClientIp(request, '198.51.100.4', new Set(['198.51.100.4']))).toBe(
      '203.0.113.8',
    );
    expect(
      resolveClientIp(
        new Request('http://localhost/api/scores', {
          headers: { 'x-real-ip': '203.0.113.8, 192.0.2.1' },
        }),
        '198.51.100.4',
        new Set(['198.51.100.4']),
      ),
    ).toBe('198.51.100.4');
    expect(normalizeIpAddress('::ffff:127.0.0.1')).toBe('127.0.0.1');
    expect(trustedProxySet('127.0.0.1, invalid, ::1')).toEqual(
      new Set(['127.0.0.1', '::1']),
    );
  });

  it('limits requests per key, resets expired windows, and caps tracked addresses', () => {
    const limiter = new FixedWindowRateLimiter(1);

    expect(limiter.isLimited('client-a', 2, 1_000, 100)).toBe(false);
    expect(limiter.isLimited('client-a', 2, 1_000, 101)).toBe(false);
    expect(limiter.isLimited('client-a', 2, 1_000, 102)).toBe(true);
    expect(limiter.isLimited('client-b', 2, 1_000, 103)).toBe(true);
    expect(limiter.isLimited('client-b', 2, 1_000, 1_100)).toBe(false);
  });

  it('flags suspicious replay patterns without rejecting or changing the result', () => {
    const quickState = createGameState(7);
    quickState.tickCount = 100;
    quickState.score = 10;
    const quickReplay: ReplaySegment[] = [{
      pointerX: null,
      left: false,
      right: false,
      launch: true,
      advanceLevel: false,
      ticks: 100,
    }];
    expect(detectReplayAnomalies(quickReplay, quickState)).toContain('short_run_with_score');

    const highChurnState = createGameState(7);
    highChurnState.tickCount = 600;
    const highChurnReplay = Array.from({ length: 500 }, (_, index) => ({
      pointerX: index % 2 === 0 ? 100 : 101,
      left: false,
      right: false,
      launch: false,
      advanceLevel: false,
      ticks: 1,
    }));
    expect(detectReplayAnomalies(highChurnReplay, highChurnState)).toContain(
      'high_pointer_input_churn',
    );
  });

  it('deletes only expired sessions and preserves historical scores', () => {
    const db = new Database(':memory:');
    try {
      db.exec(`
        CREATE TABLE game_sessions (
          id TEXT PRIMARY KEY,
          expires_at INTEGER NOT NULL,
          submitted_at INTEGER
        );
        CREATE TABLE scores (
          id INTEGER PRIMARY KEY,
          session_id TEXT,
          score INTEGER NOT NULL
        );
        INSERT INTO game_sessions VALUES
          ('expired-unused', 99, NULL),
          ('expired-submitted', 99, 90),
          ('still-active', 101, NULL);
        INSERT INTO scores VALUES (1, 'expired-submitted', 120);
      `);

      expect(cleanupExpiredSessions(db, 100)).toBe(2);
      expect(db.query('SELECT id FROM game_sessions').all()).toEqual([{ id: 'still-active' }]);
      expect(db.query('SELECT session_id, score FROM scores').all()).toEqual([
        { session_id: 'expired-submitted', score: 120 },
      ]);
    } finally {
      db.close();
    }
  });
});
