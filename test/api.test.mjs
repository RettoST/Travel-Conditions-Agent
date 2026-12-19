import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';

const PORT = 34567;
const BASE = `http://127.0.0.1:${PORT}`;
let child;

async function waitForHealth(timeoutMs = 8000) {
  const dead = Date.now() + timeoutMs;
  while (Date.now() < dead) {
    try {
      const res = await fetch(`${BASE}/api/health`);
      if (res.ok) return;
    } catch {
      // 服务还没起来，继续等
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('server did not start in time');
}

before(async () => {
  child = spawn(process.execPath, [path.resolve('src/server.js')], {
    cwd: process.cwd(),
    env: { ...process.env, PORT: String(PORT) },
    stdio: 'ignore',
  });
  await waitForHealth();
});

after(() => {
  child?.kill();
});

test('GET /api/health 返回服务状态与片段数', async () => {
  const res = await fetch(`${BASE}/api/health`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.status, 'ok');
  assert.equal(typeof body.model, 'string');
  assert.ok(['configured', 'missing'].includes(body.deepseek));
  assert.equal(typeof body.chunks, 'number');
});

test('GET / 302 跳转到 /home.html，首页可直接访问', async () => {
  const res = await fetch(`${BASE}/`, { redirect: 'manual' });
  assert.equal(res.status, 302);
  assert.equal(res.headers.get('location'), '/home.html');
  const home = await fetch(`${BASE}/home.html`);
  assert.equal(home.status, 200);
  assert.ok((await home.text()).includes('随行条件'));
});

test('GET /api/chunks/:id 不存在时返回 404', async () => {
  const res = await fetch(`${BASE}/api/chunks/not-exist`);
  assert.equal(res.status, 404);
  assert.deepEqual(await res.json(), { error: '出处暂不可用' });
});

test('POST /api/query/stream 未填城市返回 invalid_query 事件', async () => {
  const res = await fetch(`${BASE}/api/query/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  assert.equal(res.status, 200);
  const text = await res.text();
  assert.ok(text.includes('event: error'));
  assert.ok(text.includes('"type":"invalid_query"'));
});

test('POST /api/query/stream 城市无覆盖返回 no_result 且不调用模型', async () => {
  const res = await fetch(`${BASE}/api/query/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ city: '北京', companions: ['老人'] }),
  });
  const text = await res.text();
  assert.ok(text.includes('"type":"no_result"'));
  assert.ok(!text.includes('event: chunk'));
});

test('POST /api/admin/import 文本过短返回 400', async () => {
  const res = await fetch(`${BASE}/api/admin/import`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: '太短', rawText: '太短' }),
  });
  assert.equal(res.status, 400);
});

test('后台统计 / 列表接口返回真实结构', async () => {
  const statsRes = await fetch(`${BASE}/api/admin/stats`);
  assert.equal(statsRes.status, 200);
  const stats = await statsRes.json();
  assert.equal(typeof stats.guides.total, 'number');
  assert.equal(typeof stats.chunks.total, 'number');
  assert.ok(Array.isArray(stats.cities));

  const listRes = await fetch(`${BASE}/api/admin/guides`);
  const list = await listRes.json();
  assert.ok(Array.isArray(list.guides));
});
