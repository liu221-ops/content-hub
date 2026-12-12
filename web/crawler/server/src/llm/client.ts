import { insertLlmUsage } from '../db/repo';
import { logger } from '../logger';
import { type LlmEndpoint, type LlmRole, loadLlmConfig, resolveEndpoint } from './store';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ChatResult {
  content: string;
  model: string;
  endpointName: string;
  promptTokens: number | null;
  completionTokens: number | null;
  ms: number;
}

const TIMEOUT_MS = 180_000;

function chatUrl(baseUrl: string): string {
  return `${baseUrl.replace(/\/+$/, '')}/chat/completions`;
}

async function request(endpoint: LlmEndpoint, body: unknown): Promise<Response> {
  return fetch(chatUrl(endpoint.baseUrl), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(endpoint.apiKey ? { Authorization: `Bearer ${endpoint.apiKey}` } : {}),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
}

export async function chat(options: {
  role: LlmRole;
  messages: ChatMessage[];
  maxTokens?: number;
  itemId?: number;
}): Promise<ChatResult> {
  const endpoint = resolveEndpoint(options.role);
  if (!endpoint) throw new Error('llm_not_configured');

  const started = Date.now();
  const response = await request(endpoint, {
    model: endpoint.model,
    messages: options.messages,
    temperature: 0.2,
    ...(options.maxTokens ? { max_tokens: options.maxTokens } : {}),
  });

  if (!response.ok) {
    const detail = (await response.text()).slice(0, 300);
    throw new Error(`llm_request_failed_${response.status}: ${detail}`);
  }

  const payload = (await response.json()) as {
    choices?: { message?: { content?: string } }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number };
    model?: string;
  };
  const content = payload.choices?.[0]?.message?.content ?? '';
  if (!content) throw new Error('llm_empty_response');

  const result: ChatResult = {
    content,
    model: payload.model ?? endpoint.model,
    endpointName: endpoint.name,
    promptTokens: payload.usage?.prompt_tokens ?? null,
    completionTokens: payload.usage?.completion_tokens ?? null,
    ms: Date.now() - started,
  };

  insertLlmUsage({
    role: options.role,
    endpointName: result.endpointName,
    model: result.model,
    promptTokens: result.promptTokens,
    completionTokens: result.completionTokens,
    itemId: options.itemId,
  });
  logger.info('llm call', { role: options.role, model: result.model, ms: result.ms });
  return result;
}

export function extractJson<T>(content: string): T {
  const fenced = content.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = fenced ? fenced[1] : content;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end <= start) throw new Error('llm_json_not_found');
  return JSON.parse(candidate.slice(start, end + 1)) as T;
}

export async function testEndpoint(id: string): Promise<{ ok: boolean; ms: number; model: string; error?: string }> {
  const endpoint = loadLlmConfig().endpoints.find((item) => item.id === id);
  if (!endpoint) return { ok: false, ms: 0, model: '', error: 'not_found' };

  const started = Date.now();
  try {
    const response = await request(endpoint, {
      model: endpoint.model,
      messages: [{ role: 'user', content: '回复 OK' }],
      max_tokens: 8,
    });
    if (!response.ok) {
      return { ok: false, ms: Date.now() - started, model: endpoint.model, error: `HTTP ${response.status}` };
    }
    return { ok: true, ms: Date.now() - started, model: endpoint.model };
  } catch (error) {
    return {
      ok: false,
      ms: Date.now() - started,
      model: endpoint.model,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
