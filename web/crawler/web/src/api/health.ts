import type { HealthStatus } from '@shared/types';
import { api } from './base';

export const healthApi = api.injectEndpoints({
  endpoints: (builder) => ({
    getHealth: builder.query<HealthStatus, void>({ query: () => '/health' }),
  }),
});

export const { useGetHealthQuery } = healthApi;
