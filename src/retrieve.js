import { loadChunks } from './store.js';
import { normalizeQuery } from './normalize.js';

export function retrieve(rawQuery, limit = 8) {
  const all = loadChunks();
  const q = normalizeQuery(rawQuery);

  const scored = all
    .map((c) => ({ ...c, score: scoreChunk(c, q) }))
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  return scored;
}

function scoreChunk(chunk, q) {
  let score = 0;
  const text = (chunk.content || '').toLowerCase();

  // 城市匹配：硬过滤（不匹配直接 0 分，避免跨城市推荐）
  if (q.city) {
    const city = q.city.toLowerCase();
    const cityMatch =
      (chunk.city || '').toLowerCase().includes(city) || text.includes(city);
    if (!cityMatch) return 0;
    score += 5;
  }

  // 补充说明里的关键词命中正文，给一点额外权重
  if (q.extraInput) {
    for (const kw of extractKeywords(q.extraInput)) {
      if (text.includes(kw)) score += 0.5;
    }
  }

  // 步行强度：要求低时，标注越低越靠前，标注越高越靠后
  if (q.walkingLevel === '低') {
    if (chunk.walkingLevel === '低') score += 3;
    if (chunk.walkingLevel === '中') score -= 0.5;
    if (chunk.walkingLevel === '高') score -= 2;
  } else if (q.walkingLevel === '中') {
    if (chunk.walkingLevel === '低' || chunk.walkingLevel === '中') score += 1;
    if (chunk.walkingLevel === '高') score -= 1;
  }

  // 设施需求
  if (q.facilityNeeds.includes('baby_room') && chunk.babyFacility === '有') score += 2;
  if (q.facilityNeeds.includes('accessible') && chunk.accessibility === '有') score += 2;

  // 雨天条件（天气字段或补充说明里提到雨）
  const rainy =
    q.weather.includes('rain') || q.weather.includes('cloudy') || /雨/.test(q.extraInput);
  if (rainy && chunk.rainyBackup && chunk.rainyBackup !== '未覆盖') score += 2;

  // 同行人员：命中一个加 2 分
  for (const tag of q.companions) {
    if (Array.isArray(chunk.suitableCrowd) && chunk.suitableCrowd.includes(tag)) score += 2;
  }

  // 兜底：至少有一个正向得分才保留
  return score > 0 ? score : 0;
}

function extractKeywords(text) {
  // 极简关键词切分：英文按单词，中文按 2 字滑窗，够 MVP 用
  const words = String(text)
    .toLowerCase()
    .split(/[^a-z0-9\u4e00-\u9fa5]+/)
    .filter(Boolean);
  const out = new Set();
  for (const word of words) {
    if (/^[a-z0-9]+$/.test(word)) {
      if (word.length >= 3) out.add(word);
      continue;
    }
    if (word.length <= 3) {
      out.add(word);
      continue;
    }
    for (let i = 0; i + 2 <= word.length; i += 2) out.add(word.slice(i, i + 2));
  }
  return [...out].slice(0, 12);
}
