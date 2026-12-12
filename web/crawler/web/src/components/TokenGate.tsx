import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert, Box, Button, Container, Paper, Stack, TextField, Typography } from '@mui/material';
import { useExchangePairingMutation } from '../api/access';
import { setToken } from '../api/base';
import { setAuthorized } from '../store/authSlice';
import { useAppDispatch } from '../store/hooks';

export default function TokenGate() {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const [pairCode] = useState(() => new URLSearchParams(window.location.search).get('pair'));
  const [manualToken, setManualToken] = useState('');
  const [exchange, { isLoading, error }] = useExchangePairingMutation();

  useEffect(() => {
    if (!pairCode) return;
    void exchange({ code: pairCode, label: navigator.userAgent.slice(0, 60) }).then((result) => {
      if ('data' in result && result.data) {
        setToken(result.data.token);
        dispatch(setAuthorized());
        navigate('/collection', { replace: true });
      }
    });
  }, [pairCode, exchange, dispatch, navigate]);

  const submitManual = (): void => {
    if (!manualToken.trim()) return;
    setToken(manualToken.trim());
    window.location.reload();
  };

  return (
    <Container maxWidth="sm" sx={{ py: 6 }}>
      <Paper sx={{ p: 3 }}>
        <Typography variant="h5" gutterBottom>
          配对访问
        </Typography>
        <Stack spacing={2}>
          {pairCode ? (
            <Alert severity={error ? 'error' : 'info'}>
              {error ? '配对码无效或已过期，请在电脑端重新生成二维码。' : '正在使用配对码连接工作台…'}
            </Alert>
          ) : (
            <Alert severity="info">
              手机请扫描「设置 → 访问与配对」中的二维码；电脑请打开服务启动日志中带 token 的地址。
            </Alert>
          )}
          <TextField
            label="访问令牌"
            value={manualToken}
            onChange={(event) => setManualToken(event.target.value)}
            placeholder="粘贴服务启动日志中的 token"
            fullWidth
            size="small"
            type="password"
          />
          <Box>
            <Button variant="contained" onClick={submitManual} disabled={isLoading || !manualToken.trim()}>
              使用令牌进入
            </Button>
          </Box>
          <Typography variant="body2" color="text.secondary">
            访问令牌只保存在本机浏览器；重新生成令牌后所有设备需要重新配对。
          </Typography>
        </Stack>
      </Paper>
    </Container>
  );
}
