import type { Account } from '@shared/types';
import { api } from './base';

export const accountsApi = api.injectEndpoints({
  endpoints: (builder) => ({
    getAccounts: builder.query<Account[], void>({ query: () => '/accounts', providesTags: ['Account'] }),
    addAccount: builder.mutation<Account, { input: string; domain?: string }>({
      query: (body) => ({ url: '/accounts', method: 'POST', body }),
      invalidatesTags: ['Account'],
    }),
    updateAccount: builder.mutation<Account, { id: number; enabled?: boolean; domain?: string }>({
      query: ({ id, ...body }) => ({ url: `/accounts/${id}`, method: 'PATCH', body }),
      invalidatesTags: ['Account'],
    }),
    deleteAccount: builder.mutation<{ ok: boolean }, number>({
      query: (id) => ({ url: `/accounts/${id}`, method: 'DELETE' }),
      invalidatesTags: ['Account'],
    }),
  }),
});

export const {
  useGetAccountsQuery,
  useAddAccountMutation,
  useUpdateAccountMutation,
  useDeleteAccountMutation,
} = accountsApi;
