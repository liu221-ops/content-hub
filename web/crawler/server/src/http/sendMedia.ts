import fs from 'node:fs';
import path from 'node:path';
import type { FastifyReply, FastifyRequest } from 'fastify';

const CHUNK_LIMIT = 8 * 1024 * 1024;

export function sendMediaFile(
  request: FastifyRequest,
  reply: FastifyReply,
  file: string,
  contentType: string,
): FastifyReply {
  const stat = fs.statSync(file);
  reply.header('Accept-Ranges', 'bytes');
  reply.header('Content-Type', contentType);
  reply.header('Cache-Control', 'private, max-age=0');

  const range = request.headers.range;
  const match = range ? /^bytes=(\d*)-(\d*)$/.exec(range.trim()) : null;
  if (!match) {
    reply.header('Content-Length', stat.size);
    return reply.send(fs.createReadStream(file));
  }

  const start = match[1] ? Number(match[1]) : 0;
  const requestedEnd = match[2] ? Number(match[2]) : stat.size - 1;
  if (start >= stat.size || requestedEnd < start) {
    reply.header('Content-Range', `bytes */${stat.size}`);
    return reply.code(416).send();
  }

  const end = Math.min(requestedEnd, start + CHUNK_LIMIT - 1, stat.size - 1);
  reply.code(206);
  reply.header('Content-Range', `bytes ${start}-${end}/${stat.size}`);
  reply.header('Content-Length', end - start + 1);
  return reply.send(fs.createReadStream(file, { start, end }));
}

export function mediaContentType(file: string): string {
  const ext = path.extname(file).toLowerCase();
  if (ext === '.mp4') return 'video/mp4';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.wav') return 'audio/wav';
  return 'application/octet-stream';
}
