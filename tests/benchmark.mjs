import { once } from 'node:events';
import { performance } from 'node:perf_hooks';
import { createApp } from '../server/app.mjs';

const app = createApp();
app.listen(0, '127.0.0.1');
await once(app, 'listening');
const base = 'http://127.0.0.1:' + app.address().port;

try {
  const signup = await fetch(base + '/api/signup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'benchmark@example.test', password: 'Benchmark-fixture-2026' })
  });
  if (!signup.ok) throw new Error('Could not create benchmark fixture');
  const cookie = signup.headers.get('set-cookie').split(';')[0];
  const operation = async () => {
    const start = performance.now();
    const response = await fetch(base + '/api/workspace', { headers: { Cookie: cookie } });
    const body = await response.json();
    if (!response.ok || body.email !== 'benchmark@example.test') throw new Error('Workspace request failed');
    return performance.now() - start;
  };
  await operation();
  for (const clients of [10, 50, 100, 200]) {
    const times = [];
    for (let batch = 0; batch < 3; batch++) {
      times.push(...await Promise.all(Array.from({ length: clients }, operation)));
    }
    times.sort((a, b) => a - b);
    const p95 = times[Math.ceil(times.length * .95) - 1];
    console.log(clients + ' concurrent, ' + times.length + ' successful, p95 ' + p95.toFixed(1) + ' ms');
  }
} finally {
  await new Promise(resolve => app.close(resolve));
}
