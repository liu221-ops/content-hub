import { api } from './base';

export interface LlmEndpointView {
  id: string;
  name: string;
  baseUrl: string;
  model: string;
  keyHint: string;
}

export type LlmRole = 'light' | 'deep' | 'fallback';

export interface LlmConfigView {
  endpoints: LlmEndpointView[];
  roles: Record<LlmRole, string | null>;
}

export interface LlmUsageRow {
  role: string;
  endpoint_name: string;
  model: string;
  calls: number;
  prompt_tokens: number;
  completion_tokens: number;
}

export interface LlmTestResult {
  ok: boolean;
  ms: number;
  model: string;
  error?: string;
}

export const llmApi = api.injectEndpoints({
  endpoints: (builder) => ({
    getLlmConfig: builder.query<LlmConfigView, void>({ query: () => '/llm/config', providesTags: ['Settings'] }),
    saveLlmEndpoint: builder.mutation<
      LlmEndpointView,
      { id?: string; name: string; baseUrl: string; apiKey?: string; model: string }
    >({
      query: (body) => ({ url: '/llm/endpoints', method: 'PUT', body }),
      invalidatesTags: ['Settings'],
    }),
    deleteLlmEndpoint: builder.mutation<LlmConfigView, string>({
      query: (id) => ({ url: `/llm/endpoints/${id}`, method: 'DELETE' }),
      invalidatesTags: ['Settings'],
    }),
    setLlmRoles: builder.mutation<LlmConfigView, Partial<Record<LlmRole, string | null>>>({
      query: (body) => ({ url: '/llm/roles', method: 'PUT', body }),
      invalidatesTags: ['Settings'],
    }),
    testLlmEndpoint: builder.mutation<LlmTestResult, string>({
      query: (id) => ({ url: `/llm/endpoints/${id}/test`, method: 'POST' }),
    }),
    getLlmUsage: builder.query<LlmUsageRow[], void>({ query: () => '/llm/usage', providesTags: ['Settings'] }),
  }),
});

export const {
  useGetLlmConfigQuery,
  useSaveLlmEndpointMutation,
  useDeleteLlmEndpointMutation,
  useSetLlmRolesMutation,
  useTestLlmEndpointMutation,
  useGetLlmUsageQuery,
} = llmApi;
