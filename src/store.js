import fs from 'fs';
import path from 'path';

const DATA_DIR = path.resolve('data');
const CHUNKS_FILE = path.join(DATA_DIR, 'chunks.json');
const RAW_DIR = path.join(DATA_DIR, 'raw');

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(RAW_DIR)) fs.mkdirSync(RAW_DIR, { recursive: true });
}

export function saveRawGuide({ title, city, source, sourceUrl, publishedAt, rawText }) {
  ensureDir();
  const textId = `guide_${Date.now()}`;
  const filePath = path.join(RAW_DIR, `${textId}.json`);
  const record = {
    textId,
    title,
    city,
    source,
    // 真实出处：原文链接与发布日期，供出处浮层展示「查看原文」。
    sourceUrl: String(sourceUrl || '').trim(),
    publishedAt: String(publishedAt || '').trim(),
    rawText,
    importTime: new Date().toISOString(),
  };
  fs.writeFileSync(filePath, JSON.stringify(record, null, 2), 'utf-8');
  return record;
}

export function saveChunks(chunks) {
  ensureDir();
  const existing = loadChunks();
  const merged = [...existing, ...chunks];
  fs.writeFileSync(CHUNKS_FILE, JSON.stringify(merged, null, 2), 'utf-8');
  return merged.length;
}

export function loadChunks() {
  ensureDir();
  if (!fs.existsSync(CHUNKS_FILE)) return [];
  return JSON.parse(fs.readFileSync(CHUNKS_FILE, 'utf-8'));
}

export function listGuides() {
  ensureDir();
  const files = fs.readdirSync(RAW_DIR).filter((f) => f.endsWith('.json'));
  return files.map((f) => {
    const { rawText, ...meta } = JSON.parse(fs.readFileSync(path.join(RAW_DIR, f), 'utf-8'));
    return meta;
  });
}

/**
 * 攻略列表 + 片段计数 + 预处理状态。
 * 状态判定不靠额外字段：有片段即成功，切不出片段即待复核。
 */
export function listGuidesWithCounts() {
  const chunks = loadChunks();
  const countByText = new Map();
  for (const c of chunks) {
    if (!c.textId) continue;
    countByText.set(c.textId, (countByText.get(c.textId) || 0) + 1);
  }

  return listGuides()
    .map((g) => {
      const chunkCount = countByText.get(g.textId) || 0;
      return { ...g, chunkCount, status: chunkCount > 0 ? 'success' : 'failed' };
    })
    .sort((a, b) => String(b.importTime || '').localeCompare(String(a.importTime || '')));
}

/** 后台概览用的真实统计，全部由文件现算，不落假数据 */
export function getAdminStats() {
  const guides = listGuidesWithCounts();
  const chunks = loadChunks();
  const cities = [...new Set(guides.map((g) => g.city).filter(Boolean))].sort();
  const success = guides.filter((g) => g.status === 'success').length;
  const failed = guides.length - success;

  return {
    guides: {
      total: guides.length,
      success,
      failed,
      cities: cities.length,
      successRate: guides.length ? Math.round((success / guides.length) * 1000) / 10 : 0,
    },
    chunks: {
      total: chunks.length,
      reviewed: chunks.filter((c) => c.reviewFlag).length,
      avgPerGuide: guides.length ? Math.round((chunks.length / guides.length) * 10) / 10 : 0,
    },
    cities,
    storage: 'data/chunks.json',
    latestImportTime: guides.length ? guides[0].importTime : null,
    updatedAt: new Date().toISOString(),
  };
}