// 本地数据服务：零 npm 依赖，只用 Node 自带模块。
// - GET  /api/state  读取本地 data.json（首次运行返回 null，由前端写入种子数据）
// - PUT  /api/state  原子写入整个工作区状态
// - POST /api/parse  从链接抓取标题/作者/发布时间/互动指标（能抓到的平台才抓）
// - 其余路径在 dist 存在时按静态文件返回
import http from 'node:http';
import { createReadStream, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import os from 'node:os';
import dns from 'node:dns/promises';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(here, '..');
const distRoot = path.join(webRoot, 'dist');
const dataFile = path.join(here, 'data.json');

// 结构银行与打分（读 crawler 的 SQLite，只读）
const stats = await import('./stats.mjs');
const profile = await import('./profile.mjs');
const statsDbOk = () => stats.dbAvailable();

// 数据目录解析（支持搬到别的盘）
const { tokenPath: resolveTokenPath, dataRoot } = await import('./datadir.mjs');

// 方法卡：从拆解报告归纳出的可复用方法
const methodCards = await import('./method-cards.mjs');
const methodEnrich = await import('./method-card-enrich.mjs');

// 按方法生成脚本
const generator = await import('./generate.mjs');

// 一句话入口的模型能力（选题 / 相似爆款检索词 / 目标账号）
const ai = await import('./ai.mjs');

// 热点事件（AIHOT 公开只读接口）：首页「热点新闻」的数据源
const hotEvents = await import('./hot-events.mjs');

// 内置 MCP Server 的工具清单（设置页展示 + mcp/content-hub.mjs 复用）
const mcpTools = await import('./mcp-tools.mjs');

// 反馈标注
const feedback = await import('./feedback.mjs');

// 生成结果存档
const generations = await import('./generations.mjs');

// crawler 服务（Fastify）的访问令牌：由它自己写在数据目录里。
// 只在服务端读，不下发浏览器。数据目录支持搬到别的盘（见 datadir.mjs）。
function readHubToken() {
  try {
    const p = resolveTokenPath();
    if (!existsSync(p)) return null;
    const j = JSON.parse(readFileSync(p, 'utf8'));
    return j.token || null;
  } catch {
    return null;
  }
}
const PORT = Number(process.env.PORT || 8787);
const MAX_BODY = 4 * 1024 * 1024;

// 默认只监听本机。这个服务没有任何登录态，绑 0.0.0.0 等于把作品库、脚本和生成额度公开出去。
// 确实要给别人访问时设 HOST=0.0.0.0，非本机请求必须带启动时打印的 token
// （token 存在数据目录 config/api-token.txt，首次启动自动生成）。
const HOST = process.env.HOST || '127.0.0.1';

function loadApiToken() {
  const file = path.join(dataRoot(), 'config', 'api-token.txt');
  try {
    const saved = readFileSync(file, 'utf8').trim();
    if (saved) return saved;
  } catch {
    // 首次运行还没有这个文件
  }
  const token = randomBytes(24).toString('hex');
  try {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, token, 'utf8');
  } catch {
    // 写不进去就用这次的临时 token，本次运行仍然有效
  }
  return token;
}
const LOCAL_TOKEN = loadApiToken();

function isLoopback(req) {
  const ip = String(req.socket.remoteAddress || '');
  return ip === '::1' || ip === '127.0.0.1' || ip === '::ffff:127.0.0.1';
}

const UA_DESKTOP = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const UA_MOBILE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const EMPTY_METRICS = { views: 0, likes: 0, comments: 0, shares: 0 };

