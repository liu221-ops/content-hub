import type { ContentItem, ItemDetailSnapshot } from '@shared/types';
import { api } from './base';

export interface ItemsResponse {
  items: ContentItem[];
  total: number;
}

export interface ItemSnapshotsResponse {
  snapshots: ItemDetailSnapshot[];
}

export interface ItemsQuery {
  accountId?: number;
  lifecycle?: string;
  monitor?: 'monitoring' | 'removed';
  hot?: boolean;
  analyzed?: boolean;
  q?: string;
  sort?: 'heat' | 'published';
  limit?: number;
  offset?: number;
}

export interface ManualItemResult {
  itemId: number;
  isNew: boolean;
  queued: boolean;
}

export const itemsApi = api.injectEndpoints({
  endpoints: (builder) => ({
    getItems: builder.query<ItemsResponse, ItemsQuery | void>({
      query: (params) => ({ url: '/items', params: params ?? undefined }),
      providesTags: ['Item'],
    }),
    getItem: builder.query<ContentItem, number>({
      query: (id) => `/items/${id}`,
      providesTags: ['Item'],
    }),
    getItemSnapshots: builder.query<ItemSnapshotsResponse, number>({
      query: (id) => `/items/${id}/snapshots`,
      providesTags: ['Item'],
    }),
    addManualItem: builder.mutation<ManualItemResult, string>({
      query: (url) => ({ url: '/items/manual', method: 'POST', body: { url } }),
      invalidatesTags: ['Item', 'Media'],
    }),
  }),
});

export const { useGetItemsQuery, useGetItemQuery, useGetItemSnapshotsQuery, useAddManualItemMutation } = itemsApi;
