import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const e2eDatabasePath = join(
  tmpdir(),
  `brick-breaker-e2e-${process.pid}.sqlite`,
);
export const e2eApiUrl = 'http://127.0.0.1:3002';

export async function removeE2eDatabase() {
  await Promise.all(
    ['', '-shm', '-wal'].map((suffix) =>
      rm(`${e2eDatabasePath}${suffix}`, { force: true }),
    ),
  );
}
