import type { CollectRun } from '@shared/types';
import { api } from './base';

export interface CollectQueueState {
  queued: number;
  working: boolean;
  blockedUntil: string | null;
}

export const runsApi = api.injectEndpoints({
  endpoints: (builder) => ({
    getRuns: builder.query<CollectRun[], number | void>({
      query: (limit) => ({ url: '/runs', params: limit ? { limit } : undefined }),
      providesTags: ['Run'],
    }),
    getCollectQueue: builder.query<CollectQueueState, void>({
      query: () => '/collect/queue',
      providesTags: ['Run'],
    }),
    collectAccount: builder.mutation<CollectRun, number>({
      query: (id) => ({ url: `/accounts/${id}/collect`, method: 'POST' }),
      invalidatesTags: ['Run'],
    }),
    collectDue: builder.mutation<CollectRun[], void>({
      query: () => ({ url: '/collect/due', method: 'POST' }),
      invalidatesTags: ['Run'],
    }),
  }),
});

export const { useGetRunsQuery, useGetCollectQueueQuery, useCollectAccountMutation, useCollectDueMutation } = runsApi;
