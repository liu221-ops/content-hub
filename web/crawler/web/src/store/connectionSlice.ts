import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { ServerEvent } from '@shared/types';

export type ConnectionStatus = 'connecting' | 'connected' | 'disconnected';

interface ConnectionState {
  status: ConnectionStatus;
  lastEventAt: string | null;
  dataAsOf: string | null;
  hostGuidance: { action: string; message: string; status: 'waiting' | 'done' } | null;
}

const initialState: ConnectionState = {
  status: 'connecting',
  lastEventAt: null,
  dataAsOf: null,
  hostGuidance: null,
};

const connectionSlice = createSlice({
  name: 'connection',
  initialState,
  reducers: {
    setStatus(state, action: PayloadAction<ConnectionStatus>) {
      state.status = action.payload;
    },
    eventReceived(state, action: PayloadAction<ServerEvent>) {
      const event = action.payload;
      state.lastEventAt = event.ts;
      if (event.type === 'status' && event.dataAsOf) state.dataAsOf = event.dataAsOf;
      if (event.type === 'collect.run' || event.type === 'analysis.run') state.dataAsOf = event.ts;
      if (event.type === 'host.guidance') {
        state.hostGuidance =
          event.status === 'done' ? null : { action: event.action, message: event.message, status: event.status };
      }
    },
  },
});

export const { setStatus, eventReceived } = connectionSlice.actions;
export default connectionSlice.reducer;
