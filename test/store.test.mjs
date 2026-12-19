import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// store 在模块加载时按 cwd 解析 data/，切到临时目录避免污染真实攻略库。
const originalCwd = process.cwd();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'suiqian-store-'));
process.chdir(tmp);
const store = await import('../src/store.js');

after(() => {
  process.chdir(originalCwd);
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('store：原始攻略、片段与统计数据均由文件现算', async (t) => {
  await t.test('没有数据文件时 loadChunks 返回空数组', () => {
    assert.deepEqual(store.loadChunks(), []);
  });

  await t.test('saveRawGuide 会 trim 出处字段并落盘', () => {
    const rec = store.saveRawGuide({
      title: '测试攻略',
      city: '杭州',
      source: '测试官网',
      sourceUrl: '  https://example.com/a  ',
      publishedAt: ' 2025-01-01 ',
      rawText: '攻略正文内容',
    });
    assert.match(rec.textId, /^guide_\d+$/);
    assert.equal(rec.sourceUrl, 'https://example.com/a');
    assert.equal(rec.publishedAt, '2025-01-01');
    assert.equal(rec.rawText, '攻略正文内容');
    assert.ok(!Number.isNaN(Date.parse(rec.importTime)));
    const onDisk = JSON.parse(
      fs.readFileSync(path.join(tmp, 'data', 'raw', `${rec.textId}.json`), 'utf-8')
    );
    assert.equal(onDisk.title, '测试攻略');
    assert.equal(onDisk.sourceUrl, 'https://example.com/a');
  });

  await t.test('saveChunks 追加合并并返回总数', () => {
    assert.equal(store.saveChunks([{ chunkId: 'c1', textId: 'g1' }]), 1);
    assert.equal(store.saveChunks([{ chunkId: 'c2', textId: 'g1' }, { chunkId: 'c3', textId: 'g2' }]), 3);
    const all = store.loadChunks();
    assert.deepEqual(all.map((c) => c.chunkId), ['c1', 'c2', 'c3']);
  });

  await t.test('listGuides / listGuidesWithCounts / getAdminStats 统计口径一致', () => {
    // 重建一组可控夹具：2 篇成功、1 篇无片段、时间固定
    fs.rmSync(path.join(tmp, 'data'), { recursive: true, force: true });
    const rawDir = path.join(tmp, 'data', 'raw');
    fs.mkdirSync(rawDir, { recursive: true });
    const guides = [
      { textId: 'g1', title: '攻略一', city: '杭州', source: '官网', importTime: '2025-01-03T00:00:00.000Z', rawText: '正文不应出现在列表里' },
      { textId: 'g2', title: '攻略二', city: '苏州', source: '官网', importTime: '2025-01-02T00:00:00.000Z', rawText: '正文' },
      { textId: 'g3', title: '攻略三', city: '杭州', source: '官网', importTime: '2025-01-01T00:00:00.000Z', rawText: '正文' },
    ];
    for (const g of guides) {
      fs.writeFileSync(path.join(rawDir, `${g.textId}.json`), JSON.stringify(g));
    }
    fs.writeFileSync(
      path.join(tmp, 'data', 'chunks.json'),
      JSON.stringify([
        { chunkId: 'a', textId: 'g1' },
        { chunkId: 'b', textId: 'g1', reviewFlag: true },
        { chunkId: 'c', textId: 'g1' },
        { chunkId: 'd', textId: 'g2' },
        { chunkId: 'e' },
      ])
    );

    const list = store.listGuides();
    assert.equal(list.length, 3);
    assert.ok(list.every((g) => !('rawText' in g)));

    const withCounts = store.listGuidesWithCounts();
    assert.deepEqual(
      withCounts.map((g) => [g.textId, g.chunkCount, g.status]),
      [
        ['g1', 3, 'success'],
        ['g2', 1, 'success'],
        ['g3', 0, 'failed'],
      ]
    );

    const stats = store.getAdminStats();
    assert.equal(stats.guides.total, 3);
    assert.equal(stats.guides.success, 2);
    assert.equal(stats.guides.failed, 1);
    assert.equal(stats.guides.cities, 2);
    assert.equal(stats.guides.successRate, 66.7);
    assert.deepEqual(stats.cities, ['杭州', '苏州']);
    assert.equal(stats.chunks.total, 5);
    assert.equal(stats.chunks.reviewed, 1);
    assert.equal(stats.chunks.avgPerGuide, 1.7);
    assert.equal(stats.storage, 'data/chunks.json');
    assert.equal(stats.latestImportTime, '2025-01-03T00:00:00.000Z');
    assert.ok(!Number.isNaN(Date.parse(stats.updatedAt)));
  });

  await t.test('空库统计全部为零且不抛错', () => {
    fs.rmSync(path.join(tmp, 'data'), { recursive: true, force: true });
    const stats = store.getAdminStats();
    assert.equal(stats.guides.total, 0);
    assert.equal(stats.guides.successRate, 0);
    assert.equal(stats.chunks.total, 0);
    assert.equal(stats.chunks.avgPerGuide, 0);
    assert.deepEqual(stats.cities, []);
    assert.equal(stats.latestImportTime, null);
  });
});
