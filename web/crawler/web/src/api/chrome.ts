import { api } from './base';

export interface LoginState {
  loggedIn: boolean;
  blocked: boolean;
  url: string;
}

export interface ChromeStatus {
  available: boolean;
  running: boolean;
  site: string | null;
  login: LoginState | null;
  error: string | null;
}

export const chromeApi = api.injectEndpoints({
  endpoints: (builder) => ({
    getChromeStatus: builder.query<ChromeStatus, boolean>({
      query: (probe) => `/chrome/status${probe ? '?probe=1' : ''}`,
      providesTags: ['Env'],
    }),
    openLogin: builder.mutation<{ ok: boolean }, void>({
      query: () => ({ url: '/chrome/open-login', method: 'POST' }),
      invalidatesTags: ['Env'],
    }),
  }),
});

export const { useGetChromeStatusQuery, useLazyGetChromeStatusQuery, useOpenLoginMutation } = chromeApi;
