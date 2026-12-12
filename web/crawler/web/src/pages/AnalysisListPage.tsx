import { useEffect, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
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
  FormControl,
  InputLabel,
  LinearProgress,
  Link,
  MenuItem,
  Paper,
  Select,
  Stack,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Tabs,
  TextField,
  Typography,
  useMediaQuery,
} from '@mui/material';
import { useTheme } from '@mui/material/styles';
import type { ContentItem } from '@shared/types';
import { useGetAccountsQuery } from '../api/accounts';
import { useAnalyzeItemMutation } from '../api/analysis';
import { getToken } from '../api/base';
import { useGetItemsQuery, useAddManualItemMutation } from '../api/items';
import {
  useClearMediaCacheMutation,
  useDownloadItemMutation,
  useGetMediaCacheQuery,
  useSetMediaQuotaMutation,
} from '../api/media';

const ANALYSIS_LABEL: Record<string, { label: string; color: 'default' | 'info' | 'success' | 'warning' | 'error' }> = {
  none: { label: '未分析', color: 'default' },
  queued: { label: '排队中', color: 'default' },
  running: { label: '分析中', color: 'info' },
  partial: { label: '部分降级', color: 'warning' },
  done: { label: '已分析', color: 'success' },
  failed: { label: '失败', color: 'error' },
};

const CACHE_LABEL: Record<string, { label: string; color: 'default' | 'info' | 'success' | 'warning' | 'error' }> = {
  none: { label: '未缓存', color: 'default' },
  downloading: { label: '下载中', color: 'info' },
  cached: { label: '已缓存', color: 'success' },
  evicted: { label: '已淘汰', color: 'warning' },
  failed: { label: '下载失败', color: 'error' },
};

function previewUrl(itemId: number): string {
  return `/api/media/preview?itemId=${itemId}&token=${encodeURIComponent(getToken() ?? '')}`;
}

