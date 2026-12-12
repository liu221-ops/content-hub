import type { AnalysisReport, AnalysisReportMeta, AnalysisRun } from '@shared/types';
import { api } from './base';

export interface ItemReportsResponse {
  reports: AnalysisReportMeta[];
  latest: AnalysisReport | null;
}

export interface AnalysisRunsResponse {
  runs: AnalysisRun[];
  queue: { queued: number; active: number };
}

export const analysisApi = api.injectEndpoints({
  endpoints: (builder) => ({
    analyzeItem: builder.mutation<{ queued: boolean; runId?: number; reason?: string }, number>({
      query: (id) => ({ url: `/items/${id}/analyze`, method: 'POST' }),
      invalidatesTags: ['Item', 'Run'],
    }),
    getItemReports: builder.query<ItemReportsResponse, number>({
      query: (id) => `/items/${id}/reports`,
      providesTags: ['Report'],
    }),
    getReport: builder.query<AnalysisReport, number>({
      query: (id) => `/reports/${id}`,
      providesTags: ['Report'],
    }),
    getAnalysisRuns: builder.query<AnalysisRunsResponse, number | void>({
      query: (itemId) => ({ url: '/analysis/runs', params: itemId ? { itemId } : undefined }),
      providesTags: ['Run'],
    }),
  }),
});

export const { useAnalyzeItemMutation, useGetItemReportsQuery, useGetReportQuery, useGetAnalysisRunsQuery } =
  analysisApi;
