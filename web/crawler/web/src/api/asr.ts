import { api } from './base';

export interface AsrProviderStatus {
  id: 'whisper-cpp' | 'python' | 'cloud';
  label: string;
  available: boolean;
  reason: string;
}

export interface AsrConfigView {
  whisperCpp: { binaryPath: string; modelPath: string };
  cloud: { baseUrl: string; model: string; keyHint: string };
}

export interface AsrState {
  config: AsrConfigView;
  providers: AsrProviderStatus[];
}

export const asrApi = api.injectEndpoints({
  endpoints: (builder) => ({
    getAsrConfig: builder.query<AsrState, void>({ query: () => '/asr/config', providesTags: ['Settings'] }),
    saveAsrConfig: builder.mutation<
      AsrState,
      { whisperCpp?: { binaryPath?: string; modelPath?: string }; cloud?: { baseUrl?: string; apiKey?: string; model?: string } }
    >({
      query: (body) => ({ url: '/asr/config', method: 'PUT', body }),
      invalidatesTags: ['Settings'],
    }),
  }),
});

export const { useGetAsrConfigQuery, useSaveAsrConfigMutation } = asrApi;
