import { api } from './base';

export interface MediaCacheState {
  bytes: number;
  files: number;
  quotaBytes: number;
  quotaGb: number;
  queue: { queued: number; working: boolean };
}

export const mediaApi = api.injectEndpoints({
  endpoints: (builder) => ({
    getMediaCache: builder.query<MediaCacheState, void>({ query: () => '/media/cache', providesTags: ['Media'] }),
    setMediaQuota: builder.mutation<MediaCacheState, number>({
      query: (gb) => ({ url: '/media/quota', method: 'PUT', body: { gb } }),
      invalidatesTags: ['Media'],
    }),
    clearMediaCache: builder.mutation<MediaCacheState & { cleared: number }, void>({
      query: () => ({ url: '/media/cache/clear', method: 'POST' }),
      invalidatesTags: ['Media', 'Item'],
    }),
    downloadItem: builder.mutation<{ queued: boolean }, number>({
      query: (id) => ({ url: `/items/${id}/download`, method: 'POST' }),
      invalidatesTags: ['Item', 'Media'],
    }),
  }),
});

export const { useGetMediaCacheQuery, useSetMediaQuotaMutation, useClearMediaCacheMutation, useDownloadItemMutation } =
  mediaApi;
