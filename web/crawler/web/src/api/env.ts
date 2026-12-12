import type { EnvStatus } from '@shared/types';
import { api } from './base';

export const envApi = api.injectEndpoints({
  endpoints: (builder) => ({
    getEnv: builder.query<EnvStatus, void>({ query: () => '/env', providesTags: ['Env'] }),
  }),
});

export const { useGetEnvQuery } = envApi;
