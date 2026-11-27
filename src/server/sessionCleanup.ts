import type { Database } from 'bun:sqlite';

export function cleanupExpiredSessions(db: Database, now = Date.now()): number {
  return db
    .query('DELETE FROM game_sessions WHERE expires_at <= $now')
    .run({ $now: now }).changes;
}
