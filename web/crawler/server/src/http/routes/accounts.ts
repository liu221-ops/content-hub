import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { deleteAccount, getAccount, listAccounts, updateAccount, upsertAccount } from '../../db/repo';
import { parseAccountInput, resolveShortLink } from '../../collectors/douyin/links';

const createBody = z.object({ input: z.string().min(3), domain: z.string().max(64).optional() });
const patchBody = z.object({ enabled: z.boolean().optional(), domain: z.string().max(64).optional() });

export function registerAccounts(app: FastifyInstance): void {
  app.get('/api/accounts', async () => listAccounts());

  app.post('/api/accounts', async (request, reply) => {
    const { input, domain } = createBody.parse(request.body);
    let parsed = parseAccountInput(input);
    if (parsed.shortLink) parsed = await resolveShortLink(parsed.shortLink);
    if (!parsed.secUid || !parsed.url) {
      return reply.code(400).send({ error: 'unrecognized_account_link' });
    }
    return upsertAccount({
      platform: 'douyin',
      platformId: parsed.secUid,
      url: parsed.url,
      domain: domain ?? '',
      source: 'manual',
    });
  });

  app.patch('/api/accounts/:id', async (request, reply) => {
    const id = Number((request.params as { id: string }).id);
    const patch = patchBody.parse(request.body);
    const account = updateAccount(id, patch);
    if (!account) return reply.code(404).send({ error: 'not_found' });
    return account;
  });

  app.delete('/api/accounts/:id', async (request, reply) => {
    const id = Number((request.params as { id: string }).id);
    if (!getAccount(id)) return reply.code(404).send({ error: 'not_found' });
    deleteAccount(id);
    return { ok: true };
  });
}