function sendJson(res, status, payload) {
  const body = payload === null ? '' : JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(new Error('请求体过大'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function readState() {
  try {
    const parsed = JSON.parse(readFileSync(dataFile, 'utf8'));
    return parsed?.state ?? null;
  } catch {
    return null;
  }
}

function writeState(state) {
  const tmp = `${dataFile}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify({ state, updatedAt: new Date().toISOString() }, null, 2), 'utf8');
  renameSync(tmp, dataFile);
}

/* ---------------- 抓取 ---------------- */

function decodeEntities(value) {
  return String(value)
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

function readMeta(html) {
  const map = {};
  for (const tag of html.match(/<meta\b[^>]*>/gi) || []) {
    const key = /(?:property|name)\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1];
    const content = /content\s*=\s*"([^"]*)"|content\s*=\s*'([^']*)'/i.exec(tag);
    const value = content ? (content[1] ?? content[2]) : '';
    if (key && value && !map[key.toLowerCase()]) map[key.toLowerCase()] = decodeEntities(value).trim();
  }
  return map;
}

function extractTitleTag(html) {
  const raw = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1];
  return raw ? decodeEntities(raw).trim() : '';
}

function cleanTitle(value) {
  return String(value)
    .replace(/\s*[-_|–—]\s*(哔哩哔哩[^-_|–—]*|bilibili[^-_|–—]*|抖音[^-_|–—]*|小红书[^-_|–—]*|微信公众号[^-_|–—]*)$/i, '')
    .replace(/^["'“”]+|["'“”]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
}

function toDate(value) {
  if (!value) return '';
  const text = String(value).trim();
  if (/^\d{10}$/.test(text)) return new Date(Number(text) * 1000).toISOString().slice(0, 10);
  if (/^\d{13}$/.test(text)) return new Date(Number(text)).toISOString().slice(0, 10);
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(text);
  if (match) return match[1];
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
}

function platformOf(value) {
  try {
    const host = new URL(value).hostname.replace(/^www\./i, '').toLowerCase();
    if (host.endsWith('douyin.com') || host.endsWith('iesdouyin.com')) return '抖音';
    if (host.endsWith('xiaohongshu.com') || host.endsWith('xhslink.com')) return '小红书';
    if (host.endsWith('bilibili.com') || host.endsWith('b23.tv')) return 'B站';
    if (host.endsWith('weixin.qq.com')) return '公众号';
    return '网页';
  } catch {
    return '网页';
  }
}

function isPrivateAddress(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    return ip === '::1' || /^f[cd]/i.test(ip) || /^fe80:/i.test(ip);
  }
  return false;
}

async function assertPublicUrl(raw) {
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('链接格式不正确');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('只支持 http/https 链接');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (!host) throw new Error('链接缺少域名');
  if (net.isIP(host)) {
    if (isPrivateAddress(host)) throw new Error('不允许访问内网地址');
    return url;
  }
  if (/^(localhost|.*\.local|.*\.internal)$/i.test(host)) throw new Error('不允许访问本机或内网地址');
  const records = await Promise.race([
    dns.lookup(host, { all: true, verbatim: true }),
    new Promise((_, reject) => setTimeout(() => reject(new Error('域名解析超时')), 4000)),
  ]);
  if (!records.length) throw new Error('域名解析失败');
  if (records.some((record) => isPrivateAddress(record.address))) throw new Error('不允许访问内网地址');
  return url;
}

async function fetchText(url, { ua = UA_DESKTOP, headers = {}, timeout = 9000, maxBytes = 1_500_000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(url, {
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': ua,
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
        Accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
        ...headers,
      },
    });
    const type = response.headers.get('content-type') || '';
    let text = '';
    if (/text\/html|text\/plain|xhtml/i.test(type) && response.body) {
      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let total = 0;
      while (total < maxBytes) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        text += decoder.decode(value, { stream: true });
      }
      text += decoder.decode();
      reader.cancel().catch(() => {});
    }
    return { status: response.status, finalUrl: response.url || url, text, type };
  } finally {
    clearTimeout(timer);
  }
}

async function parseBilibili(rawUrl) {
  const result = {
    ok: true,
    url: rawUrl,
    platform: 'B站',
    title: '',
    author: '',
    publishedAt: '',
    metrics: { ...EMPTY_METRICS },
    fetched: false,
    reason: '',
  };
  let page = null;
  try {
    page = await fetchText(rawUrl, { ua: UA_MOBILE, maxBytes: 600_000 });
  } catch {
    // 短链展开失败时继续尝试直接解析 BV 号
  }
  if (page) {
    result.url = page.finalUrl;
    const meta = readMeta(page.text);
    result.title = cleanTitle(meta['og:title'] || extractTitleTag(page.text) || '');
    result.author = meta['author'] || '';
    result.publishedAt = toDate(meta['article:published_time'] || meta['datepublished']);
    if (result.title) result.fetched = true;
  }
  const bv = /(BV[0-9A-Za-z]{10})/.exec(result.url)?.[1] || /(BV[0-9A-Za-z]{10})/.exec(rawUrl)?.[1];
  if (!bv) {
    result.reason = '没有识别到 BV 号，只能识别平台';
    return result;
  }
  try {
    const response = await fetch(`https://api.bilibili.com/x/web-interface/view?bvid=${bv}`, {
      headers: { 'User-Agent': UA_DESKTOP, Referer: 'https://www.bilibili.com/' },
      signal: AbortSignal.timeout(8000),
    });
    const json = await response.json();
    if (json?.code === 0 && json.data) {
      const data = json.data;
      result.title = data.title ? cleanTitle(data.title) : result.title;
      result.author = data.owner?.name || result.author;
      result.publishedAt = data.pubdate ? toDate(data.pubdate) : result.publishedAt;
      result.metrics = {
        views: Number(data.stat?.view) || 0,
        likes: Number(data.stat?.like) || 0,
        comments: Number(data.stat?.reply) || 0,
        shares: Number(data.stat?.share) || 0,
      };
      result.fetched = true;
      result.reason = '来自 B 站公开接口';
      return result;
    }
    result.reason = json?.message ? `B 站接口返回：${json.message}` : 'B 站接口没有返回数据';
  } catch {
    result.reason = result.fetched ? '页面可读，但公开接口请求失败' : 'B 站接口请求失败';
  }
  return result;
}

/* 抖音匿名 HTTP 接口会被风控（ArgusSecurityPlugin），改用本机 Chrome/Edge 无头浏览器
   打开视频页，让页面自己带上完整签名去请求 aweme/detail，再从执行上下文里取回 JSON。 */
const BROWSER_CANDIDATES = [
  process.env.DOUYIN_BROWSER,
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Google\\Chrome\\Application\\chrome.exe') : '',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/opt/google/chrome/chrome',
].filter(Boolean);

function findBrowser() {
  return BROWSER_CANDIDATES.find((candidate) => {
    try {
      return existsSync(candidate);
    } catch {
      return false;
    }
  }) || '';
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function douyinIdOf(value) {
  const text = String(value || '');
  return /\/video\/(\d{15,})/.exec(text)?.[1]
    || /[?&]modal_id=(\d{15,})/.exec(text)?.[1]
    || /\/share\/video\/(\d{15,})/.exec(text)?.[1]
    || /item_ids=(\d{15,})/.exec(text)?.[1]
    || '';
}

async function waitForDevtoolsPort(profileDir, timeout = 8000) {
  const file = path.join(profileDir, 'DevToolsActivePort');
  const started = Date.now();
  while (Date.now() - started < timeout) {
    try {
      const port = Number(readFileSync(file, 'utf8').split('\n')[0]);
      if (port) return port;
    } catch {
      // 文件还没生成
    }
    await sleep(120);
  }
  throw new Error('浏览器没有启动调试端口');
}

async function connectCdp(wsUrl) {
  const ws = new WebSocket(wsUrl);
  let seq = 0;
  const pending = new Map();
  ws.onmessage = (event) => {
    let message;
    try {
      message = JSON.parse(event.data);
    } catch {
      return;
    }
    const resolver = pending.get(message.id);
    if (resolver) {
      pending.delete(message.id);
      resolver(message);
    }
  };
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = () => reject(new Error('浏览器调试连接失败'));
  });
  return {
    send(method, params = {}, sessionId) {
      const id = ++seq;
      const payload = { id, method, params };
      if (sessionId) payload.sessionId = sessionId;
      ws.send(JSON.stringify(payload));
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pending.delete(id);
          reject(new Error('浏览器响应超时'));
        }, 25000);
        pending.set(id, (message) => {
          clearTimeout(timer);
          if (message.error) reject(new Error(message.error.message || '浏览器调试错误'));
          else resolve(message.result);
        });
      });
    },
    close() {
      try {
        ws.close();
      } catch {
        // 忽略关闭异常
      }
    },
  };
}

