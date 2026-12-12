import { useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Divider,
  FormControlLabel,
  LinearProgress,
  List,
  ListItem,
  ListItemText,
  Paper,
  Stack,
  Switch,
  Tab,
  Tabs,
  Typography,
} from '@mui/material';
import {
  useGetAccessStatusQuery,
  useGetPairingQrQuery,
  useRegenerateTokenMutation,
  useSetLanMutation,
} from '../api/access';
import PagePlaceholder from '../components/PagePlaceholder';
import AsrPanel from './settings/AsrPanel';
import MonitoringPanel from './settings/MonitoringPanel';
import LlmPanel from './settings/LlmPanel';

function AccessPanel() {
  const { data: status, isLoading } = useGetAccessStatusQuery();
  const [setLan, { isLoading: lanBusy }] = useSetLanMutation();
  const [regenerateToken, { isLoading: regenBusy }] = useRegenerateTokenMutation();
  const [showQr, setShowQr] = useState(false);
  const [confirmRegen, setConfirmRegen] = useState(false);
  const { data: qr } = useGetPairingQrQuery(undefined, { skip: !showQr || !status?.lanEnabled });

  if (isLoading || !status) return <LinearProgress />;

  return (
    <Stack spacing={2}>
      <Alert severity="info">
        服务默认仅监听本机（127.0.0.1）。开启局域网访问后，同一 Wi-Fi 下的手机浏览器可扫码配对访问。
      </Alert>
      <Paper sx={{ p: 2 }}>
        <FormControlLabel
          control={
            <Switch
              checked={status.lanEnabled}
              disabled={lanBusy}
              onChange={(event) => void setLan(event.target.checked)}
            />
          }
          label="启用局域网访问（绑定局域网地址，强制访问令牌）"
        />
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
          本机地址：{status.localUrl} · 监听 {status.listenHost}:{status.port}
        </Typography>
        {status.lanEnabled && (
          <Typography variant="body2" color="text.secondary">
            局域网地址：{status.lanUrls.join(' / ') || '未检测到局域网地址'}
          </Typography>
        )}
      </Paper>

      <Paper sx={{ p: 2 }}>
        <Typography variant="h6" gutterBottom>
          访问令牌
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
          当前令牌前缀：{status.tokenHint}…（完整令牌见服务启动日志）
        </Typography>
        <Button color="error" variant="outlined" disabled={regenBusy} onClick={() => setConfirmRegen(true)}>
          重新生成令牌
        </Button>
      </Paper>

      <Paper sx={{ p: 2 }}>
        <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }}>
          <Typography variant="h6">手机配对</Typography>
          <Chip size="small" color={status.lanEnabled ? 'success' : 'warning'} label={status.lanEnabled ? '可配对' : '需先开启局域网'} />
        </Stack>
        <Button variant="contained" disabled={!status.lanEnabled} onClick={() => setShowQr((value) => !value)}>
          {showQr ? '隐藏配对二维码' : '显示手机配对二维码'}
        </Button>
        {showQr && qr?.dataUrl && (
          <Box sx={{ mt: 2 }}>
            <Box component="img" src={qr.dataUrl} alt="手机配对二维码" sx={{ width: 240, height: 240 }} />
            <Typography variant="body2" color="text.secondary">
              配对码 {qr.status.pairing?.code} · 有效期至 {qr.status.pairing ? new Date(qr.status.pairing.expiresAt).toLocaleTimeString('zh-CN') : '—'}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {qr.url}
            </Typography>
          </Box>
        )}
        <Divider sx={{ my: 2 }} />
        <Typography variant="body2" color="text.secondary">
          已配对设备（{status.pairedDevices.length}）
        </Typography>
        <List dense>
          {status.pairedDevices.map((device) => (
            <ListItem key={device.id} disableGutters>
              <ListItemText
                primary={device.label}
                secondary={new Date(device.pairedAt).toLocaleString('zh-CN')}
                primaryTypographyProps={{ variant: 'body2', noWrap: true }}
              />
            </ListItem>
          ))}
        </List>
      </Paper>

      <Dialog open={confirmRegen} onClose={() => setConfirmRegen(false)}>
        <DialogTitle>重新生成访问令牌？</DialogTitle>
        <DialogContent>
          <DialogContentText>
            重新生成后，全部已配对设备会立即断开，需要重新扫码或重新输入令牌。
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmRegen(false)}>取消</Button>
          <Button
            color="error"
            variant="contained"
            disabled={regenBusy}
            onClick={() => {
              void regenerateToken().then(() => setConfirmRegen(false));
            }}
          >
            确认重新生成
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}

export default function SettingsPage() {
  const [tab, setTab] = useState(0);

  return (
    <Box>
      <Typography variant="h5" sx={{ mb: 2 }}>
        设置
      </Typography>
      <Tabs value={tab} onChange={(_, value) => setTab(value)} variant="scrollable" scrollButtons="auto" sx={{ mb: 2 }}>
        <Tab label="访问与配对" />
        <Tab label="模型配置" />
        <Tab label="语音识别" />
        <Tab label="监控策略" />
        <Tab label="通用" />
      </Tabs>
      {tab === 0 && <AccessPanel />}
      {tab === 1 && <LlmPanel />}
      {tab === 2 && <AsrPanel />}
      {tab === 3 && <MonitoringPanel />}
      {tab === 4 && <PagePlaceholder title="通用" description="缓存配额与采集频率上限将在 P2/P4 落地。" />}
    </Box>
  );
}
