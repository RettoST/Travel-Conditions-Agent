import express from 'express';
import cors from 'cors';
import 'dotenv/config';
import { chatOnce, MODEL } from './deepseek.js';
import { chunkText, extractBasicFields } from './preprocess.js';
import { saveRawGuide, saveChunks, loadChunks, listGuidesWithCounts, getAdminStats } from './store.js';
import { retrieve } from './retrieve.js';
import { buildMessages } from './prompt.js';
import { normalizeQuery } from './normalize.js';

const app = express();
app.use(cors());
app.use(express.json({ limit: '2mb' }));
// 根路径直接进首页。否则打开域名只会命中 public/index.html（旧调试页）
// 或直接 404 "Cannot GET /"，部署到 FC 后很容易被误判成服务没起来。
app.get('/', (req, res) => res.redirect('/home.html'));

// 先托管 public（含旧的调试页），再托管高保真原型，
// 这样 home.html / result.html 与 API 同源，SSE 不受 file:// 与跨域限制。
app.use(express.static('public'));
app.use(express.static('web'));

// 后台「调用日志」用的内存环形缓冲：只记本次进程内真实发生过的调用，
// 不落盘、不伪造历史，重启后从空开始。
const callLogs = [];
const MAX_LOGS = 60;

function recordCall(entry) {
  callLogs.unshift({ ...entry, at: new Date().toISOString() });
  if (callLogs.length > MAX_LOGS) callLogs.length = MAX_LOGS;
}

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    model: MODEL,
    deepseek: process.env.DEEPSEEK_API_KEY ? 'configured' : 'missing',
    chunks: loadChunks().length,
  });
});

// 非流式接口（调试用）
app.post('/api/chat', async (req, res) => {
  try {
    const { messages } = req.body;
    if (!Array.isArray(messages) || messages.length === 0) {
      return res.status(400).json({ error: 'messages required' });
    }
    const completion = await chatOnce(messages, { stream: false });
    res.json({ content: completion.choices[0].message.content });
  } catch (err) {
    console.error('[chat error]', err.message);
    res.status(500).json({ error: 'Agent 调用失败' });
  }
});

