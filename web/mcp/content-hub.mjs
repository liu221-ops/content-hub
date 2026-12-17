#!/usr/bin/env node
// content-hub 的内置 MCP Server（stdio，零依赖）。
//
// 协议：JSON-RPC 2.0，按行分隔消息（MCP stdio 传输）。
// 工具实现见 ../server/mcp-tools.mjs，这里只管协议握手、工具发现、调用转发。
//
// 客户端配置：
//   { "mcpServers": { "content-hub": { "command": "node", "args": ["<这个文件的绝对路径>"],
//     "env": { "CONTENT_HUB_API": "http://127.0.0.1:8787" } } } }
//
// 注意：本服务只连本机 8787，不监听端口，也不读浏览器数据。

import { TOOLS } from '../server/mcp-tools.mjs';

const SERVER_INFO = { name: 'content-hub', version: '0.1.0' };
// 客户端报上来的版本如果在列表里就原样回，否则用最保守的
const SUPPORTED_PROTOCOLS = ['2024-11-05', '2025-03-26', '2025-06-18'];

function send(message) {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

function reply(id, result) {
  send({ jsonrpc: '2.0', id, result });
}

function fail(id, code, message) {
  send({ jsonrpc: '2.0', id, error: { code, message } });
}

async function handle(message) {
  const { id, method, params } = message;

  if (method === 'initialize') {
    const requested = params?.protocolVersion;
    return reply(id, {
      protocolVersion: SUPPORTED_PROTOCOLS.includes(requested) ? requested : '2024-11-05',
      capabilities: { tools: { listChanged: false } },
      serverInfo: SERVER_INFO,
    });
  }

  // 通知类消息不需要回包
  if (method === 'notifications/initialized' || method === 'notifications/cancelled') return;

  if (method === 'ping') return reply(id, {});

  if (method === 'tools/list') {
    return reply(id, {
      tools: TOOLS.map((tool) => ({
        name: tool.name,
        description: tool.description,
        inputSchema: tool.inputSchema,
      })),
    });
  }

  if (method === 'tools/call') {
    const name = String(params?.name ?? '');
    const tool = TOOLS.find((item) => item.name === name);
    if (!tool) return fail(id, -32602, `未知工具：${name}`);
    try {
      const result = await tool.run(params?.arguments ?? {});
      const text = typeof result === 'string' ? result : JSON.stringify(result, null, 1);
      return reply(id, { content: [{ type: 'text', text }] });
    } catch (error) {
      return reply(id, {
        content: [{ type: 'text', text: `调用失败：${error?.message || error}` }],
        isError: true,
      });
    }
  }

  if (id !== undefined && id !== null) fail(id, -32601, `不支持的方法：${method}`);
}

let buffer = '';
// 管道输入（如 `node mcp/content-hub.mjs < test.jsonl`）会在消息还没处理完就触发 end，
// 所以这里等所有在途调用结束后再退出，避免丢回包。
let pending = 0;
let ended = false;

function drain() {
  if (ended && pending === 0) process.exit(0);
}

process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  buffer += chunk;
  let index = buffer.indexOf('\n');
  while (index >= 0) {
    const line = buffer.slice(0, index).trim();
    buffer = buffer.slice(index + 1);
    if (line) {
      try {
        pending += 1;
        void handle(JSON.parse(line)).finally(() => { pending -= 1; drain(); });
      } catch {
        fail(null, -32700, '消息不是合法 JSON');
      }
    }
    index = buffer.indexOf('\n');
  }
});

process.stdin.on('end', () => { ended = true; drain(); });

// 单个工具报错不应该把整个服务带崩，但真崩了也要让客户端看到原因
process.on('unhandledRejection', (error) => {
  process.stderr.write(`[content-hub-mcp] 未处理的异常：${error?.message || error}\n`);
});