async function fetchDouyinDetail(id) {
  if (typeof WebSocket === 'undefined') return { ok: false, reason: 'Node 版本过低，缺少 WebSocket' };
  const browser = findBrowser();
  if (!browser) return { ok: false, reason: '没找到可用的 Chromium/Chrome/Edge' };
  const profileDir = mkdtempSync(path.join(os.tmpdir(), 'content-hub-dy-'));
  const args = [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-blink-features=AutomationControlled',
    '--remote-debugging-port=0',
    `--user-data-dir=${profileDir}`,
    'about:blank',
  ];
  // 容器 / root 环境下 Chromium 需要关闭沙箱，并避开 /dev/shm 限制
  if (process.platform === 'linux') args.unshift('--no-sandbox', '--disable-dev-shm-usage', '--disable-setuid-sandbox');
  const child = spawn(browser, args, { stdio: 'ignore', windowsHide: true });
  let cdp = null;
  try {
    const port = await waitForDevtoolsPort(profileDir);
    const version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
    cdp = await connectCdp(version.webSocketDebuggerUrl);
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
    await cdp.send('Page.enable', {}, sessionId);
    await cdp.send('Page.navigate', { url: `https://www.douyin.com/video/${id}` }, sessionId);
    await sleep(2600);
    const expression = `(async () => {
      const url = 'https://www.douyin.com/aweme/v1/web/aweme/detail/?aweme_id=${id}&device_platform=webapp&aid=6383';
      for (let attempt = 0; attempt < 8; attempt += 1) {
        try {
          const response = await fetch(url, { credentials: 'include' });
          if (response.status === 200) {
            const text = await response.text();
            if (text.includes('aweme_detail')) return text;
          }
        } catch {}
        await new Promise((resolve) => setTimeout(resolve, 1200));
      }
      return '';
    })()`;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const { result } = await cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, sessionId);
        const text = result?.value;
        if (text) {
          const json = JSON.parse(text);
          if (json?.aweme_detail) return { ok: true, detail: json.aweme_detail };
        }
      } catch {
        // 页面跳转时执行上下文会被销毁，下一轮重试
      }
      await sleep(1000);
    }
    return { ok: false, reason: '页面没有返回作品详情' };
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : '无头浏览器读取失败' };
  } finally {
    cdp?.close();
    try {
      child.kill();
    } catch {
      // 忽略结束失败
    }
    await sleep(150);
    try {
      rmSync(profileDir, { recursive: true, force: true, maxRetries: 2, retryDelay: 200 });
    } catch {
      // 临时目录被占用时留给系统清理
    }
  }
}

function coverUrlOf(detail) {
  const video = detail?.video || {};
  // 优先原始封面，避免 330px 缩略图被拉成横幅背景后发糊
  const lists = [video.origin_cover?.url_list, video.cover?.url_list, video.dynamic_cover?.url_list];
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    const url = list.find((item) => typeof item === 'string' && /^https?:\/\//.test(item));
    if (url) return url;
  }
  return '';
}

/** 一次无头浏览器会话里批量取多个作品的视频封面，避免每个封面都启一次浏览器。 */
async function fetchDouyinCovers(ids) {
  const covers = {};
  if (!ids.length || typeof WebSocket === 'undefined') return covers;
  const browser = findBrowser();
  if (!browser) return covers;
  const profileDir = mkdtempSync(path.join(os.tmpdir(), 'content-hub-dy-'));
  const args = [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-blink-features=AutomationControlled',
    '--remote-debugging-port=0',
    `--user-data-dir=${profileDir}`,
    'about:blank',
  ];
  if (process.platform === 'linux') args.unshift('--no-sandbox', '--disable-dev-shm-usage', '--disable-setuid-sandbox');
  const child = spawn(browser, args, { stdio: 'ignore', windowsHide: true });
  let cdp = null;
  try {
    const port = await waitForDevtoolsPort(profileDir);
    const version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
    cdp = await connectCdp(version.webSocketDebuggerUrl);
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
    await cdp.send('Page.enable', {}, sessionId);
    for (const id of ids) {
      try {
        await cdp.send('Page.navigate', { url: `https://www.douyin.com/video/${id}` }, sessionId);
        await sleep(1800);
        const expression = `(async () => {
          const url = 'https://www.douyin.com/aweme/v1/web/aweme/detail/?aweme_id=${id}&device_platform=webapp&aid=6383';
          for (let attempt = 0; attempt < 6; attempt += 1) {
            try {
              const response = await fetch(url, { credentials: 'include' });
              if (response.status === 200) {
                const text = await response.text();
                if (text.includes('aweme_detail')) return text;
              }
            } catch {}
            await new Promise((resolve) => setTimeout(resolve, 900));
          }
          return '';
        })()`;
        for (let attempt = 0; attempt < 2; attempt += 1) {
          try {
            const { result } = await cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, sessionId);
            if (result?.value) {
              const cover = coverUrlOf(JSON.parse(result.value)?.aweme_detail);
              if (cover) {
                covers[id] = cover;
                break;
              }
            }
          } catch {
            // 页面跳转时执行上下文会被销毁，重试
          }
          await sleep(700);
        }
      } catch {
        // 单个作品失败不影响其它作品
      }
    }
    return covers;
  } catch {
    return covers;
  } finally {
    cdp?.close();
    try {
      child.kill();
    } catch {
      // 忽略结束失败
    }
    await sleep(150);
    try {
      rmSync(profileDir, { recursive: true, force: true, maxRetries: 2, retryDelay: 200 });
    } catch {
      // 临时目录被占用时留给系统清理
    }
  }
}

