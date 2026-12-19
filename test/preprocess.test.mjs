import test from 'node:test';
import assert from 'node:assert/strict';
import { chunkText, extractBasicFields } from '../src/preprocess.js';

test('按空行切段并保留递增偏移量', () => {
  const chunks = chunkText('第一段内容\n\n第二段内容\n\n\n第三段内容');
  assert.equal(chunks.length, 3);
  assert.deepEqual(
    chunks.map((c) => c.content),
    ['第一段内容', '第二段内容', '第三段内容']
  );
  assert.deepEqual(
    chunks.map((c) => c.offset),
    [0, 7, 14]
  );
  assert.ok(chunks.every((c) => /^chunk_\d+_\d+$/.test(c.chunkId)));
  assert.equal(new Set(chunks.map((c) => c.chunkId)).size, 3);
});

test('超长段落按 maxLen 切片且偏移量连续', () => {
  const chunks = chunkText('a'.repeat(25), 10);
  assert.deepEqual(
    chunks.map((c) => c.content.length),
    [10, 10, 5]
  );
  assert.deepEqual(
    chunks.map((c) => c.offset),
    [0, 10, 20]
  );
});

test('空文本返回空数组', () => {
  assert.deepEqual(chunkText('\n\n   \n\n'), []);
});

test('从正文抽取地点、人群、步行强度与设施标签', () => {
  const chunk = {
    chunkId: 'chunk_1_0',
    offset: 12,
    content: '西湖：适合带小孩和老人，需要爬山，有母婴室和无障碍电梯，下雨有室内备选',
  };
  const out = extractBasicFields(chunk);
  assert.equal(out.location, '西湖');
  assert.deepEqual(out.suitableCrowd, ['child', 'elderly']);
  assert.equal(out.walkingLevel, '高');
  assert.equal(out.babyFacility, '有');
  assert.equal(out.accessibility, '有');
  assert.ok(out.rainyBackup.includes('下雨'));
  assert.equal(out.sourceRef, 'offset:12');
  assert.equal(out.reviewFlag, false);
  assert.equal(out.chunkId, 'chunk_1_0');
  assert.equal(out.offset, 12);
  assert.equal(out.content, chunk.content);
});

test('亲子餐厅与电瓶车文案推断为低强度与儿童友好', () => {
  const out = extractBasicFields({
    offset: 0,
    content: '亲子餐厅位于商场三楼，地势平坦，可坐电瓶车',
  });
  assert.equal(out.suitableCrowd.includes('child'), true);
  assert.equal(out.walkingLevel, '低');
});

test('无明显线索时人群回落到成人、步行回落到中等、设施为未知', () => {
  const out = extractBasicFields({ offset: 3, content: '今天天气不错，适合在普通街道散步。' });
  assert.deepEqual(out.suitableCrowd, ['adult']);
  assert.equal(out.walkingLevel, '中');
  assert.equal(out.babyFacility, '未知');
  assert.equal(out.accessibility, '未知');
  assert.equal(out.rainyBackup, '未覆盖');
  assert.equal(out.location, '未知');
});

test('正文超过 200 字时雨天备选只截取前 200 字', () => {
  const content = '室内场馆备选' + 'x'.repeat(300);
  const out = extractBasicFields({ offset: 0, content });
  assert.equal(out.rainyBackup.length, 200);
});
