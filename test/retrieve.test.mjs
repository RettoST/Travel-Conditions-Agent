import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// retrieve 依赖 store，而 store 在模块加载时按 cwd 解析 data/ 目录。
// 因此先把 cwd 切到临时目录并写入固定夹具，再动态导入，保证测试不碰真实数据。
const originalCwd = process.cwd();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'suiqian-retrieve-'));
fs.mkdirSync(path.join(tmp, 'data', 'raw'), { recursive: true });
fs.writeFileSync(
  path.join(tmp, 'data', 'chunks.json'),
  JSON.stringify([
    {
      chunkId: 'h1',
      city: '杭州',
      location: '西湖',
      content: '西湖游船码头有轮椅通道与母婴室，适合老人小孩',
      walkingLevel: '低',
      babyFacility: '有',
      accessibility: '有',
      rainyBackup: '附近有室内备选',
      suitableCrowd: ['elderly', 'child'],
    },
    {
      chunkId: 'h2',
      city: '杭州',
      location: '北高峰',
      content: '北高峰需要爬山，台阶多',
      walkingLevel: '高',
      babyFacility: '未知',
      accessibility: '未知',
      rainyBackup: '未覆盖',
      suitableCrowd: ['adult'],
    },
    {
      chunkId: 'h3',
      city: '苏州',
      location: '拙政园',
      content: '拙政园适合带小孩，有母婴室',
      walkingLevel: '低',
      babyFacility: '有',
      accessibility: '未知',
      rainyBackup: '未覆盖',
      suitableCrowd: ['child'],
    },
    {
      chunkId: 'h4',
      city: '杭州',
      location: '灵隐',
      content: '灵隐寺内有电梯和无障碍通道',
      walkingLevel: '中',
      babyFacility: '未知',
      accessibility: '有',
      rainyBackup: '室内殿堂可避雨',
      suitableCrowd: ['elderly', 'adult'],
    },
    {
      chunkId: 'h5',
      city: '未知',
      location: '西溪湿地',
      content: '杭州西溪湿地可以坐摇橹船',
      walkingLevel: '中',
      babyFacility: '未知',
      accessibility: '未知',
      rainyBackup: '未覆盖',
      suitableCrowd: ['adult'],
    },
  ])
);
process.chdir(tmp);
const { retrieve } = await import('../src/retrieve.js');

after(() => {
  process.chdir(originalCwd);
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('城市不匹配直接硬过滤，跨城市片段不会出现', () => {
  assert.deepEqual(retrieve({ city: '北京' }), []);
  const ids = retrieve({ city: '杭州' }).map((c) => c.chunkId);
  assert.ok(ids.includes('h1'));
  assert.ok(ids.includes('h2'));
  assert.ok(ids.includes('h4'));
  assert.ok(!ids.includes('h3'));
});

test('片段正文里提到城市也能命中', () => {
  const ids = retrieve({ city: '杭州' }).map((c) => c.chunkId);
  assert.ok(ids.includes('h5'));
});

test('限制返回条数生效', () => {
  assert.equal(retrieve({ city: '杭州' }, 1).length, 1);
  assert.equal(retrieve({ city: '杭州' }, 8).length, 4);
});

test('低步行 + 母婴 + 无障碍 + 雨天 + 老人小孩时，无障碍西湖排第一', () => {
  const result = retrieve({
    city: '杭州',
    companions: ['elderly', 'child', 'adult'],
    facilityNeeds: ['baby_room', 'accessible'],
    weather: ['rain'],
    walkingLevel: '低',
  });
  assert.equal(result[0].chunkId, 'h1');
  const scores = Object.fromEntries(result.map((c) => [c.chunkId, c.score]));
  assert.ok(scores.h1 > scores.h4);
  assert.ok(scores.h4 > scores.h2);
  assert.equal(scores.h1, 18);
});

test('步行强度「低」奖励低强度并惩罚高强度', () => {
  const base = Object.fromEntries(retrieve({ city: '杭州' }).map((c) => [c.chunkId, c.score]));
  const low = Object.fromEntries(
    retrieve({ city: '杭州', walkingLevel: '低' }).map((c) => [c.chunkId, c.score])
  );
  assert.equal(low.h1 - base.h1, 3);
  assert.equal(low.h4 - base.h4, -0.5);
  assert.equal(low.h2 - base.h2, -2);
});

test('步行强度「中」对低/中强度加 1，对高强度减 1', () => {
  const mid = Object.fromEntries(
    retrieve({ city: '杭州', walkingLevel: '中' }).map((c) => [c.chunkId, c.score])
  );
  assert.equal(mid.h1, 6);
  assert.equal(mid.h4, 6);
  assert.equal(mid.h2, 4);
});

test('母婴与无障碍需求命中标注「有」的片段各加 2 分', () => {
  const base = Object.fromEntries(retrieve({ city: '杭州' }).map((c) => [c.chunkId, c.score]));
  const baby = Object.fromEntries(
    retrieve({ city: '杭州', facilityNeeds: ['baby_room'] }).map((c) => [c.chunkId, c.score])
  );
  const acc = Object.fromEntries(
    retrieve({ city: '杭州', facilityNeeds: ['accessible'] }).map((c) => [c.chunkId, c.score])
  );
  assert.equal(baby.h1 - base.h1, 2);
  assert.equal(baby.h2 - base.h2, 0);
  assert.equal(acc.h1 - base.h1, 2);
  assert.equal(acc.h4 - base.h4, 2);
});

test('雨天条件只为有备选的片段加分，「未覆盖」不加分', () => {
  const base = Object.fromEntries(retrieve({ city: '杭州' }).map((c) => [c.chunkId, c.score]));
  const rain = Object.fromEntries(
    retrieve({ city: '杭州', weather: ['rain'] }).map((c) => [c.chunkId, c.score])
  );
  assert.equal(rain.h1 - base.h1, 2);
  assert.equal(rain.h4 - base.h4, 2);
  assert.equal(rain.h2 - base.h2, 0);
});

test('同行人员每命中一个标签加 2 分', () => {
  const base = Object.fromEntries(retrieve({ city: '杭州' }).map((c) => [c.chunkId, c.score]));
  const elderly = Object.fromEntries(
    retrieve({ city: '杭州', companions: ['elderly'] }).map((c) => [c.chunkId, c.score])
  );
  assert.equal(elderly.h1 - base.h1, 2);
  assert.equal(elderly.h4 - base.h4, 2);
  assert.equal(elderly.h2 - base.h2, 0);
});

test('补充说明里的关键词命中正文带来额外加分', () => {
  const base = retrieve({ city: '杭州' }).find((c) => c.chunkId === 'h1');
  const kw = retrieve({ city: '杭州', extraInput: '西湖' }).find((c) => c.chunkId === 'h1');
  assert.equal(kw.score - base.score, 0.5);
});

test('没有匹配片段时返回空数组而不是报错', () => {
  assert.deepEqual(retrieve({}), []);
  assert.deepEqual(retrieve({ city: '北京', companions: ['child'] }), []);
});
