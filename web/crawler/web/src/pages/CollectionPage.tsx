import { useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  LinearProgress,
  Paper,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
  useMediaQuery,
} from '@mui/material';
import { useTheme } from '@mui/material/styles';
import type { Account } from '@shared/types';
import { useAddAccountMutation, useDeleteAccountMutation, useGetAccountsQuery, useUpdateAccountMutation } from '../api/accounts';
import { useGetChromeStatusQuery, useLazyGetChromeStatusQuery, useOpenLoginMutation } from '../api/chrome';
import { useGetEnvQuery } from '../api/env';
import { useCollectAccountMutation, useCollectDueMutation, useGetCollectQueueQuery, useGetRunsQuery } from '../api/runs';

function ChromeCard() {
  const { data: status } = useGetChromeStatusQuery(false);
  const [probe, { data: probeResult, isFetching: probing }] = useLazyGetChromeStatusQuery();
  const [openLogin, { isLoading: opening }] = useOpenLoginMutation();

  const login = probeResult?.login ?? status?.login ?? null;
  const loginLabel = !login ? '未检测' : login.blocked ? '风控/验证码' : login.loggedIn ? '已登录' : '未登录';
  const loginColor = !login ? 'default' : login.blocked ? 'error' : login.loggedIn ? 'success' : 'warning';

  return (
    <Paper sx={{ p: 2 }}>
      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }} flexWrap="wrap">
        <Typography variant="h6">专用 Chrome（登录态）</Typography>
        <Chip size="small" color={status?.running ? 'success' : 'default'} label={status?.running ? '已启动' : '未启动'} />
        <Chip size="small" color={loginColor} label={`抖音主站 ${loginLabel}`} />
      </Stack>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
        登录与扫码在宿主机的专用 Chrome 窗口完成；手机端发起时会显示宿主机引导并自动刷新状态。
      </Typography>
      {probeResult?.error && <Alert severity="error" sx={{ mb: 1 }}>体检失败：{probeResult.error}</Alert>}
      <Stack direction="row" spacing={1}>
        <Button variant="contained" size="small" disabled={opening} onClick={() => void openLogin()}>
          打开登录页
        </Button>
        <Button variant="outlined" size="small" disabled={probing} onClick={() => void probe(true)}>
          {probing ? '检测中…' : '登录失效体检'}
        </Button>
      </Stack>
    </Paper>
  );
}

function SourceCard() {
  return (
    <Paper sx={{ p: 2 }}>
      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }} flexWrap="wrap" useFlexGap>
        <Typography variant="h6">采集源</Typography>
        <Chip size="small" color="success" label="抖音 · 已接入" />
        <Chip size="small" label="小红书 / B 站 · 后置" />
      </Stack>
      <Typography variant="body2" color="text.secondary">
        仅读取公开可见内容，只解析渲染后的页面结构，不调用私有接口；单账号串行队列 + 随机抖动，命中验证码或风控立即退避并暂停队列。
        采集到的媒体仅作内部分析参考，不可用于发布。
      </Typography>
    </Paper>
  );
}

function EnvRow({ label, value, ok }: { label: string; value: string; ok: boolean }) {
  return (
    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ py: 0.5 }} alignItems={{ sm: 'center' }}>
      <Typography variant="body2" sx={{ minWidth: 120, fontWeight: 600 }}>
        {label}
      </Typography>
      <Chip size="small" color={ok ? 'success' : 'warning'} label={ok ? '可用' : '缺失'} />
      <Typography variant="body2" color="text.secondary" sx={{ wordBreak: 'break-all' }}>
        {value}
      </Typography>
    </Stack>
  );
}

function EnvCard() {
  const { data: env, isLoading } = useGetEnvQuery();

  return (
    <Paper sx={{ p: 2 }}>
      <Typography variant="h6" gutterBottom>
        环境健康
      </Typography>
      {isLoading || !env ? (
        <LinearProgress />
      ) : (
        <Box>
          <EnvRow label="Node" value={env.node.version} ok={env.node.ok} />
          <EnvRow label="专用 Chrome" value={env.chrome.path ?? '未找到 Chrome / Edge'} ok={Boolean(env.chrome.path)} />
          <EnvRow
            label="ffmpeg"
            value={env.ffmpeg.path ? `${env.ffmpeg.path}（${env.ffmpeg.source}）` : '未找到，媒体处理不可用'}
            ok={Boolean(env.ffmpeg.path)}
          />
          <EnvRow
            label="Python"
            value={env.python.path ? `${env.python.version} · ${env.python.path}` : '未找到，L1 与 ASR 加速将降级'}
            ok={Boolean(env.python.path)}
          />
          <EnvRow label="CDP 端口" value={String(env.cdpPort)} ok />
          <EnvRow label="数据目录" value={env.dataDir} ok />
        </Box>
      )}
    </Paper>
  );
}

function AddAccountDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [input, setInput] = useState('');
  const [domain, setDomain] = useState('');
  const [addAccount, { isLoading, error }] = useAddAccountMutation();

  const submit = async (): Promise<void> => {
    const result = await addAccount({ input, domain });
    if ('data' in result) {
      setInput('');
      setDomain('');
      onClose();
    }
  };

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>添加账号</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <TextField
            label="账号主页链接或分享口令"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder="https://www.douyin.com/user/... 或 v.douyin.com/..."
            fullWidth
            size="small"
            required
          />
          <TextField
            label="领域标签（可选）"
            value={domain}
            onChange={(event) => setDomain(event.target.value)}
            placeholder="AI 工具 / 效率 / 程序员生活"
            fullWidth
            size="small"
          />
          {error && <Alert severity="error">无法识别该链接，请粘贴抖音账号主页链接或分享口令。</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>取消</Button>
        <Button variant="contained" disabled={isLoading || input.trim().length < 3} onClick={() => void submit()}>
          添加
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function AccountActions({ account }: { account: Account }) {
  const [updateAccount] = useUpdateAccountMutation();
  const [deleteAccount] = useDeleteAccountMutation();
  const [collectAccount, { isLoading: collecting }] = useCollectAccountMutation();

  return (
    <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
      <Button size="small" variant="outlined" disabled={collecting} onClick={() => void collectAccount(account.id)}>
        {collecting ? '已入队' : '立即采集'}
      </Button>
      <FormControlLabel
        sx={{ m: 0 }}
        control={
          <Switch
            size="small"
            checked={account.enabled}
            onChange={(event) => void updateAccount({ id: account.id, enabled: event.target.checked })}
          />
        }
        label={account.enabled ? '启用' : '停用'}
      />
      <Button size="small" color="error" onClick={() => void deleteAccount(account.id)}>
        移除
      </Button>
    </Stack>
  );
}

const RUN_STATUS: Record<string, { label: string; color: 'default' | 'info' | 'success' | 'warning' | 'error' }> = {
  queued: { label: '排队中', color: 'default' },
  running: { label: '采集中', color: 'info' },
  success: { label: '成功', color: 'success' },
  failed: { label: '失败', color: 'error' },
  blocked: { label: '风控暂停', color: 'warning' },
};

function RunsCard() {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));
  const { data: runs } = useGetRunsQuery(30);
  const { data: queue } = useGetCollectQueueQuery();
  const [collectDue, { isLoading }] = useCollectDueMutation();

  return (
    <Paper sx={{ p: 2 }}>
      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }} flexWrap="wrap" useFlexGap>
        <Typography variant="h6">采集队列与记录</Typography>
        <Chip size="small" label={`待执行 ${queue?.queued ?? 0}`} />
        {queue?.working && <Chip size="small" color="info" label="执行中" />}
        {queue?.blockedUntil && (
          <Chip size="small" color="warning" label={`风控冷却至 ${new Date(queue.blockedUntil).toLocaleTimeString('zh-CN')}`} />
        )}
        <Box sx={{ flexGrow: 1 }} />
        <Button size="small" variant="outlined" disabled={isLoading} onClick={() => void collectDue()}>
          采集全部启用账号
        </Button>
      </Stack>
      {!runs || runs.length === 0 ? (
        <Alert severity="info">还没有采集记录。账号行点「立即采集」或等定时任务触发。</Alert>
      ) : isMobile ? (
        <Stack spacing={1}>
          {runs.map((run) => {
            const status = RUN_STATUS[run.status] ?? { label: run.status, color: 'default' as const };
            return (
              <Paper key={run.id} variant="outlined" sx={{ p: 1.5 }}>
                <Stack direction="row" spacing={1} alignItems="center">
                  <Typography variant="body2" fontWeight={600} sx={{ flexGrow: 1 }}>
                    {run.accountName || (run.accountId ? `#${run.accountId}` : '—')}
                  </Typography>
                  <Chip size="small" color={status.color} label={status.label} />
                </Stack>
                <Typography variant="body2" color="text.secondary">
                  {new Date(run.startedAt).toLocaleString('zh-CN')} · {run.source === 'scheduled' ? '定时' : '手动'} · 作品{' '}
                  {run.items}
                </Typography>
                {run.error && (
                  <Typography variant="body2" color="error">
                    {run.error}
                  </Typography>
                )}
              </Paper>
            );
          })}
        </Stack>
      ) : (
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>时间</TableCell>
              <TableCell>账号</TableCell>
              <TableCell>来源</TableCell>
              <TableCell>状态</TableCell>
              <TableCell>作品数</TableCell>
              <TableCell>说明</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {runs.map((run) => {
              const status = RUN_STATUS[run.status] ?? { label: run.status, color: 'default' as const };
              return (
                <TableRow key={run.id} hover>
                  <TableCell>{new Date(run.startedAt).toLocaleString('zh-CN')}</TableCell>
                  <TableCell>{run.accountName || (run.accountId ? `#${run.accountId}` : '—')}</TableCell>
                  <TableCell>{run.source === 'scheduled' ? '定时' : '手动'}</TableCell>
                  <TableCell>
                    <Chip size="small" color={status.color} label={status.label} />
                  </TableCell>
                  <TableCell>{run.items}</TableCell>
                  <TableCell>
                    <Typography variant="body2" color="text.secondary">
                      {run.error ?? '—'}
                    </Typography>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
    </Paper>
  );
}

function AccountTable({ accounts }: { accounts: Account[] }) {
  return (
    <Table size="small">
      <TableHead>
        <TableRow>
          <TableCell>账号</TableCell>
          <TableCell>粉丝</TableCell>
          <TableCell>领域</TableCell>
          <TableCell>基线（中位赞）</TableCell>
          <TableCell>采集频率</TableCell>
          <TableCell>最近成功</TableCell>
          <TableCell>操作</TableCell>
        </TableRow>
      </TableHead>
      <TableBody>
        {accounts.map((account) => (
          <TableRow key={account.id} hover>
            <TableCell>
              <Typography variant="body2">{account.name || account.platformId}</Typography>
              <Typography variant="body2" color="text.secondary" sx={{ wordBreak: 'break-all' }}>
                {account.url}
              </Typography>
            </TableCell>
            <TableCell>{account.followers ?? '—'}</TableCell>
            <TableCell>{account.domain || '—'}</TableCell>
            <TableCell>{account.baselineLikes ?? '—'}</TableCell>
            <TableCell>每日 {account.collectFreqPerDay} 次</TableCell>
            <TableCell>{account.lastSuccessAt ? new Date(account.lastSuccessAt).toLocaleString('zh-CN') : '—'}</TableCell>
            <TableCell>
              <AccountActions account={account} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function AccountCards({ accounts }: { accounts: Account[] }) {
  return (
    <Stack spacing={1}>
      {accounts.map((account) => (
        <Paper key={account.id} variant="outlined" sx={{ p: 1.5 }}>
          <Typography variant="body1" fontWeight={600}>
            {account.name || account.platformId}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            粉丝 {account.followers ?? '—'} · 领域 {account.domain || '—'} · 基线 {account.baselineLikes ?? '—'}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            最近成功 {account.lastSuccessAt ? new Date(account.lastSuccessAt).toLocaleString('zh-CN') : '—'}
          </Typography>
          <Box sx={{ mt: 1 }}>
            <AccountActions account={account} />
          </Box>
        </Paper>
      ))}
    </Stack>
  );
}

export default function CollectionPage() {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));
  const [dialogOpen, setDialogOpen] = useState(false);
  const { data: accounts, isLoading } = useGetAccountsQuery();

  return (
    <Box>
      <Typography variant="h5" sx={{ mb: 2 }}>
        抓取管理
      </Typography>
      <Stack spacing={2}>
        <SourceCard />
        <Paper sx={{ p: 2 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
            <Typography variant="h6">账号库（他人）</Typography>
            <Button variant="contained" size="small" onClick={() => setDialogOpen(true)}>
              添加账号
            </Button>
          </Stack>
          {isLoading ? (
            <LinearProgress />
          ) : !accounts || accounts.length === 0 ? (
            <Alert severity="info">还没有跟踪账号，粘贴抖音账号主页链接开始。</Alert>
          ) : isMobile ? (
            <AccountCards accounts={accounts} />
          ) : (
            <AccountTable accounts={accounts} />
          )}
          <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
            新增博主首抓最新 20 条 + 置顶视频，全量下载入视频数据监控库；之后每日监测新增视频并下载入库；手动添加的单视频地址同样入库。入库视频每日更新详情，默认 7 天窗口后移出监控（数据保留）。
          </Typography>
        </Paper>
        <RunsCard />
        <ChromeCard />
        <EnvCard />
      </Stack>
      <AddAccountDialog open={dialogOpen} onClose={() => setDialogOpen(false)} />
    </Box>
  );
}
