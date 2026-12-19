import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeQuery } from '../src/normalize.js';

test('中文同行人员标签映射为英文枚举并去重', () => {
  const q = normalizeQuery({ companions: ['老人', '小孩', '成人', '老人', '孩子', '宠物'] });
  assert.deepEqual(q.companions, ['elderly', 'child', 'adult', 'pet']);
  assert.deepEqual(q.companionLabels, ['老人', '小孩', '成人', '宠物']);
});

test('数组也可以写成顿号 / 逗号 / 空格分隔的字符串', () => {
  const q = normalizeQuery({ companions: '老人、小孩,成人 宠物' });
  assert.deepEqual(q.companions, ['elderly', 'child', 'adult', 'pet']);
});

test('英文枚举和别名直接透传', () => {
  const q = normalizeQuery({
    companions: ['senior', 'kid', 'adult'],
    facilityNeeds: ['nursery', 'wheelchair', 'metro'],
    weather: ['rainy'],
  });
  assert.deepEqual(q.companions, ['elderly', 'child', 'adult']);
  assert.deepEqual(q.facilityNeeds, ['baby_room', 'wheelchair', 'metro']);
  assert.deepEqual(q.weather, ['rain']);
});

test('设施标签映射为英文枚举并去掉重复项', () => {
  const q = normalizeQuery({
    facilityNeeds: ['母婴室', '无障碍', '亲子餐厅', '地铁直达', '轮椅租借', '母婴', '轮椅通道'],
  });
  assert.deepEqual(q.facilityNeeds, [
    'baby_room',
    'accessible',
    'family_restaurant',
    'metro',
    'wheelchair',
  ]);
  assert.deepEqual(q.facilityLabels, ['母婴室', '无障碍', '亲子餐厅', '地铁直达', '轮椅租借']);
});

test('兼容 facilities / facility 等别名字段', () => {
  assert.deepEqual(normalizeQuery({ facility: ['母婴室'] }).facilityNeeds, ['baby_room']);
  assert.deepEqual(normalizeQuery({ facilities: ['无障碍'] }).facilityNeeds, ['accessible']);
});

test('天气中文标签映射为 rain / sunny / cloudy 并去重', () => {
  const q = normalizeQuery({ weather: ['雨天', '下雨', '小雨', '晴', '阴'] });
  assert.deepEqual(q.weather, ['rain', 'sunny', 'cloudy']);
  assert.deepEqual(q.weatherLabels, ['雨天', '晴天', '阴天']);
  assert.deepEqual(normalizeQuery({ weathers: ['晴天'] }).weather, ['sunny']);
});

test('步行强度统一成 低 / 中 / 高', () => {
  assert.equal(normalizeQuery({ walkingLevel: '轻松' }).walkingLevel, '低');
  assert.equal(normalizeQuery({ walkingLevel: 'low' }).walkingLevel, '低');
  assert.equal(normalizeQuery({ walkingLevel: 'medium' }).walkingLevel, '中');
  assert.equal(normalizeQuery({ walkingLevel: '适中' }).walkingLevel, '中');
  assert.equal(normalizeQuery({ walkingLevel: '高强度' }).walkingLevel, '高');
  assert.equal(normalizeQuery({ walkingLevel: '不限' }).walkingLevel, '高');
  assert.equal(normalizeQuery({ walkingLevel: '超低' }).walkingLevel, '');
  assert.equal(normalizeQuery({ walk: '低' }).walkingLevel, '低');
});

test('天数被夹在 1~7 之间，非法值回落到 2', () => {
  assert.equal(normalizeQuery({ days: '3' }).days, 3);
  assert.equal(normalizeQuery({ days: 0 }).days, 1);
  assert.equal(normalizeQuery({ days: -5 }).days, 1);
  assert.equal(normalizeQuery({ days: 99 }).days, 7);
  assert.equal(normalizeQuery({ days: 'abc' }).days, 2);
  assert.equal(normalizeQuery({}).days, 2);
});

test('城市去首尾空格，notes 兜底为 extraInput', () => {
  const q = normalizeQuery({ city: '  杭州  ', notes: '  带婴儿车，希望少走路  ' });
  assert.equal(q.city, '杭州');
  assert.equal(q.extraInput, '带婴儿车，希望少走路');
});

test('extraInput 优先于 notes，空值不报错', () => {
  assert.equal(normalizeQuery({ extraInput: '主字段', notes: '备用字段' }).extraInput, '主字段');
  const empty = normalizeQuery({});
  assert.equal(empty.city, '');
  assert.equal(empty.extraInput, '');
  assert.equal(empty.companions.length, 0);
});

test('未知取值被丢弃，不会进入枚举数组', () => {
  const q = normalizeQuery({ companions: ['外星人', '老人', ' '], facilityNeeds: ['停机坪'] });
  assert.deepEqual(q.companions, ['elderly']);
  assert.deepEqual(q.facilityNeeds, []);
});

test('summary 直接给出前端可用的中文摘要', () => {
  const q = normalizeQuery({
    city: '杭州',
    days: 2,
    companions: ['老人', '小孩'],
    facilityNeeds: ['母婴室', '无障碍'],
    walkingLevel: '低',
    weather: ['雨天'],
  });
  assert.deepEqual(q.summary, {
    city: '杭州',
    days: 2,
    companions: ['老人', '小孩'],
    facilities: ['母婴室', '无障碍'],
    walkingLevel: '低',
    weather: ['雨天'],
  });
  assert.deepEqual(normalizeQuery({}).summary, {
    city: '目的地',
    days: 2,
    companions: [],
    facilities: [],
    walkingLevel: '',
    weather: [],
  });
});
