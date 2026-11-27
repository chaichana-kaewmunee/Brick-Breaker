import { isIP } from 'node:net';
import type { SimulationState } from '../game/simulation';
import type { ReplaySegment } from '../game/simulation';

export interface RateLimitBucket {
  count: number;
  expiresAt: number;
}

export class FixedWindowRateLimiter {
  private readonly buckets = new Map<string, RateLimitBucket>();
  private nextCleanupAt = 0;

  constructor(private readonly maxBuckets = 10_000) {}

  isLimited(key: string, limit: number, windowMs: number, now = Date.now()): boolean {
    if (now >= this.nextCleanupAt) {
      this.removeExpired(now);
      this.nextCleanupAt = now + windowMs;
    }

    const bucket = this.buckets.get(key);
    if (!bucket || bucket.expiresAt <= now) {
      if (this.buckets.size >= this.maxBuckets) {
        this.removeExpired(now);
        if (this.buckets.size >= this.maxBuckets) return true;
      }
      this.buckets.set(key, { count: 1, expiresAt: now + windowMs });
      return false;
    }

    bucket.count += 1;
    return bucket.count > limit;
  }

  private removeExpired(now: number) {
    for (const [key, bucket] of this.buckets) {
      if (bucket.expiresAt <= now) this.buckets.delete(key);
    }
  }
}

export function normalizeIpAddress(address: string | null | undefined): string | null {
  if (!address) return null;
  let normalized = address.trim();
  if (normalized.startsWith('[') && normalized.endsWith(']')) {
    normalized = normalized.slice(1, -1);
  }
  if (normalized.toLowerCase().startsWith('::ffff:')) {
    normalized = normalized.slice(7);
  }
  return isIP(normalized) ? normalized.toLowerCase() : null;
}

export function trustedProxySet(value: string | undefined): ReadonlySet<string> {
  return new Set(
    (value ?? '')
      .split(',')
      .map((address) => normalizeIpAddress(address))
      .filter((address): address is string => address !== null),
  );
}

export function resolveClientIp(
  request: Request,
  remoteAddress: string | null,
  trustedProxies: ReadonlySet<string>,
): string {
  const remoteIp = normalizeIpAddress(remoteAddress);
  if (!remoteIp) return 'unknown';
  if (!trustedProxies.has(remoteIp)) return remoteIp;

  const forwardedIp = request.headers.get('x-real-ip');
  if (!forwardedIp || forwardedIp.includes(',')) return remoteIp;
  return normalizeIpAddress(forwardedIp) ?? remoteIp;
}

export function detectReplayAnomalies(
  segments: readonly ReplaySegment[],
  state: SimulationState,
): string[] {
  const anomalies: string[] = [];
  if (state.tickCount < 120 && state.score > 0) {
    anomalies.push('short_run_with_score');
  }

  if (state.tickCount >= 600) {
    let pointerChanges = 0;
    let previousPointerX: number | null = null;
    for (const segment of segments) {
      if (segment.pointerX !== null && segment.pointerX !== previousPointerX) {
        pointerChanges += 1;
      }
      previousPointerX = segment.pointerX;
    }
    if (pointerChanges / state.tickCount > 0.75) {
      anomalies.push('high_pointer_input_churn');
    }
  }

  return anomalies;
}
