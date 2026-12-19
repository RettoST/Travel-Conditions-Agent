/**
 * 把 seed/real-guides.json 里的真实旅游文本（官网/本地宝原文摘录）导入攻略库。
 *
 * 与 /api/admin/import 的区别：
 *  - 保留真实出处：source（发布机构）、sourceUrl（原文链接）、publishedAt（发布日期）、
 *    逐片段 sourceRef（文章名 + 条款/章节 + 日期）；
 *  - 人工复核的结构化标签（步行强度 / 母婴 / 无障碍 / 适合人群 / 雨天备选）直接写入，
 *    不再依赖正则猜测。
 *
 * 用法：node seed/import-real-guides.mjs
 * 幂等：按 title + sourceUrl 判断，已导入的攻略会跳过。
 */
import fs from 'node:fs';
import { saveRawGuide, saveChunks, listGuides } from '../src/store.js';
import { chunkText } from '../src/preprocess.js';

const dataUrl = new URL('./real-guides.json', import.meta.url);
const guides = JSON.parse(fs.readFileSync(dataUrl, 'utf-8'));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const existing = listGuides();

let importedGuides = 0;
let importedChunks = 0;

for (const g of guides) {
  const dup = existing.some((x) => x.title === g.title && (x.sourceUrl || '') === (g.sourceUrl || ''));
  if (dup) {
    console.log(`[skip] 已存在：《${g.title}》`);
    continue;
  }

  // 每个片段：地点作为小标题 + 原文摘录，段落之间空行，保证 chunkText 一段一片。
  const rawText = g.chunks
    .map((c) => `${c.location}\n${c.text}`)
    .join('\n\n');

  const guide = saveRawGuide({
    title: g.title,
    city: g.city,
    source: g.source,
    sourceUrl: g.sourceUrl,
    publishedAt: g.publishedAt,
    rawText,
  });

  const baseChunks = chunkText(rawText);
  if (baseChunks.length !== g.chunks.length) {
    throw new Error(
      `《${g.title}》切分结果(${baseChunks.length})与标注数(${g.chunks.length})不一致，请检查段落里是否有多余空行`
    );
  }

  const chunks = baseChunks.map((base, i) => {
    const cur = g.chunks[i];
    return {
      ...base,
      textId: guide.textId,
      city: guide.city,
      source: guide.source,
      sourceUrl: guide.sourceUrl,
      publishedAt: guide.publishedAt,
      location: cur.location,
      suitableCrowd: cur.suitableCrowd || ['adult'],
      walkingLevel: cur.walkingLevel || '中',
      babyFacility: cur.babyFacility || '未知',
      accessibility: cur.accessibility || '未知',
      rainyBackup: cur.rainyBackup || '未覆盖',
      sourceRef: cur.sourceRef || `《${guide.title}》${guide.publishedAt ? ' · ' + guide.publishedAt : ''}`,
      reviewFlag: true, // 人工对照原文复核过
    };
  });

  saveChunks(chunks);
  importedGuides += 1;
  importedChunks += chunks.length;
  console.log(`[ok]   《${g.title}》 ${g.city} · ${chunks.length} 条片段 · ${g.sourceUrl}`);
  await sleep(5); // 避免相邻攻略拿到相同的 Date.now() 前缀
}

console.log(`\n完成：新增 ${importedGuides} 篇攻略 / ${importedChunks} 条片段`);
console.log('可用 npm run stats 或 /api/admin/stats 查看最新的攻略库统计。');
