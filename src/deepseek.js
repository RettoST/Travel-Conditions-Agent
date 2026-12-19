import OpenAI from 'openai';
import 'dotenv/config';

export const MODEL = process.env.DEEPSEEK_MODEL || 'deepseek-flash';

// deepseek-flash 默认是「思考模式」：先默默推理几千 token 才输出正文，
// 实测一次杭州两日行程首字要等 23~25 秒（reasoning_tokens ≈ 5500），
// 而真正可见的正文只有 ~1100 字、不到 2 秒就吐完。
// 行程规划是「照片段排程」的约束写作，不需要长链推理；
// reasoning_effort=none 后首字 0.2 秒、整体 2 秒级，引用数和结构都正常。
// 如需恢复深度思考，设置环境变量 DEEPSEEK_REASONING=low|medium|high 即可。
const REASONING = process.env.DEEPSEEK_REASONING ?? (MODEL === 'deepseek-flash' ? 'none' : '');

// 没有密钥时不要在这里抛错：否则整个进程起不来，部署到云端只会看到
// 「无法访问」，连 /api/health 都进不去，排查成本极高。
const API_KEY = process.env.DEEPSEEK_API_KEY;
const client = API_KEY
  ? new OpenAI({
      apiKey: API_KEY,
      baseURL: process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com',
    })
  : null;

export async function chatOnce(messages, { stream = false, signal } = {}) {
  if (!client) {
    throw new Error('DEEPSEEK_API_KEY 未配置，请检查环境变量');
  }

  const payload = {
    model: MODEL,
    messages,
    stream,
    temperature: 0.7,
  };
  if (REASONING) payload.reasoning_effort = REASONING;

  return client.chat.completions.create(payload, { signal });
}
