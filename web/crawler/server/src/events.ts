import type { ServerEvent } from '@shared/types';

type Handler = (event: ServerEvent) => void;

const handlers = new Set<Handler>();

export const eventBus = {
  on(handler: Handler): () => void {
    handlers.add(handler);
    return () => handlers.delete(handler);
  },
  publish(event: ServerEvent): void {
    for (const handler of handlers) handler(event);
  },
};
