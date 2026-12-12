import type { AccessStatus } from '@shared/types';
import { api } from './base';

interface PairingQr {
  url: string | null;
  dataUrl: string | null;
  status: AccessStatus;
}

export const accessApi = api.injectEndpoints({
  endpoints: (builder) => ({
    getAccessStatus: builder.query<AccessStatus, void>({ query: () => '/access/status', providesTags: ['Access'] }),
    setLan: builder.mutation<AccessStatus, boolean>({
      query: (enabled) => ({ url: '/access/lan', method: 'POST', body: { enabled } }),
      invalidatesTags: ['Access'],
    }),
    regenerateToken: builder.mutation<AccessStatus, void>({
      query: () => ({ url: '/access/token/regenerate', method: 'POST' }),
      invalidatesTags: ['Access'],
    }),
    createPairing: builder.mutation<AccessStatus, void>({
      query: () => ({ url: '/access/pairing', method: 'POST' }),
      invalidatesTags: ['Access'],
    }),
    getPairingQr: builder.query<PairingQr, void>({ query: () => '/access/qr', providesTags: ['Access'] }),
    exchangePairing: builder.mutation<{ token: string }, { code: string; label?: string }>({
      query: (body) => ({ url: '/pairing/exchange', method: 'POST', body }),
    }),
  }),
});

export const {
  useGetAccessStatusQuery,
  useSetLanMutation,
  useRegenerateTokenMutation,
  useCreatePairingMutation,
  useGetPairingQrQuery,
  useExchangePairingMutation,
} = accessApi;
