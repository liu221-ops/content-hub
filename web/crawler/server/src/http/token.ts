export type TokenCarrier = { headers: Record<string, unknown>; query: unknown };

export function extractToken(request: TokenCarrier): string {
  const header = request.headers.authorization;
  const bearer = typeof header === 'string' && header.startsWith('Bearer ') ? header.slice(7) : '';
  const query = (request.query ?? {}) as Record<string, string | undefined>;
  return bearer || query.token || '';
}
