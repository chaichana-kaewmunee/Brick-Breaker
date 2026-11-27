import { e2eApiUrl, removeE2eDatabase } from './database';

export default async function globalTeardown() {
  const response = await fetch(`${e2eApiUrl}/api/__e2e/shutdown`, { method: 'POST' });
  if (!response.ok) {
    throw new Error(`E2E API shutdown failed with status ${response.status}`);
  }

  let serverStopped = false;
  for (let attempt = 0; attempt < 50; attempt += 1) {
    try {
      await fetch(`${e2eApiUrl}/api/health`, {
        signal: AbortSignal.timeout(500),
      });
    } catch (error) {
      if (
        !(error instanceof TypeError || (error instanceof DOMException && error.name === 'TimeoutError'))
      ) {
        throw error;
      }
      serverStopped = true;
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  if (!serverStopped) throw new Error('E2E API did not stop before database cleanup');

  await removeE2eDatabase();
}