const coverCache = new Map();
const COVER_TTL = 6 * 60 * 60 * 1000;

function applyDouyinDetail(result, detail) {
  const desc = String(detail.desc || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find(Boolean) || '';
  // 标题末尾常跟一串话题标签，入库时去掉，保留正文
  const plain = desc.replace(/(\s*#[^\s#]+)+\s*$/, '').trim();
  result.title = cleanTitle(plain) || result.title;
  result.author = detail.author?.nickname || result.author;
  result.publishedAt = toDate(detail.create_time) || result.publishedAt;
  const stats = detail.statistics || {};
  result.metrics = {
    views: Number(stats.play_count) || 0,
    likes: Number(stats.digg_count) || 0,
    comments: Number(stats.comment_count) || 0,
    shares: Number(stats.share_count) || 0,
  };
  result.fetched = Boolean(result.title || result.author);
  result.reason = result.metrics.views > 0
    ? '来自抖音网页详情接口'
    : '已抓取标题、作者、点赞、评论、转发；抖音不公开播放量（仅作者在创作者中心可见）';
}

async function parseDouyin(rawUrl) {
  const result = {
    ok: true,
    url: rawUrl,
    platform: '抖音',
    title: '',
    author: '',
    publishedAt: '',
    metrics: { ...EMPTY_METRICS },
    fetched: false,
    reason: '',
  };
  let id = douyinIdOf(rawUrl);
  let browserError = '';
  if (id) {
    const viaBrowser = await fetchDouyinDetail(id);
    if (viaBrowser.ok) {
      applyDouyinDetail(result, viaBrowser.detail);
      return result;
    }
    browserError = viaBrowser.reason;
  }
  let page = null;
  try {
    page = await fetchText(rawUrl, { ua: UA_MOBILE, maxBytes: 700_000 });
  } catch {
    // 抓取失败也不影响识别平台
  }
  if (page) {
    result.url = page.finalUrl;
    if (!id) id = douyinIdOf(page.finalUrl) || douyinIdOf(rawUrl);
    const meta = readMeta(page.text);
    // 分享页的 meta 只公开「发布日期 + 点赞数」，且可能是兜底文案
    const match = /于(\d{8})发布在抖音[，,]?\s*已经收获了(\d+)个喜欢/.exec(meta['description'] || '');
    if (match) {
      result.publishedAt = `${match[1].slice(0, 4)}-${match[1].slice(4, 6)}-${match[1].slice(6, 8)}`;
      result.metrics.likes = Number(match[2]) || 0;
    }
  }
  // 短链要展开后才知道作品 ID，这时候再补一次无头浏览器
  if (id && !browserError) {
    const viaBrowser = await fetchDouyinDetail(id);
    if (viaBrowser.ok) {
      applyDouyinDetail(result, viaBrowser.detail);
      return result;
    }
    browserError = viaBrowser.reason;
  }
  if (browserError) {
    result.reason = `抖音匿名接口被风控，无头浏览器也没读到详情（${browserError}）${id ? `，作品 ID ${id}` : ''}；请手动补全`;
  } else if (result.publishedAt || result.metrics.likes) {
    result.reason = `抖音匿名页只公开了发布时间和点赞数${id ? `（作品 ID ${id}）` : ''}；请手动补全标题、作者和播放量`;
  } else {
    result.reason = `抖音匿名页不返回标题、作者与播放量${id ? `（作品 ID ${id}）` : ''}；请粘贴分享文案或手动补全`;
  }
  return result;
}

async function parseGeneric(rawUrl) {
  const result = {
    ok: true,
    url: rawUrl,
    platform: platformOf(rawUrl),
    title: '',
    author: '',
    publishedAt: '',
    metrics: { ...EMPTY_METRICS },
    fetched: false,
    reason: '',
  };
  let page;
  try {
    page = await fetchText(rawUrl);
  } catch (error) {
    result.reason = error?.name === 'AbortError' ? '抓取超时（9 秒）' : '抓取失败，目标站点可能拒绝访问';
    return result;
  }
  result.url = page.finalUrl;
  if (page.status >= 400) {
    result.reason = `目标站点返回 ${page.status}，没有可读取的内容`;
    return result;
  }
  const meta = readMeta(page.text || '');
  result.title = cleanTitle(meta['og:title'] || meta['twitter:title'] || extractTitleTag(page.text || ''));
  result.author = meta['author'] || meta['article:author'] || meta['og:article:author'] || '';
  result.publishedAt = toDate(
    meta['article:published_time'] || meta['og:published_time'] || meta['datepublished'] || meta['publishdate'] || meta['date'],
  );
  const siteName = meta['og:site_name'] || '';
  result.fetched = Boolean(result.title);
  result.reason = result.fetched
    ? `已从页面元数据读取${siteName ? `（${siteName}）` : ''}`
    : '该页面没有可读取的标题元数据，只能识别平台';
  if (result.platform === '小红书' && !result.fetched) {
    result.reason = '小红书页面需要登录态，匿名抓不到标题；请手动补全';
  }
  return result;
}

/* ---------------- 静态文件 ---------------- */

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

function serveStatic(pathname, res) {
  if (!existsSync(distRoot)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('前端尚未构建：开发时请用 npm run dev，生产预览先 npm run build。');
    return;
  }
  const decoded = decodeURIComponent(pathname);
  let filePath = path.normalize(path.join(distRoot, decoded));
  if (filePath !== distRoot && !filePath.startsWith(distRoot + path.sep)) {
    res.writeHead(403);
    res.end();
    return;
  }
  if (!existsSync(filePath) || statSync(filePath).isDirectory()) filePath = path.join(distRoot, 'index.html');
  if (!existsSync(filePath)) {
    res.writeHead(404);
    res.end();
    return;
  }
  res.writeHead(200, {
    'Content-Type': MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
    'Cache-Control': path.basename(filePath) === 'index.html' ? 'no-store' : 'public, max-age=3600',
  });
  createReadStream(filePath).pipe(res);
}

/* ---------------- 服务 ---------------- */

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = url.pathname;

    if (pathname.startsWith('/api/')) {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET,PUT,POST,PATCH,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-content-hub-token');
      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
      }

      // 非本机请求必须有 token：发布或临时开到局域网时，别人读不到作品库、脚本和定位。
      // 另外，浏览器跨源请求（别的网站在你机器上偷偷 fetch 127.0.0.1:8787）也要 token，
      // 否则任何网页都能借你的浏览器把本地数据读走。
      const origin = String(req.headers.origin || '');
      const sameSite = !origin || /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(origin);
      if (!isLoopback(req) || !sameSite) {
        const raw = String(req.headers['x-content-hub-token'] || req.headers.authorization || '');
        if (raw.replace(/^Bearer\s+/i, '').trim() !== LOCAL_TOKEN) {
          sendJson(res, 401, { error: 'unauthorized', hint: '非本机或跨源访问需要 x-content-hub-token 请求头' });
          return;
        }
      }

      if (pathname === '/api/health') {
        sendJson(res, 200, { ok: true, uptime: Math.round(process.uptime()) });
        return;
      }

      // 一句话入口的模型能力：状态 / 真连通性测试 / 选题与检索建议
      if (pathname === '/api/ai/status') {
        sendJson(res, 200, ai.aiStatus());
        return;
      }
      if (pathname === '/api/ai/test' && req.method === 'POST') {
        sendJson(res, 200, await ai.testAi());
        return;
      }
      if (pathname === '/api/ai/suggest' && req.method === 'POST') {
        let payload = {};
        try { payload = JSON.parse(await readBody(req)); } catch { payload = {}; }
        try {
          sendJson(res, 200, await ai.suggestFromIntent(payload ?? {}));
        } catch (err) {
          const code = err?.code || 'suggest_failed';
          const status = code === 'no_llm_config' ? 503 : code === 'intent_required' ? 400 : 502;
          sendJson(res, status, { error: code, message: String(err?.message || err) });
        }
        return;
      }

      // 内置 MCP Server 的真实状态：工具清单和 mcp/content-hub.mjs 用的是同一份定义
      if (pathname === '/api/mcp/status') {
        const file = path.join(webRoot, 'mcp', 'content-hub.mjs');
        sendJson(res, 200, {
          server: {
            name: 'content-hub',
            transport: 'stdio',
            command: process.execPath,
            args: [file],
            file,
            exists: existsSync(file),
          },
          endpoint: `http://127.0.0.1:${PORT}`,
          bindHost: HOST,
          remoteTokenRequired: true,
          tools: mcpTools.toolSummary(),
        });
        return;
      }

      // 热点事件：外部信源（AIHOT）的热点榜，给首页提供「不先抓视频也能直接写」的入口
      if (pathname === '/api/hot/events') {
        try {
          const payload = await hotEvents.getHotEvents({
            limit: Number(url.searchParams.get('limit')) || 8,
            force: url.searchParams.get('refresh') === '1',
          });
          sendJson(res, 200, payload);
        } catch (err) {
          sendJson(res, 502, {
            error: 'hot_events_unavailable',
            message: String(err?.message || err),
            hint: '热点来自 AIHOT 公开接口，本机断网或对方限流时会取不到；爆款视频池不受影响',
          });
        }
        return;
      }

      // 结构银行与打分：直接读 crawler 的 SQLite（只读），不经过他的 HTTP 层
      if (pathname.startsWith('/api/stats/')) {
        if (!statsDbOk()) {
          sendJson(res, 503, { error: 'hub_db_missing', hint: '没找到 crawler 的数据库，先启动一次 crawler 服务' });
          return;
        }
        try {
          const accountId = url.searchParams.get('accountId') ? Number(url.searchParams.get('accountId')) : undefined;
          if (pathname === '/api/stats/overview') {
            sendJson(res, 200, stats.overview());
            return;
          }
          if (pathname === '/api/stats/hot-words') {
            sendJson(res, 200, stats.hotWords(Number(url.searchParams.get('limit')) || 24));
            return;
          }
          if (pathname === '/api/stats/structure-bank') {
            sendJson(res, 200, stats.structureBank(accountId));
            return;
          }
          if (pathname === '/api/stats/patterns') {
            sendJson(res, 200, stats.patternBank(accountId));
            return;
          }
          const m = pathname.match(/^\/api\/stats\/score\/(\d+)$/);
          if (m) {
            const r = stats.scoreItem(Number(m[1]));
            if (!r) { sendJson(res, 404, { error: 'item_not_found' }); return; }
            sendJson(res, 200, r);
            return;
          }
          const pm = pathname.match(/^\/api\/stats\/profile\/(\d+)$/);
          if (pm) {
            const p = await profile.profileForAccount(Number(pm[1]));
            if (!p) { sendJson(res, 404, { error: 'account_not_found' }); return; }
            sendJson(res, 200, p);
            return;
          }
          sendJson(res, 404, { error: 'unknown_stats_endpoint' });
        } catch (err) {
          sendJson(res, 500, { error: 'stats_failed', message: String(err && err.message || err) });
        }
        return;
      }

      // 方法库：从拆解报告归纳
      if (pathname === '/api/method-cards' || pathname === '/api/method-cards/build' || pathname === '/api/method-cards/enrich') {
        try {
          if (pathname === '/api/method-cards/enrich') {
            let payload = {};
            try { payload = JSON.parse(await readBody(req)); } catch { payload = {}; }
            const r = await methodEnrich.enrichMethodCards(payload ?? {});
            sendJson(res, 200, r);
            return;
          }
          if (pathname === '/api/method-cards/build') {
            if (!statsDbOk()) { sendJson(res, 503, { error: 'hub_db_missing' }); return; }
            sendJson(res, 200, methodCards.buildMethodCards());
            return;
          }
          const stored = methodCards.readMethodCards();
          if (!stored) {
            sendJson(res, 200, { generatedAt: null, sourceReports: 0, cardCount: 0, cards: [] });
            return;
          }
          sendJson(res, 200, stored);
        } catch (err) {
          sendJson(res, 500, { error: 'method_cards_failed', message: String(err && err.message || err) });
        }
        return;
      }

      // 采集/拆解数据转发：crawler 是独立服务（Fastify，默认 4780），
      // 前端统一走我们自己的 /api/hub/*，token 只在本机服务里读一次，
      // 不落到浏览器，也不影响 crawler 原有的鉴权。
      if (pathname.startsWith('/api/hub/')) {
        const target = pathname.replace('/api/hub', '');
        const hubBase = process.env.HUB_BASE || 'http://127.0.0.1:4780';
        const token = readHubToken();
        if (!token) {
          sendJson(res, 503, { error: 'hub_token_missing', hint: '先启动 crawler 服务（npm start），它会生成 access.json' });
          return;
        }
        try {
          const chunks = [];
          for await (const chunk of req) chunks.push(chunk);
          const body = chunks.length ? Buffer.concat(chunks) : undefined;
          const upstream = await fetch(hubBase + target + (url.search || ''), {
            method: req.method,
            headers: {
              Authorization: `Bearer ${token}`,
              ...(body ? { 'Content-Type': req.headers['content-type'] || 'application/json' } : {}),
              // 视频拖动进度条要 Range，原样转发
              ...(req.headers.range ? { Range: req.headers.range } : {}),
            },
            body: body && req.method !== 'GET' && req.method !== 'HEAD' ? body : undefined,
          });

          // 媒体文件（封面/视频）是二进制，必须按字节透传，
          // 不能用 text()，否则图片和视频会变成乱码。
          const headers = {};
          for (const key of ['content-type', 'content-length', 'content-range', 'accept-ranges', 'last-modified', 'etag']) {
            const v = upstream.headers.get(key);
            if (v) headers[key] = v;
          }
          if (!headers['content-type']) headers['content-type'] = 'application/octet-stream';
          const buf = Buffer.from(await upstream.arrayBuffer());
          if (!headers['content-length']) headers['content-length'] = String(buf.length);
          res.writeHead(upstream.status, headers);
          res.end(buf);
        } catch (err) {
          sendJson(res, 502, { error: 'hub_unreachable', message: String(err && err.message || err) });
        }
        return;
      }

      // 反馈标注
      if (pathname === '/api/feedback' || pathname.startsWith('/api/feedback/')) {
        try {
          if (req.method === 'GET') {
            const filter = {
              cardId: url.searchParams.get('cardId') || undefined,
              targetId: url.searchParams.get('targetId') || undefined,
              targetType: url.searchParams.get('targetType') || undefined,
            };
            sendJson(res, 200, { items: feedback.listFeedback(filter) });
            return;
          }
          if (req.method === 'POST') {
            let payload;
            try { payload = JSON.parse(await readBody(req)); }
            catch { sendJson(res, 400, { error: '请求体不是合法 JSON' }); return; }
            try {
              sendJson(res, 200, feedback.addFeedback(payload ?? {}));
            } catch (e) {
              sendJson(res, 400, { error: String(e && e.message || e) });
            }
            return;
          }
          const del = pathname.match(/^\/api\/feedback\/(.+)$/);
          if (req.method === 'DELETE' && del) {
            const ok = feedback.deleteFeedback(decodeURIComponent(del[1]));
            sendJson(res, ok ? 200 : 404, { ok });
            return;
          }
          sendJson(res, 405, { error: 'method_not_allowed' });
        } catch (err) {
          sendJson(res, 500, { error: 'feedback_failed', message: String(err && err.message || err) });
        }
        return;
      }

      // 回收站（目前收纳被删除的生成记录 / 脚本）
      if (pathname === '/api/trash' || pathname.startsWith('/api/trash/')) {
        try {
          const restoreMatch = pathname.match(/^\/api\/trash\/([^/]+)\/restore$/);
          if (req.method === 'POST' && restoreMatch) {
            const ok = generations.restoreGeneration(decodeURIComponent(restoreMatch[1]));
            sendJson(res, ok ? 200 : 404, { ok });
            return;
          }
          if (req.method === 'GET' && pathname === '/api/trash') {
            sendJson(res, 200, { items: generations.listTrash() });
            return;
          }
          if (req.method === 'DELETE' && pathname === '/api/trash') {
            sendJson(res, 200, { removed: generations.emptyTrash() });
            return;
          }
          if (req.method === 'DELETE') {
            const ok = generations.purgeGeneration(decodeURIComponent(pathname.replace('/api/trash/', '')));
            sendJson(res, ok ? 200 : 404, { ok });
            return;
          }
          sendJson(res, 405, { error: 'method_not_allowed' });
        } catch (err) {
          sendJson(res, 500, { error: 'trash_failed', message: String(err && err.message || err) });
        }
        return;
      }

      // 历史生成记录
      if (pathname === '/api/generations' || pathname.startsWith('/api/generations/')) {
        try {
          // 保存编辑后的脚本：PATCH /api/generations/:id/candidates/:index
          const patchMatch = pathname.match(/^\/api\/generations\/([^/]+)\/candidates\/(\d+)$/);
          if (req.method === 'PATCH' && patchMatch) {
            let payload;
            try { payload = JSON.parse(await readBody(req)); }
            catch { sendJson(res, 400, { error: '请求体不是合法 JSON' }); return; }
            const result = generations.updateCandidateScript(
              decodeURIComponent(patchMatch[1]),
              Number(patchMatch[2]),
              Array.isArray(payload?.blocks) ? payload.blocks : [],
            );
            if (!result) { sendJson(res, 404, { error: 'generation_or_candidate_not_found' }); return; }
            sendJson(res, 200, result);
            return;
          }
          // 给旧记录补分镜稿：POST /api/generations/:id/shots
          const shotsMatch = pathname.match(/^\/api\/generations\/([^/]+)\/shots$/);
          if (req.method === 'POST' && shotsMatch) {
            const gen = generations.getGeneration(decodeURIComponent(shotsMatch[1]));
            if (!gen) { sendJson(res, 404, { error: 'generation_not_found' }); return; }
            try {
              const list = await generator.buildShotsForGeneration(gen);
              const updated = generations.applyCandidateShots(gen.id, list);
              sendJson(res, 200, updated);
            } catch (err) {
              const message = String(err && err.message || err);
              sendJson(res, message === 'nothing_to_build' ? 400 : 500, { error: message });
            }
            return;
          }
          if (req.method === 'GET') {
            const id = pathname.replace('/api/generations/', '');
            if (pathname !== '/api/generations' && id) {
              const one = generations.getGeneration(decodeURIComponent(id));
              if (!one) { sendJson(res, 404, { error: 'generation_not_found' }); return; }
              sendJson(res, 200, one);
              return;
            }
            sendJson(res, 200, { items: generations.listGenerations() });
            return;
          }
          if (req.method === 'DELETE' && pathname !== '/api/generations') {
            const ok = generations.deleteGeneration(decodeURIComponent(pathname.replace('/api/generations/', '')));
            sendJson(res, ok ? 200 : 404, { ok });
            return;
          }
          sendJson(res, 405, { error: 'method_not_allowed' });
        } catch (err) {
          sendJson(res, 500, { error: 'generations_failed', message: String(err && err.message || err) });
        }
        return;
      }

      // 同条件重复生成对比
      if (pathname === '/api/generate/repeat') {
        if (req.method !== 'POST') { sendJson(res, 405, { error: 'method_not_allowed' }); return; }
        try {
          let payload = {};
          try { payload = JSON.parse(await readBody(req)); } catch { sendJson(res, 400, { error: '请求体不是合法 JSON' }); return; }
          const gen = generations.getGeneration(String(payload?.generationId ?? ''));
          if (!gen) { sendJson(res, 404, { error: 'generation_not_found' }); return; }
          const times = Math.max(1, Math.min(3, Number(payload?.times) || 2));
          const result = await generator.repeatGeneration(gen, times);
          // 存回这次的生成记录，便于回看
          generations.attachComparison(gen.id, result);
          sendJson(res, 200, { ...result, generationId: gen.id });
        } catch (err) {
          const message = String(err && err.message || err);
          const code = ['no_llm_config', 'method_library_empty', 'no_candidate_to_repeat', 'card_not_found'].includes(message) ? 400 : 500;
          sendJson(res, code, { error: message });
        }
        return;
      }

      // 按方法生成脚本
      if (pathname === '/api/generate') {
        if (req.method !== 'POST') { sendJson(res, 405, { error: 'method_not_allowed' }); return; }
        try {
          let payload;
          try { payload = JSON.parse(await readBody(req)); }
          catch { sendJson(res, 400, { error: '请求体不是合法 JSON' }); return; }
          const result = await generator.generateFromMethods(payload ?? {});
          // 生成一次成本高，落库存档，便于回看与反馈标注
          const saved = generations.saveGeneration(result);
          sendJson(res, 200, { ...saved });
        } catch (err) {
          const message = String(err && err.message || err);
          sendJson(res, message === 'no_llm_config' || message === 'method_library_empty' || message === 'topic_required' ? 400 : 500,
            { error: message });
        }
        return;
      }

      if (pathname === '/api/state' && req.method === 'GET') {
        sendJson(res, 200, { state: readState() });
        return;
      }

      if (pathname === '/api/state' && req.method === 'PUT') {
        let payload;
        try {
          payload = JSON.parse(await readBody(req));
        } catch {
          sendJson(res, 400, { error: '请求体不是合法 JSON' });
          return;
        }
        const state = payload?.state;
        if (!state || typeof state !== 'object' || Array.isArray(state)) {
          sendJson(res, 400, { error: 'state 必须是一个对象' });
          return;
        }
        writeState(state);
        sendJson(res, 200, { ok: true, updatedAt: new Date().toISOString() });
        return;
      }

      if (pathname === '/api/covers' && req.method === 'GET') {
        const ids = (url.searchParams.get('ids') || '')
          .split(',')
          .map((item) => item.trim())
          .filter((id) => /^\d{15,}$/.test(id))
          .slice(0, 30);
        if (!ids.length) {
          sendJson(res, 400, { error: '缺少有效作品 ID' });
          return;
        }
        const now = Date.now();
        const covers = {};
        const missing = [];
        for (const id of ids) {
          const hit = coverCache.get(id);
          if (hit && now - hit.at < COVER_TTL) covers[id] = hit.url;
          else missing.push(id);
        }
        if (missing.length) {
          const fetched = await fetchDouyinCovers(missing);
          const at = Date.now();
          for (const [id, cover] of Object.entries(fetched)) {
            coverCache.set(id, { url: cover, at });
            covers[id] = cover;
          }
        }
        sendJson(res, 200, { covers });
        return;
      }

      if (pathname === '/api/parse' && req.method === 'POST') {
        let payload;
        try {
          payload = JSON.parse(await readBody(req));
        } catch {
          sendJson(res, 400, { error: '请求体不是合法 JSON' });
          return;
        }
        const input = String(payload?.url || '').trim();
        const extracted = /https?:\/\/[^\s，。；、'"）)】]+/i.exec(input)?.[0] || input;
        if (!extracted) {
          sendJson(res, 400, { error: '缺少链接' });
          return;
        }
        try {
          await assertPublicUrl(extracted);
        } catch (error) {
          sendJson(res, 400, { error: error instanceof Error ? error.message : '链接不可访问' });
          return;
        }
        const platform = platformOf(extracted);
        let result;
        if (platform === 'B站') result = await parseBilibili(extracted);
        else if (platform === '抖音') result = await parseDouyin(extracted);
        else result = await parseGeneric(extracted);
        sendJson(res, 200, result);
        return;
      }

      sendJson(res, 404, { error: '接口不存在' });
      return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405);
      res.end();
      return;
    }
    serveStatic(pathname, res);
  } catch (error) {
    sendJson(res, 500, { error: error instanceof Error ? error.message : '服务出错' });
  }
});

