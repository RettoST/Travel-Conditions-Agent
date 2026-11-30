import OpenAI from 'openai';
import 'dotenv/config';

export const MODEL = process.env.DEEPSEEK_MODEL || 'deepseek-flash';

const client = new OpenAI({
  apiKey: process.env.DEEPSEEK_API_KEY,
  baseURL: process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com',
});

export async function chatOnce(messages, { stream = false, signal } = {}) {
  return client.chat.completions.create(
    {
      model: MODEL,
      messages,
      stream,
      temperature: 0.7,
    },
    { signal }
  );
}
