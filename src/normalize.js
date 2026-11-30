// 条件字段归一化：前端表单用的是中文标签，检索与打分用的是英文枚举。
// 这里统一收口，任何客户端（网页、小程序、curl 调试）传中文或英文都能被正确理解。

const COMPANION_MAP = {
  老人: 'elderly',
  老年: 'elderly',
  长辈: 'elderly',
  elderly: 'elderly',
  senior: 'elderly',
  小孩: 'child',
  孩子: 'child',
  儿童: 'child',
  宝宝: 'child',
  child: 'child',
  kid: 'child',
  成人: 'adult',
  成年人: 'adult',
  大人: 'adult',
  adult: 'adult',
  宠物: 'pet',
  狗: 'pet',
  pet: 'pet',
};

const FACILITY_MAP = {
  母婴室: 'baby_room',
  母婴: 'baby_room',
  baby_room: 'baby_room',
  nursery: 'baby_room',
  无障碍: 'accessible',
  无障碍设施: 'accessible',
  轮椅通道: 'accessible',
  accessible: 'accessible',
  亲子餐厅: 'family_restaurant',
  儿童餐: 'family_restaurant',
  family_restaurant: 'family_restaurant',
  地铁直达: 'metro',
  地铁: 'metro',
  metro: 'metro',
  轮椅租借: 'wheelchair',
  轮椅: 'wheelchair',
  wheelchair: 'wheelchair',
};

const WALK_MAP = {
  低: '低',
  低强度: '低',
  轻松: '低',
  low: '低',
  中: '中',
  中强度: '中',
  适中: '中',
  medium: '中',
  mid: '中',
  高: '高',
  高强度: '高',
  不限: '高',
  high: '高',
};

const WEATHER_MAP = {
  雨: 'rain',
  雨天: 'rain',
  下雨: 'rain',
  小雨: 'rain',
  中雨: 'rain',
  大雨: 'rain',
  rain: 'rain',
  rainy: 'rain',
  晴: 'sunny',
  晴天: 'sunny',
  sunny: 'sunny',
  阴: 'cloudy',
  多云: 'cloudy',
  cloudy: 'cloudy',
};

export const COMPANION_LABEL = {
  elderly: '老人',
  child: '小孩',
  adult: '成人',
  pet: '宠物',
};

export const FACILITY_LABEL = {
  baby_room: '母婴室',
  accessible: '无障碍',
  family_restaurant: '亲子餐厅',
  metro: '地铁直达',
  wheelchair: '轮椅租借',
};

export const WEATHER_LABEL = {
  rain: '雨天',
  sunny: '晴天',
  cloudy: '阴天',
};

function toList(value) {
  if (value == null) return [];
  if (Array.isArray(value)) return value;
  // 兼容 "老人、小孩" / "老人,小孩" / "老人 小孩" 这类手写输入
  return String(value).split(/[,，、/|\s]+/);
}

function mapList(value, dict) {
  const out = [];
  for (const raw of toList(value)) {
    const key = String(raw).trim();
    if (!key) continue;
    const hit = dict[key] || dict[key.toLowerCase()];
    if (hit && !out.includes(hit)) out.push(hit);
  }
  return out;
}

function clampInt(value, min, max, fallback) {
  const num = Number.parseInt(value, 10);
  if (Number.isNaN(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

/**
 * 把任意来源的请求体整理成检索/提示词可直接使用的结构。
 * 同时给出中文 labels，避免前端为了展示再反查映射表。
 */
export function normalizeQuery(raw = {}) {
  const city = String(raw.city ?? '').trim();
  const days = clampInt(raw.days, 1, 7, 2);

  const companions = mapList(raw.companions ?? raw.companion, COMPANION_MAP);
  const facilityNeeds = mapList(
    raw.facilityNeeds ?? raw.facilities ?? raw.facility,
    FACILITY_MAP
  );
  const weather = mapList(raw.weather ?? raw.weathers, WEATHER_MAP).filter(
    (w, i, arr) => arr.indexOf(w) === i
  );

  let walkingLevel = '';
  const rawWalk = String(raw.walkingLevel ?? raw.walk ?? '').trim();
  if (rawWalk) walkingLevel = WALK_MAP[rawWalk] || WALK_MAP[rawWalk.toLowerCase()] || '';

  return {
    city,
    days,
    companions,
    companionLabels: companions.map((c) => COMPANION_LABEL[c] || c),
    facilityNeeds,
    facilityLabels: facilityNeeds.map((f) => FACILITY_LABEL[f] || f),
    walkingLevel,
    weather,
    weatherLabels: weather.map((w) => WEATHER_LABEL[w] || w),
    // 前端字段叫 notes，提示词里叫 extraInput，这里两个都接
    extraInput: String(raw.extraInput ?? raw.notes ?? '').trim(),
    // 供前端顶部摘要直接使用
    summary: {
      city: city || '目的地',
      days,
      companions: companions.map((c) => COMPANION_LABEL[c] || c),
      facilities: facilityNeeds.map((f) => FACILITY_LABEL[f] || f),
      walkingLevel,
      weather: weather.map((w) => WEATHER_LABEL[w] || w),
    },
  };
}
