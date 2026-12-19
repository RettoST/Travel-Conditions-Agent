import { normalizeQuery } from './normalize.js';

export function buildMessages(rawQuery, chunks) {
  const q = normalizeQuery(rawQuery);

  const context = chunks
    .map((c, i) => {
      const tags = [
        `步行${c.walkingLevel || '未知'}`,
        `母婴${c.babyFacility || '未知'}`,
        `无障碍${c.accessibility || '未知'}`,
        `雨天备选：${c.rainyBackup && c.rainyBackup !== '未覆盖' ? c.rainyBackup : '未覆盖'}`,
        `适合人群：${c.suitableCrowd?.length ? c.suitableCrowd.join('/') : '未标注'}`,
      ].join('；');
      return `[片段${i + 1}] 地点：${c.location || '未知'}\n${c.content}\n标签：${tags}\n出处：${c.sourceRef || '未标注'}（${c.source || '来源待补充'}）`;
    })
    .join('\n\n');

  const system = `你是旅游行程规划助手。你只能基于用户提供的攻略片段生成行程，不得编造片段之外的地点、设施、价格或开放时间。

输出必须严格使用下面三部分，用【】标题分隔，不要使用 Markdown 表格：

【分时段行程】
Day 1 · 一句话概括当天主题
- 上午 09:00 地点名称 [片段N]：这条安排的依据，300 字以内
- 下午 14:00 地点名称 [片段N]：同上
- 晚上 18:30 地点名称 [片段N]：同上
Day 2 · 一句话概括当天主题
- 上午 09:00 ……

【雨天备选】
- 地点名称 [片段N]：为什么适合雨天，室内/遮雨/电梯等要点

【出处与标签】
- [片段N] 地点：步行强度 · 母婴设施 · 无障碍情况

规则：
1. 每个时段单独一行，以「- 上午/下午/晚上 HH:MM」开头，便于前端按行渲染；
2. 每条安排结尾必须带 [片段N] 标注，N 只能是下面片段列表中真实存在的编号；
3. 片段未覆盖的信息，写「未覆盖」，不要推测；
4. 主推荐地点必须来自片段，不得引入片段外的地点；
5. 雨天备选如果片段中无相关信息，明确写「现有攻略未覆盖该场景的雨天备选」。`;

  const user = `用户条件：
城市：${q.city || '未指定'}
天数：${q.days}
同行人员：${q.companionLabels.join('、') || '未指定'}
天气：${q.weatherLabels.join('、') || '未指定'}
步行强度上限：${q.walkingLevel || '未指定'}
设施需求：${q.facilityLabels.join('、') || '未指定'}
补充说明：${q.extraInput || '无'}

检索到的攻略片段：
${context || '（无匹配片段）'}`;

  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
}
