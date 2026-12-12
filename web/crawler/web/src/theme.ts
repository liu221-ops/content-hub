import { createTheme } from '@mui/material/styles';

export const theme = createTheme({
  palette: {
    primary: { main: '#1976D2', dark: '#0D47A1' },
    secondary: { main: '#009688' },
    success: { main: '#43A047' },
    warning: { main: '#FFA000' },
    error: { main: '#E53935' },
    background: { default: '#F5F7FA', paper: '#FFFFFF' },
    text: { primary: '#212121', secondary: '#757575' },
  },
  shape: { borderRadius: 8 },
  typography: {
    fontFamily: 'Roboto, "PingFang SC", "Microsoft YaHei", sans-serif',
    h5: { fontSize: 20, fontWeight: 600 },
    h6: { fontSize: 16, fontWeight: 600 },
    body1: { fontSize: 14 },
    body2: { fontSize: 12 },
  },
  components: {
    MuiPaper: { defaultProps: { elevation: 1 } },
    MuiButton: { defaultProps: { disableElevation: true } },
  },
});
