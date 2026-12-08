import test from 'node:test';
import assert from 'node:assert/strict';
import { start } from './test-server.mjs';
import { sampleForm, samplePng } from './seed.mjs';

const USERS = 200;
const accounts = ['customer01','customer02','customer03','customer04','customer05','customer06'];
const types = ['HOUSE_CERTIFICATE','HOUSE_DEVELOPER'];
const percentile = (sorted, q) => sorted[Math.max(0, Math.ceil(q * sorted.length) - 1)];

test(`load: ${USERS} concurrent customers log in, draft, upload and submit`, {timeout: 180000}, async t => {
  const {login} = await start(t);
  const latencies = [], failures = [];
  const timed = async (label, work) => {
    const begin = performance.now();
    const result = await work();
    latencies.push(performance.now() - begin);
    if (result?.status >= 400) failures.push(`${label}: ${result.status}`);
    return result;
  };
  async function journey(i) {
    const session = await timed('login', () => login(accounts[i % accounts.length]));
    const call = (path, method, input) => timed(`${method} ${path}`, () => session(path, method, input));
    const type = types[i % 2];
    const created = (await call('/api/applications', 'POST', {type})).data.application;
    const path = `/api/applications/${created.id}`;
    const draft = (await call(path, 'PATCH', {version: created.version, ...sampleForm(type)})).data.application;
    for (const item of draft.checklist.filter(c => c.required)) {
      const body = new FormData(); body.set('code', item.code); body.set('file', new Blob([samplePng], {type: 'image/png'}), 'chung-tu.png');
      await call(`${path}/documents`, 'POST', body);
    }
    const submitted = (await call(`${path}/submit`, 'POST', {})).data.application;
    await call('/api/applications', 'GET');
    return submitted.status;
  }
  const begin = performance.now();
  const statuses = await Promise.all(Array.from({length: USERS}, (_, i) => journey(i)));
  const seconds = (performance.now() - begin) / 1000;
  const sorted = latencies.sort((a, b) => a - b);
  t.diagnostic(`${USERS} users, ${sorted.length} requests in ${seconds.toFixed(1)} s (${(sorted.length / seconds).toFixed(0)} req/s)`);
  t.diagnostic(`latency ms: p50 ${percentile(sorted, .5).toFixed(0)}, p95 ${percentile(sorted, .95).toFixed(0)}, max ${sorted.at(-1).toFixed(0)}`);
  assert.deepEqual(failures, []);
  assert.equal(statuses.filter(s => s === 'PRECHECK_PASSED').length, USERS);
});
