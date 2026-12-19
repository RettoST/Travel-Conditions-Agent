import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMessages } from '../src/prompt.js';

const chunks = [
  {
    location: '西湖',
    content: '西湖游船码头有轮椅通道与母婴室。',
    walkingLevel: '低',
    babyFacility: '有',
    accessibility: '有',
    rainyBackup: '附近有室内备选',
    suitableCrowd: ['elderly', 'child'],
    sourceRef: '《西湖服务指南》· 2025-01-01',
    source: '西湖管委会',
  },
  {
    location: '北高峰',
    content: '北高峰需要爬山。',
    walkingLevel: '高',
    babyFacility: '未知',
    accessibility: '未知',
    rainyBackup: '未覆盖',
    suitableCrowd: [],
    sourceRef: '',
    source: '',
  },
];

test('返回 system + user 两条消息', () => {
  const messages = buildMessages({ city: '杭州' }, chunks);
  assert.equal(messages.length, 2);
  assert.equal(messages[0].role, 'system');
  assert.equal(messages[1].role, 'user');
  assert.ok(messages[0].content.length > 100);
  assert.ok(messages[1].content.includes('城市：杭州'));
});

test('system 约定三部分结构、禁编造与引用规则', () => {
  const [system] = buildMessages({ city: '杭州' }, chunks);
  for (const key of ['【分时段行程】', '【雨天备选】', '【出处与标签】', '[片段N]', '不得编造', '片段未覆盖的信息']) {
    assert.ok(system.content.includes(key), `system 缺少「${key}」`);
  }
});

test('用户条件经归一化后以中文标签写入 prompt', () => {
  const [, user] = buildMessages(
    {
      city: '杭州',
      days: 3,
      companions: ['老人', '小孩'],
      facilityNeeds: ['母婴室', '无障碍'],
      weather: ['雨天'],
      walkingLevel: '低',
      notes: '希望节奏慢一点',
    },
    chunks
  );
  assert.ok(user.content.includes('城市：杭州'));
  assert.ok(user.content.includes('天数：3'));
  assert.ok(user.content.includes('同行人员：老人、小孩'));
  assert.ok(user.content.includes('天气：雨天'));
  assert.ok(user.content.includes('步行强度上限：低'));
  assert.ok(user.content.includes('设施需求：母婴室、无障碍'));
  assert.ok(user.content.includes('补充说明：希望节奏慢一点'));
});

test('片段按 [片段N] 编号并带上标签、出处与原文', () => {
  const [, user] = buildMessages({ city: '杭州' }, chunks);
  assert.ok(user.content.includes('[片段1] 地点：西湖'));
  assert.ok(user.content.includes('西湖游船码头有轮椅通道与母婴室。'));
  assert.ok(user.content.includes('[片段2] 地点：北高峰'));
  assert.ok(
    user.content.includes(
      '步行低；母婴有；无障碍有；雨天备选：附近有室内备选；适合人群：elderly/child'
    )
  );
  assert.ok(user.content.includes('出处：《西湖服务指南》· 2025-01-01（西湖管委会）'));
});

test('缺失字段有兜底文案，不出现 undefined', () => {
  const [, user] = buildMessages({ city: '' }, chunks);
  assert.ok(!user.content.includes('undefined'));
  assert.ok(user.content.includes('城市：未指定'));
  assert.ok(user.content.includes('天数：2'));
  assert.ok(user.content.includes('同行人员：未指定'));
  assert.ok(user.content.includes('天气：未指定'));
  assert.ok(user.content.includes('步行强度上限：未指定'));
  assert.ok(user.content.includes('设施需求：未指定'));
  assert.ok(user.content.includes('补充说明：无'));
  assert.ok(user.content.includes('雨天备选：未覆盖；适合人群：未标注'));
  assert.ok(user.content.includes('出处：未标注（来源待补充）'));
});

test('没有检索结果时明确提示（无匹配片段）', () => {
  const [, user] = buildMessages({ city: '北京' }, []);
  assert.ok(user.content.includes('（无匹配片段）'));
});
