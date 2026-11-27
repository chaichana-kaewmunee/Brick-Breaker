import { e2eApiUrl, removeE2eDatabase } from './database';

export default async function globalTeardown() {
  const response = await fetch(`${e2eApiUrl}/api/__e2e/shutdown`, {
    method: 'POST',
    signal: AbortSignal.timeout(2_000),
  });
  if (!response.ok) {
    throw new Error(`E2E API shutdown failed with status ${response.status}`);
  }

  let serverStopped = false;
  for (let attempt = 0; attempt < 50; attempt += 1) {
    try {
      await fetch(`${e2eApiUrl}/api/health`, {
        signal: AbortSignal.timeout(250),
      });
    } catch (error) {
      if (error instanceof TypeError) {
        serverStopped = true;
        break;
      }
      if (!(error instanceof DOMException && error.name === 'TimeoutError')) throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  if (!serverStopped) throw new Error('E2E API did not stop before database cleanup');

  await removeE2eDatabase();
}