// SSE 流式接口
app.post('/api/query/stream', async (req, res) => {
  const query = normalizeQuery(req.body || {});
  const startedAt = Date.now();

  // 后台日志：把这次调用真实地记下来，状态在后面各分支回填
  const logEntry = {
    city: query.city || '（未填）',
    days: query.days,
    companions: query.companionLabels,
    walkingLevel: query.walkingLevel || '不限',
    retrieved: 0,
    durationMs: 0,
    status: 'running',
  };

  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders?.();

  let closed = false;
  const send = (event, data) => {
    if (closed) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  const keepAlive = setInterval(() => {
    if (!closed) res.write(': keep-alive\n\n');
  }, 15000);

  const abort = new AbortController();
  // 必须监听 res 而不是 req：Node 在请求体读完后就会触发 req 的 close，
  // 挂在那上面会把上游模型请求误杀，表现为只发出 meta 就没有内容。
  res.on('close', () => {
    if (res.writableEnded) return;
    closed = true;
    clearInterval(keepAlive);
    abort.abort();
  });

  try {
    if (!query.city) {
      send('error', { type: 'invalid_query', message: '请先填写目的地城市' });
      recordCall({ ...logEntry, status: 'invalid', durationMs: Date.now() - startedAt });
      return;
    }

    const chunks = retrieve(query, 8);

    // 检索为空：不调用 Agent，直接返回提示（对应 FR-FALLBACK-02）
    if (chunks.length === 0) {
      send('error', {
        type: 'no_result',
        message: '当前攻略库未覆盖该城市或条件组合，请更换城市或放宽条件',
        city: query.city,
      });
      recordCall({ ...logEntry, status: 'no_result', durationMs: Date.now() - startedAt });
      return;
    }

    send('meta', {
      model: MODEL,
      retrievedChunks: chunks.length,
      chunkIds: chunks.map((c) => c.chunkId),
      query: query.summary,
      chunkBrief: chunks.map((c, i) => ({
        index: i + 1,
        chunkId: c.chunkId,
        location: c.location,
        source: c.source,
        walkingLevel: c.walkingLevel,
        score: Number(c.score?.toFixed?.(1) ?? c.score),
      })),
    });

    const messages = buildMessages(query, chunks);
    logEntry.retrieved = chunks.length;
    const stream = await chatOnce(messages, { stream: true, signal: abort.signal });

    for await (const chunk of stream) {
      const delta = chunk.choices?.[0]?.delta?.content;
      if (delta) send('chunk', { text: delta });
    }

    send('done', { status: 'ok', retrievedChunks: chunks.length });
    recordCall({ ...logEntry, status: 'completed', durationMs: Date.now() - startedAt });
  } catch (err) {
    if (err.name === 'AbortError' || closed) {
      console.log('[query stream] client aborted');
      recordCall({ ...logEntry, status: 'aborted', durationMs: Date.now() - startedAt });
    } else {
      console.error('[query stream error]', err.message);
      send('error', { type: 'agent_error', message: '生成失败，请重试' });
      recordCall({ ...logEntry, status: 'error', durationMs: Date.now() - startedAt });
    }
  } finally {
    clearInterval(keepAlive);
    if (!res.writableEnded) res.end();
  }
});

// 导入攻略长文本并自动预处理
app.post('/api/admin/import', async (req, res) => {
  try {
    const { title, city, source, sourceUrl, publishedAt, rawText } = req.body || {};
    if (!rawText || rawText.length < 50) {
      return res.status(400).json({ error: 'rawText 太短，至少 50 字符' });
    }

    const guide = saveRawGuide({
      title: title || '未命名攻略',
      city: city || '未知',
      source: source || '来源待补充',
      sourceUrl,
      publishedAt,
      rawText,
    });

    const chunks = chunkText(rawText).map((c) => {
      const base = extractBasicFields(c);
      // 出处标注：文章标题 + 发布日期 + 原文偏移，配合 sourceUrl 可一键回到原文。
      const ref = [
        `《${guide.title}》`,
        guide.publishedAt,
        `原文偏移 ${c.offset}`,
      ].filter(Boolean).join(' · ');
      return {
        ...base,
        sourceRef: ref,
        textId: guide.textId,
        city: guide.city,
        source: guide.source,
        sourceUrl: guide.sourceUrl,
        publishedAt: guide.publishedAt,
      };
    });

    const total = saveChunks(chunks);

    res.json({
      textId: guide.textId,
      imported: chunks.length,
      totalChunks: total,
      sourceUrl: guide.sourceUrl,
    });
  } catch (err) {
    console.error('[import error]', err.message);
    res.status(500).json({ error: '导入失败' });
  }
});

// 攻略列表（元数据 + 片段数 + 预处理状态，全部由文件现算）
app.get('/api/admin/guides', (req, res) => {
  try {
    res.json({ guides: listGuidesWithCounts() });
  } catch (err) {
    console.error('[list guides error]', err.message);
    res.status(500).json({ error: '读取失败' });
  }
});

// 后台概览统计
app.get('/api/admin/stats', (req, res) => {
  try {
    res.json(getAdminStats());
  } catch (err) {
    console.error('[admin stats error]', err.message);
    res.status(500).json({ error: '读取失败' });
  }
});

// 调用日志（仅本次进程内的真实调用）
app.get('/api/admin/logs', (req, res) => {
  res.json({ total: callLogs.length, items: callLogs });
});

// 查看结构化片段（分页）
app.get('/api/admin/chunks', (req, res) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const size = Math.min(50, Math.max(1, Number(req.query.size) || 10));
    const all = loadChunks();
    const start = (page - 1) * size;
    res.json({
      total: all.length,
      page,
      size,
      items: all.slice(start, start + size),
    });
  } catch (err) {
    console.error('[list chunks error]', err.message);
    res.status(500).json({ error: '读取失败' });
  }
});

// 按 chunkId 查询单个片段，供前端出处浮层使用
app.get('/api/chunks/:chunkId', (req, res) => {
  try {
    const all = loadChunks();
    const chunk = all.find((c) => c.chunkId === req.params.chunkId);
    if (!chunk) {
      return res.status(404).json({ error: '出处暂不可用' });
    }
    res.json(chunk);
  } catch (err) {
    console.error('[get chunk error]', err.message);
    res.status(500).json({ error: '读取失败' });
  }
});

const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`http://localhost:${port}`));