function artifactUrl(itemId: number, kind: string): string {
  return `/api/media/artifact?itemId=${itemId}&kind=${kind}&token=${encodeURIComponent(getToken() ?? '')}`;
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

function formatCount(value: number | null): string {
  if (value === null) return '—';
  if (value >= 100_000_000) return `${(value / 100_000_000).toFixed(1)}亿`;
  if (value >= 10_000) return `${(value / 10_000).toFixed(1)}万`;
  return String(value);
}

function MonitorChip({ item }: { item: ContentItem }) {
  if (item.monitorState === 'removed') return <Chip size="small" label="已移除" />;
  return (
    <Chip
      size="small"
      color="info"
      label={item.monitorDaysLeft === null ? '监控中' : `监控中 · 剩余 ${item.monitorDaysLeft} 天`}
    />
  );
}

function ItemTable({ items }: { items: ContentItem[] }) {
  const [downloadItem, { isLoading: downloading }] = useDownloadItemMutation();
  const [analyzeItem, { isLoading: analyzing }] = useAnalyzeItemMutation();

  return (
    <Table size="small">
      <TableHead>
        <TableRow>
          <TableCell>作品</TableCell>
          <TableCell>账号</TableCell>
          <TableCell>发布时间</TableCell>
          <TableCell>赞/评/藏/转</TableCell>
          <TableCell>相对热度</TableCell>
          <TableCell>详情抓取</TableCell>
          <TableCell>监控</TableCell>
          <TableCell>分析状态</TableCell>
          <TableCell>缓存</TableCell>
          <TableCell>操作</TableCell>
        </TableRow>
      </TableHead>
      <TableBody>
        {items.map((item) => {
          const analysis = ANALYSIS_LABEL[item.analysisState] ?? { label: item.analysisState, color: 'default' as const };
          const cache = CACHE_LABEL[item.cacheState] ?? { label: item.cacheState, color: 'default' as const };
          return (
            <TableRow key={item.id} hover>
              <TableCell sx={{ maxWidth: 320 }}>
                <Stack direction="row" spacing={1} alignItems="center">
                  {item.isTop && <Chip size="small" label="置顶" />}
                  {item.lifecycle === 'breakout' && <Chip size="small" color="error" label="爆款" />}
                  {item.isHot && <Chip size="small" color="warning" label="热门" />}
                  <Link href={item.url} target="_blank" rel="noreferrer" underline="hover">
                    {item.title || item.platformId}
                  </Link>
                </Stack>
              </TableCell>
              <TableCell>{item.accountName || '—'}</TableCell>
              <TableCell>{item.publishedAt ? new Date(item.publishedAt).toLocaleString('zh-CN') : '—'}</TableCell>
              <TableCell>
                {formatCount(item.metrics.like)}/{formatCount(item.metrics.comment)}/{formatCount(item.metrics.collect)}/
                {formatCount(item.metrics.share)}
              </TableCell>
              <TableCell>
                {item.relativeHeat === null ? '—' : `${item.relativeHeat.toFixed(1)}×`}
              </TableCell>
              <TableCell>
                {item.detailFetchedAt ? new Date(item.detailFetchedAt).toLocaleString('zh-CN') : '—'}
              </TableCell>
              <TableCell>
                <MonitorChip item={item} />
              </TableCell>
              <TableCell>
                <Chip size="small" color={analysis.color} label={analysis.label} />
              </TableCell>
              <TableCell>
                <Chip size="small" color={cache.color} label={cache.label} />
              </TableCell>
              <TableCell>
                <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                  {item.cacheState === 'cached' && (
                    <Link href={previewUrl(item.id)} target="_blank" rel="noreferrer" underline="hover">
                      播放
                    </Link>
                  )}
                  {item.artifacts.includes('cover') && (
                    <Link href={artifactUrl(item.id, 'cover')} target="_blank" rel="noreferrer" underline="hover">
                      封面
                    </Link>
                  )}
                  {item.artifacts.includes('first10s') && (
                    <Link href={artifactUrl(item.id, 'first10s')} target="_blank" rel="noreferrer" underline="hover">
                      前10秒
                    </Link>
                  )}
                  {item.cacheState !== 'cached' && (
                    <Button
                      size="small"
                      variant="outlined"
                      disabled={downloading || item.cacheState === 'downloading'}
                      onClick={() => void downloadItem(item.id)}
                    >
                      下载
                    </Button>
                  )}
                  {item.cacheState === 'cached' && item.analysisState === 'none' && (
                    <Button size="small" variant="outlined" disabled={analyzing} onClick={() => void analyzeItem(item.id)}>
                      分析
                    </Button>
                  )}
                  {(item.analysisState === 'done' || item.analysisState === 'partial') && (
                    <Link component={RouterLink} to={`/analysis/${item.id}`} underline="hover">
                      看报告
                    </Link>
                  )}
                </Stack>
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

function ItemCards({ items }: { items: ContentItem[] }) {
  const [downloadItem, { isLoading: downloading }] = useDownloadItemMutation();
  const [analyzeItem, { isLoading: analyzing }] = useAnalyzeItemMutation();

  return (
    <Stack spacing={1}>
      {items.map((item) => {
        const analysis = ANALYSIS_LABEL[item.analysisState] ?? { label: item.analysisState, color: 'default' as const };
        const cache = CACHE_LABEL[item.cacheState] ?? { label: item.cacheState, color: 'default' as const };
        return (
          <Paper key={item.id} variant="outlined" sx={{ p: 1.5 }}>
            <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
              {item.isTop && <Chip size="small" label="置顶" />}
              {item.lifecycle === 'breakout' && <Chip size="small" color="error" label="爆款" />}
              {item.isHot && <Chip size="small" color="warning" label="热门" />}
              <MonitorChip item={item} />
              <Chip size="small" color={analysis.color} label={analysis.label} />
              <Chip size="small" color={cache.color} label={cache.label} />
            </Stack>
            <Typography variant="body2" sx={{ mt: 1, wordBreak: 'break-word' }}>
              <Link href={item.url} target="_blank" rel="noreferrer" underline="hover">
                {item.title || item.platformId}
              </Link>
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {item.accountName || '—'} · {item.publishedAt ? new Date(item.publishedAt).toLocaleDateString('zh-CN') : '—'}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              赞 {formatCount(item.metrics.like)} / 评 {formatCount(item.metrics.comment)} / 藏{' '}
              {formatCount(item.metrics.collect)} / 转 {formatCount(item.metrics.share)} · 相对热度{' '}
              {item.relativeHeat === null ? '—' : `${item.relativeHeat.toFixed(1)}×`}
            </Typography>
            <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap sx={{ mt: 1 }}>
              {item.cacheState === 'cached' && (
                <Link href={previewUrl(item.id)} target="_blank" rel="noreferrer" underline="hover">
                  播放
                </Link>
              )}
              {item.artifacts.includes('cover') && (
                <Link href={artifactUrl(item.id, 'cover')} target="_blank" rel="noreferrer" underline="hover">
                  封面
                </Link>
              )}
              {item.artifacts.includes('first10s') && (
                <Link href={artifactUrl(item.id, 'first10s')} target="_blank" rel="noreferrer" underline="hover">
                  前10秒
                </Link>
              )}
              {item.cacheState !== 'cached' && (
                <Button
                  size="small"
                  variant="outlined"
                  disabled={downloading || item.cacheState === 'downloading'}
                  onClick={() => void downloadItem(item.id)}
                >
                  下载
                </Button>
              )}
              {item.cacheState === 'cached' && item.analysisState === 'none' && (
                <Button size="small" variant="outlined" disabled={analyzing} onClick={() => void analyzeItem(item.id)}>
                  分析
                </Button>
              )}
              {(item.analysisState === 'done' || item.analysisState === 'partial') && (
                <Link component={RouterLink} to={`/analysis/${item.id}`} underline="hover">
                  看报告
                </Link>
              )}
            </Stack>
          </Paper>
        );
      })}
    </Stack>
  );
}

function MediaCacheCard() {
  const { data: cache } = useGetMediaCacheQuery();
  const [setQuota, { isLoading: saving }] = useSetMediaQuotaMutation();
  const [clearCache, { isLoading: clearing }] = useClearMediaCacheMutation();
  const [quotaInput, setQuotaInput] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);

  const usageRatio = cache ? Math.min(cache.bytes / cache.quotaBytes, 1) : 0;

  return (
    <Paper sx={{ p: 2 }}>
      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }} flexWrap="wrap" useFlexGap>
        <Typography variant="h6">媒体缓存</Typography>
        {cache && (
          <Chip
            size="small"
            color={usageRatio > 0.9 ? 'warning' : 'default'}
            label={`${formatBytes(cache.bytes)} / ${cache.quotaGb} GB · ${cache.files} 个文件`}
          />
        )}
        {cache?.queue.working && <Chip size="small" color="info" label={`下载中（待执行 ${cache.queue.queued}）`} />}
      </Stack>
      <LinearProgress variant="determinate" value={usageRatio * 100} sx={{ mb: 2 }} />
      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
        <TextField
          size="small"
          type="number"
          label="配额（GB）"
          value={quotaInput}
          onChange={(event) => setQuotaInput(event.target.value)}
          sx={{ width: 140 }}
        />
        <Button
          size="small"
          variant="outlined"
          disabled={saving || Number(quotaInput) < 1}
          onClick={() => void setQuota(Number(quotaInput))}
        >
          保存配额
        </Button>
        <Box sx={{ flexGrow: 1 }} />
        <Button size="small" color="error" disabled={clearing || !cache?.files} onClick={() => setConfirmOpen(true)}>
          一键清空
        </Button>
      </Stack>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
        缓存仅供本机分析参考，不可用于发布；超出配额按最近最少使用淘汰，补分析时未命中会重新下载。
      </Typography>

      <Dialog open={confirmOpen} onClose={() => setConfirmOpen(false)}>
        <DialogTitle>清空媒体缓存？</DialogTitle>
        <DialogContent>
          <DialogContentText>
            将删除全部已缓存视频（{cache ? formatBytes(cache.bytes) : ''}），已缓存作品会回到「未缓存」，需要时重新下载。
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmOpen(false)}>取消</Button>
          <Button
            color="error"
            disabled={clearing}
            onClick={() => {
              void clearCache();
              setConfirmOpen(false);
            }}
          >
            清空
          </Button>
        </DialogActions>
      </Dialog>
    </Paper>
  );
}

function AddVideoDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [input, setInput] = useState('');
  const [addVideo, { isLoading, error }] = useAddManualItemMutation();

  const submit = async (): Promise<void> => {
    const result = await addVideo(input);
    if ('data' in result) {
      setInput('');
      onClose();
    }
  };

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>添加视频</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <TextField
            label="视频链接或分享口令"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder="https://www.douyin.com/video/... 或 v.douyin.com/..."
            fullWidth
            size="small"
            required
          />
          <Typography variant="body2" color="text.secondary">
            解析后立即抓一次详情并下载视频，进入视频数据监控库（7 天窗口内每日更新详情）。
          </Typography>
          {error && <Alert severity="error">无法识别该视频链接，或详情页出现验证码 / 风控。</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>取消</Button>
        <Button variant="contained" disabled={isLoading || input.trim().length < 3} onClick={() => void submit()}>
          {isLoading ? '解析中…' : '添加'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export default function AnalysisListPage() {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));
  const [accountId, setAccountId] = useState<number | undefined>(undefined);
  const [view, setView] = useState<'' | 'breakout' | 'analyzed'>('');
  const [monitor, setMonitor] = useState<'' | 'monitoring' | 'removed'>('');
  const [sort, setSort] = useState<'published' | 'heat'>('published');
  const [searchInput, setSearchInput] = useState('');
  const [q, setQ] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const { data: accounts } = useGetAccountsQuery();
  const { data, isLoading } = useGetItemsQuery({
    accountId,
    lifecycle: view === 'breakout' ? 'breakout' : undefined,
    analyzed: view === 'analyzed' ? true : undefined,
    monitor: monitor === '' ? undefined : monitor,
    q: q || undefined,
    sort,
    limit: 100,
  });

  useEffect(() => {
    const timer = setTimeout(() => setQ(searchInput.trim()), 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  return (
    <Box>
      <Typography variant="h5" sx={{ mb: 2 }}>
        视频拆解 · 作品库
      </Typography>
      <Stack spacing={2}>
        <MediaCacheCard />
        <Paper sx={{ p: 2 }}>
        <Stack direction="row" spacing={2} alignItems="center" sx={{ mb: 2 }} flexWrap="wrap" useFlexGap>
          <Tabs
            value={view}
            onChange={(_event, next: '' | 'breakout' | 'analyzed') => setView(next)}
            variant="scrollable"
            scrollButtons="auto"
          >
            <Tab value="breakout" label="爆款作品" />
            <Tab value="" label="全部作品" />
            <Tab value="analyzed" label="已分析" />
          </Tabs>
          <FormControl size="small" sx={{ minWidth: 200 }}>
            <InputLabel id="account-filter-label">账号</InputLabel>
            <Select
              labelId="account-filter-label"
              label="账号"
              value={accountId ?? ''}
              onChange={(event) => {
                const next = event.target.value as number | string;
                setAccountId(next === '' ? undefined : Number(next));
              }}
            >
              <MenuItem value="">全部账号</MenuItem>
              {(accounts ?? []).map((account) => (
                <MenuItem key={account.id} value={account.id}>
                  {account.name || account.platformId}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          <FormControl size="small" sx={{ minWidth: 140 }}>
            <InputLabel id="monitor-filter-label">监控状态</InputLabel>
            <Select
              labelId="monitor-filter-label"
              label="监控状态"
              value={monitor}
              onChange={(event) => setMonitor(event.target.value as '' | 'monitoring' | 'removed')}
            >
              <MenuItem value="">全部</MenuItem>
              <MenuItem value="monitoring">监控中</MenuItem>
              <MenuItem value="removed">已移除</MenuItem>
            </Select>
          </FormControl>
          <FormControl size="small" sx={{ minWidth: 140 }}>
            <InputLabel id="sort-label">排序</InputLabel>
            <Select
              labelId="sort-label"
              label="排序"
              value={sort}
              onChange={(event) => setSort(event.target.value as 'published' | 'heat')}
            >
              <MenuItem value="published">发布时间</MenuItem>
              <MenuItem value="heat">相对热度</MenuItem>
            </Select>
          </FormControl>
          <TextField
            size="small"
            type="search"
            label="搜索标题 / 账号"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            sx={{ minWidth: 180 }}
          />
          <Typography variant="body2" color="text.secondary">
            共 {data?.total ?? 0} 条
          </Typography>
          <Box sx={{ flexGrow: 1 }} />
          <Button variant="contained" size="small" onClick={() => setAddOpen(true)}>
            添加视频
          </Button>
        </Stack>

        {isLoading ? (
          <LinearProgress />
        ) : !data || data.items.length === 0 ? (
          <Alert severity="info">还没有入库作品。先在「抓取管理」添加账号并采集。</Alert>
        ) : isMobile ? (
          <ItemCards items={data.items} />
        ) : (
          <ItemTable items={data.items} />
        )}

        <Alert severity="info" sx={{ mt: 2 }}>
          指标缺失显示「—」（≠0）。监控中视频每日更新详情（默认 7 天窗口，点赞重点记录；&gt;1000 赞 2 次/日、≥1 万赞 4 次/日，可在设置调整）；移除后停止更新，快照 / 缓存 / 报告保留。热门（≥1 万赞）与爆款（发布 ≤72h 且相对热度 ≥3×）标记并存，均自动进入拆解，也可手动点「分析」。
        </Alert>
        </Paper>
      </Stack>
      <AddVideoDialog open={addOpen} onClose={() => setAddOpen(false)} />
    </Box>
  );
}
