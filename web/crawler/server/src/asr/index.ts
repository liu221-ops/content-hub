import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { detectPython } from '../env/probe';
import { probeDuration } from '../media/artifacts';
import { logger } from '../logger';
import { loadAsrConfig } from './store';
import { type AsrProviderStatus, type Transcript, type TranscriptSegment, joinSegments } from './types';

const PYTHON_SCRIPT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../scripts/asr_whisper.py');
const TIMEOUT_MS = 30 * 60 * 1000;

interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
}

function run(command: string, args: string[]): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => child.kill(), TIMEOUT_MS);
    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code: code ?? 1, stdout, stderr });
    });
  });
}

export function providerStatuses(): AsrProviderStatus[] {
  const config = loadAsrConfig();
  const python = detectPython();
  const binaryOk = Boolean(config.whisperCpp.binaryPath) && fs.existsSync(config.whisperCpp.binaryPath);
  const modelOk = Boolean(config.whisperCpp.modelPath) && fs.existsSync(config.whisperCpp.modelPath);

  return [
    {
      id: 'whisper-cpp',
      label: 'whisper.cpp 预编译二进制',
      available: binaryOk && modelOk,
      reason: !config.whisperCpp.binaryPath || !config.whisperCpp.modelPath
        ? '未配置二进制或模型路径'
        : binaryOk && modelOk
          ? '可用'
          : '路径不存在',
    },
    {
      id: 'python',
      label: 'Python 加速（faster-whisper / mlx-whisper）',
      available: Boolean(python.path) && fs.existsSync(PYTHON_SCRIPT),
      reason: python.path ? '可用（依赖缺失时自动跳过）' : '未找到 Python',
    },
    {
      id: 'cloud',
      label: '云 ASR（OpenAI 兼容）',
      available: Boolean(config.cloud.baseUrl && config.cloud.model),
      reason: config.cloud.baseUrl && config.cloud.model ? '可用' : '未配置 Base URL 或模型',
    },
  ];
}

async function transcribeWithWhisperCpp(audio: string): Promise<Transcript> {
  const config = loadAsrConfig();
  const outputBase = `${audio}.whisper`;
  const result = await run(config.whisperCpp.binaryPath, [
    '-m',
    config.whisperCpp.modelPath,
    '-f',
    audio,
    '-l',
    'zh',
    '-oj',
    '-of',
    outputBase,
  ]);
  if (result.code !== 0) throw new Error(`whisper_cpp_failed: ${result.stderr.slice(-200)}`);

  const payload = JSON.parse(fs.readFileSync(`${outputBase}.json`, 'utf8')) as {
    result?: { language?: string };
    transcription?: { offsets?: { from?: number; to?: number }; text?: string }[];
  };
  const segments: TranscriptSegment[] = (payload.transcription ?? []).map((segment) => ({
    start: (segment.offsets?.from ?? 0) / 1000,
    end: (segment.offsets?.to ?? 0) / 1000,
    text: (segment.text ?? '').trim(),
  }));

  return { provider: 'whisper-cpp', language: payload.result?.language ?? 'zh', segments, text: joinSegments(segments) };
}

async function transcribeWithPython(audio: string): Promise<Transcript> {
  const python = detectPython();
  if (!python.path) throw new Error('python_not_found');

  const output = `${audio}.python.json`;
  const result = await run(python.path, [PYTHON_SCRIPT, '--audio', audio, '--out', output]);
  if (result.code !== 0) throw new Error(`python_asr_failed: ${result.stderr.slice(-200)}`);

  const payload = JSON.parse(fs.readFileSync(output, 'utf8')) as {
    language?: string;
    segments?: TranscriptSegment[];
  };
  const segments = payload.segments ?? [];
  return { provider: 'python', language: payload.language ?? null, segments, text: joinSegments(segments) };
}

async function transcribeWithCloud(audio: string): Promise<Transcript> {
  const config = loadAsrConfig();
  const form = new FormData();
  form.append('file', new Blob([fs.readFileSync(audio)], { type: 'audio/wav' }), path.basename(audio));
  form.append('model', config.cloud.model);
  form.append('response_format', 'verbose_json');
  form.append('language', 'zh');

  const response = await fetch(`${config.cloud.baseUrl.replace(/\/+$/, '')}/audio/transcriptions`, {
    method: 'POST',
    headers: config.cloud.apiKey ? { Authorization: `Bearer ${config.cloud.apiKey}` } : {},
    body: form,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`cloud_asr_failed_${response.status}: ${(await response.text()).slice(0, 200)}`);

  const payload = (await response.json()) as {
    text?: string;
    language?: string;
    segments?: { start?: number; end?: number; text?: string; speaker?: string }[];
  };
  const segments: TranscriptSegment[] = (payload.segments ?? []).map((segment) => ({
    start: segment.start ?? 0,
    end: segment.end ?? 0,
    text: (segment.text ?? '').trim(),
    speaker: segment.speaker ?? null,
    timing: 'exact' as const,
  }));

  // 有些云 ASR（如 SenseVoice）只返回纯文本，没有分段时间戳。
  // 若直接塞成一个 start=0/end=0 的段，下游按时间码分段会塌成一块（实测只剩「演示」0:00-0:00）。
  // 兜底：按标点切句 + 按字数占比分配时间（时间码为估算值，timing 标记出来）。
  const allZero = segments.length > 0 && segments.every((s) => s.start === 0 && s.end === 0);
  if ((segments.length === 0 || allZero) && payload.text) {
    const durationSec = await probeDuration(audio);
    segments.splice(0, segments.length, ...splitTextIntoSegments(payload.text.trim(), durationSec));
  }

  return { provider: 'cloud', language: payload.language ?? null, segments, text: joinSegments(segments) };
}

/**
 * 把一整段文本切成句子，并按字数占比分配时间码。
 * 没有真实时长时按每句 2.5 秒估算，保证时间轴单调递增、不重叠。
 */
export function splitTextIntoSegments(text: string, durationSec: number | null): TranscriptSegment[] {
  const parts = text
    .split(/(?<=[。！？!?；;，,])/u)
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length === 0) return text ? [{ start: 0, end: durationSec ?? 0, text }] : [];

  const totalChars = parts.reduce((n, s) => n + s.length, 0) || 1;
  const totalSec = durationSec && durationSec > 0 ? durationSec : parts.length * 2.5;

  let cursor = 0;
  return parts.map((part) => {
    const span = (part.length / totalChars) * totalSec;
    const segment: TranscriptSegment = {
      start: Math.round(cursor * 100) / 100,
      end: Math.round((cursor + span) * 100) / 100,
      text: part,
      timing: 'estimated' as const,
    };
    cursor += span;
    return segment;
  });
}

export async function transcribe(audio: string): Promise<Transcript> {
  const attempts: string[] = [];
  const chain: [() => Promise<Transcript>, boolean][] = [
    [() => transcribeWithWhisperCpp(audio), providerStatuses()[0].available],
    [() => transcribeWithPython(audio), providerStatuses()[1].available],
    [() => transcribeWithCloud(audio), providerStatuses()[2].available],
  ];

  for (const [attempt, available] of chain) {
    if (!available) continue;
    try {
      return await attempt();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      attempts.push(message);
      logger.warn('asr provider failed, falling back', { message });
    }
  }

  throw new Error(attempts.length > 0 ? `asr_failed: ${attempts.join(' | ')}` : 'asr_not_configured');
}
