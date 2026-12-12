import { createSlice } from '@reduxjs/toolkit';

export type AuthStatus = 'unknown' | 'authorized' | 'unauthorized';

interface AuthState {
  status: AuthStatus;
}

const initialState: AuthState = { status: 'unknown' };

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    setAuthorized(state) {
      state.status = 'authorized';
    },
    setUnauthorized(state) {
      state.status = 'unauthorized';
    },
  },
});

export const { setAuthorized, setUnauthorized } = authSlice.actions;
export default authSlice.reducer;
