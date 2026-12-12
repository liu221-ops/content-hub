import type { FastifyInstance } from 'fastify';
import { eventBus } from '../../events';
import type { TokenCarrier } from '../token';

const HEARTBEAT_MS = 25_000;

export function registerWs(app: FastifyInstance, authorize: (request: TokenCarrier) => boolean): void {
  app.get('/ws', { websocket: true }, (socket, request) => {
    if (!authorize(request as unknown as TokenCarrier)) {
      socket.close(4401, 'unauthorized');
      return;
    }

    const send = (payload: unknown): void => {
      if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(payload));
    };

    const statusEvent = (): unknown => {
      const ts = new Date().toISOString();
      return { type: 'status', ts, dataAsOf: ts };
    };

    send({ type: 'hello', ts: new Date().toISOString() });
    send(statusEvent());

    const off = eventBus.on((event) => send(event));
    const heartbeat = setInterval(() => send(statusEvent()), HEARTBEAT_MS);

    const cleanup = (): void => {
      clearInterval(heartbeat);
      off();
    };
    socket.on('close', cleanup);
    socket.on('error', cleanup);
  });
}
