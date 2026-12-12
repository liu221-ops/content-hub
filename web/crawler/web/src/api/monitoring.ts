import type { MonitoringPolicy } from '@shared/types';
import { api } from './base';

export interface MonitoringState {
  policy: MonitoringPolicy;
  queue: { queued: number; working: boolean; blockedUntil: string | null };
}

export const monitoringApi = api.injectEndpoints({
  endpoints: (builder) => ({
    getMonitoringPolicy: builder.query<MonitoringState, void>({
      query: () => '/monitoring/policy',
      providesTags: ['Settings'],
    }),
    setMonitoringPolicy: builder.mutation<MonitoringState, Partial<MonitoringPolicy>>({
      query: (patch) => ({ url: '/monitoring/policy', method: 'PUT', body: patch }),
      invalidatesTags: ['Settings', 'Item'],
    }),
    runDueDetailUpdates: builder.mutation<{ queued: number; queue: MonitoringState['queue'] }, void>({
      query: () => ({ url: '/monitoring/detail/due', method: 'POST' }),
      invalidatesTags: ['Item'],
    }),
  }),
});

export const { useGetMonitoringPolicyQuery, useSetMonitoringPolicyMutation, useRunDueDetailUpdatesMutation } =
  monitoringApi;