// crawler 代码已并入本仓库（web/crawler）。默认由本服务托管启动，
// 只跑 `npm run dev` / `npm run api` 就有 4780，不用再开第二个终端。
// 如果 4780 已在运行（外部已起 / start:all），则跳过，不重复启动。
const crawlerRoot = path.join(webRoot, 'crawler');

function probePort(host, port, timeoutMs = 500) {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port });
    const done = (ok) => { socket.destroy(); resolve(ok); };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
  });
}

let crawlerChild = null;
function stopCrawler() {
  if (!crawlerChild) return;
  try { crawlerChild.kill(); } catch { /* ignore */ }
  crawlerChild = null;
}

async function ensureCrawler() {
  if (process.env.SKIP_CRAWLER === '1') return;
  const hubBase = process.env.HUB_BASE || 'http://127.0.0.1:4780';
  let port = 4780;
  try { port = Number(new URL(hubBase).port || 4780); } catch { /* 保持默认 */ }
  if (await probePort('127.0.0.1', port)) {
    console.log(`[crawler] ${port} 已有服务在跑，跳过启动`);
    return;
  }
  const tsxCli = path.join(crawlerRoot, 'node_modules', 'tsx', 'dist', 'cli.mjs');
  if (!existsSync(tsxCli)) {
    console.warn('[crawler] 采集端依赖未安装，跳过启动；需要时执行：cd crawler && npm install');
    return;
  }
  const childEnv = { ...process.env };
  // 和 web 共用同一份数据目录（hub-data-dir.txt / SOCIAL_HUB_DATA_DIR）
  try {
    const pointer = path.join(webRoot, 'hub-data-dir.txt');
    if (!childEnv.SOCIAL_HUB_DATA_DIR && existsSync(pointer)) {
      const raw = readFileSync(pointer, 'utf8').replace(/^\uFEFF/, '').trim();
      if (raw && !raw.startsWith('#')) childEnv.SOCIAL_HUB_DATA_DIR = path.resolve(raw);
    }
  } catch { /* 忽略指针文件异常 */ }
  crawlerChild = spawn(process.execPath, [tsxCli, 'server/src/index.ts'], {
    cwd: crawlerRoot,
    stdio: 'inherit',
    env: childEnv,
  });
  crawlerChild.on('exit', (code) => {
    if (code !== 0) console.warn(`[crawler] 退出 code=${code}，页面仍可查看已有数据`);
    crawlerChild = null;
  });
  console.log(`[crawler] 已随服务启动（端口 ${port}）`);
}

await ensureCrawler();
process.on('exit', stopCrawler);

server.listen(PORT, HOST, () => {
  console.log(`[api] 本地数据服务 http://localhost:${PORT} · 数据文件 ${dataFile}`);
  if (!['127.0.0.1', '::1', 'localhost'].includes(HOST)) {
    console.log(`[api] 已绑定 ${HOST}：非本机访问必须带请求头 x-content-hub-token: ${LOCAL_TOKEN}`);
  }
});

if (process.argv.includes('--dev')) {
  const viteBin = path.join(webRoot, 'node_modules', 'vite', 'bin', 'vite.js');
  if (!existsSync(viteBin)) {
    console.warn('[dev] 没有找到 vite，请先 npm install');
  } else {
    const child = spawn(process.execPath, [viteBin, '--port', '5173'], { cwd: webRoot, stdio: 'inherit' });
    child.on('exit', (code) => process.exit(code ?? 0));
    const shutdown = () => {
      child.kill();
      stopCrawler();
      process.exit(0);
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  }
} else {
  // 非 dev 模式（npm run api / start:all）也要能整组停掉
  const shutdown = () => {
    stopCrawler();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
