import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

export const config = {
  version: '0.1.0',
  port: Number(process.env.SOCIAL_HUB_PORT ?? 4780),
  host: process.env.SOCIAL_HUB_HOST ?? '127.0.0.1',
  cdpPort: Number(process.env.SOCIAL_HUB_CDP_PORT ?? 9333),
  webDist: process.env.SOCIAL_HUB_WEB_DIST ?? path.resolve(here, '../../web/dist'),
};
