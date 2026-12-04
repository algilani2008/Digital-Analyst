const indicator = 'FP.CPI.TOTL.ZG';
const endpoint = 'https://api.worldbank.org/v2/country/SAU/indicator/' + indicator + '?format=json&mrv=5';
const source = 'https://data.worldbank.org/indicator/' + indicator + '?locations=SA';
const day = 24 * 60 * 60 * 1000;
const retryDelay = 5 * 60 * 1000;

function latest(payload, year) {
  if (!Array.isArray(payload) || !Array.isArray(payload[1]) || payload[1].length > 5) throw new Error('invalid_market_response');
  const items = payload[1].filter(row => row?.countryiso3code === 'SAU' && row.indicator?.id === indicator &&
    typeof row.date === 'string' && /^\d{4}$/.test(row.date) && Number(row.date) >= 1960 &&
    Number(row.date) <= year && typeof row.value === 'number' && Number.isFinite(row.value));
  items.sort((a, b) => Number(b.date) - Number(a.date));
  if (!items.length) throw new Error('invalid_market_response');
  return { period: items[0].date, value: items[0].value };
}

export function createMarketData(db, { transport = fetch, now = Date.now } = {}) {
  const read = db.prepare('SELECT payload, fetched_at FROM public_market_cache WHERE indicator=?');
  const save = db.prepare(`INSERT INTO public_market_cache VALUES (?, ?, ?)
    ON CONFLICT(indicator) DO UPDATE SET payload=excluded.payload, fetched_at=excluded.fetched_at
    WHERE excluded.fetched_at >= public_market_cache.fetched_at`);
  let pending;
  let retryAt = 0;

  function current() {
    const cached = read.get(indicator);
    const base = { source, indicator };
    if (!cached) return { ...base, status: 'unavailable' };
    return { ...base, ...JSON.parse(cached.payload), fetchedAt:cached.fetched_at,
      status: now() - cached.fetched_at < day ? 'cached' : 'stale' };
  }

  function refresh() {
    if (pending) return pending;
    if (current().status === 'cached' || now() < retryAt) return Promise.resolve(current());
    pending = (async () => {
      try {
        const response = await transport(endpoint, {
          headers: { Accept:'application/json' }, redirect:'error', signal:AbortSignal.timeout(4500)
        });
        if (!response.ok) throw new Error('market_unavailable');
        const result = latest(await response.json(), new Date(now()).getUTCFullYear());
        save.run(indicator, JSON.stringify(result), now());
      } catch {
        retryAt = now() + retryDelay;
      }
      return current();
    })().finally(() => { pending = undefined; });
    return pending;
  }

  return { current, refresh, idle: () => pending };
}
