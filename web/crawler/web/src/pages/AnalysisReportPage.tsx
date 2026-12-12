import { useState } from 'react';
import { Link as RouterLink, useParams } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Chip,
  Divider,
  FormControl,
  InputLabel,
  LinearProgress,
  Link,
  List,
  ListItem,
  ListItemText,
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
  Typography,
} from '@mui/material';
import type { AnalysisReport, AnalysisSegment, TranscriptSegment } from '@shared/types';
import {
  useAnalyzeItemMutation,
  useGetAnalysisRunsQuery,
  useGetItemReportsQuery,
  useGetReportQuery,
} from '../api/analysis';
import { getToken } from '../api/base';
import { useGetItemQuery, useGetItemSnapshotsQuery } from '../api/items';

const SEGMENT_COLOR: Record<string, string> = {
  Hook: '#d32f2f',
  痛点: '#ed6c02',
  论证: '#0288d1',
  演示: '#2e7d32',
  反转: '#9c27b0',
  CTA: '#455a64',
};

function timecode(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

function formatCount(value: number | null): string {
  if (value === null) return '—';
  if (value >= 10_000) return `${(value / 10_000).toFixed(1)}万`;
  return String(value);
}

function mediaFileUrl(itemId: number): string {
  return `/api/media/file?itemId=${itemId}&token=${encodeURIComponent(getToken() ?? '')}`;
}

function previewUrl(itemId: number): string {
  return `/api/media/preview?itemId=${itemId}&token=${encodeURIComponent(getToken() ?? '')}`;
}

function artifactUrl(itemId: number, kind: string): string {
  return `/api/media/artifact?itemId=${itemId}&kind=${kind}&token=${encodeURIComponent(getToken() ?? '')}`;
}

function SegmentTimeline({ segments }: { segments: AnalysisSegment[] }) {
  const end = segments.at(-1)?.end ?? 0;
  if (end <= 0) return null;
  return (
    <Stack direction="row" sx={{ height: 12, borderRadius: 1, overflow: 'hidden', mb: 2 }}>
      {segments.map((segment, index) => (
        <Box
          key={`${segment.label}-${index}`}
          title={`${segment.label} ${timecode(segment.start)}–${timecode(segment.end)}`}
          sx={{
            flexGrow: Math.max(segment.end - segment.start, 0.1),
            bgcolor: SEGMENT_COLOR[segment.label] ?? 'grey.500',
          }}
        />
      ))}
    </Stack>
  );
}

function ReportTab({ report }: { report: AnalysisReport }) {
  const { report: content, segments } = report;
  return (
    <Stack spacing={2}>
      <Paper sx={{ p: 2 }}>
        <Typography variant="subtitle1" gutterBottom>
          一句话结论
        </Typography>
        <Typography variant="body1">{content.summary || '—'}</Typography>
        {content.structure && (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
            表达结构：{content.structure}
          </Typography>
        )}
      </Paper>

      <Paper sx={{ p: 2 }}>
        <Typography variant="subtitle1" gutterBottom>
          结构分段
        </Typography>
        <SegmentTimeline segments={segments} />
        {segments.length === 0 ? (
          <Alert severity="warning">轻量模型未给出有效分段，请查看转写原文。</Alert>
        ) : (
          <Box sx={{ overflowX: 'auto' }}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>时间码</TableCell>
                <TableCell>段落</TableCell>
                <TableCell>这段在做什么</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {segments.map((segment, index) => (
                <TableRow key={`${segment.label}-${index}`}>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>
                    {timecode(segment.start)}–{timecode(segment.end)}
                  </TableCell>
                  <TableCell>
                    <Chip size="small" label={segment.label} sx={{ bgcolor: SEGMENT_COLOR[segment.label], color: '#fff' }} />
                  </TableCell>
                  <TableCell>{segment.note || '—'}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          </Box>
        )}
      </Paper>

      <Paper sx={{ p: 2 }}>
        <Stack spacing={1.5}>
          {content.hooks.length > 0 && (
            <Box>
              <Typography variant="subtitle2">开头钩子</Typography>
              <List dense disablePadding>
                {content.hooks.map((hook) => (
                  <ListItem key={hook} disableGutters>
                    <ListItemText primary={`· ${hook}`} />
                  </ListItem>
                ))}
              </List>
            </Box>
          )}
          {content.reversals.length > 0 && (
            <Box>
              <Typography variant="subtitle2">反转 / 预期违背</Typography>
              <List dense disablePadding>
                {content.reversals.map((reversal) => (
                  <ListItem key={reversal} disableGutters>
                    <ListItemText primary={`· ${reversal}`} />
                  </ListItem>
                ))}
              </List>
            </Box>
          )}
          <Box>
            <Typography variant="subtitle2">行动号召（CTA）</Typography>
            <Typography variant="body2">{content.cta ?? '无'}</Typography>
          </Box>
          <Divider />
          {content.reusablePatterns.length > 0 && (
            <Box>
              <Typography variant="subtitle2">可复用套路</Typography>
              <List dense disablePadding>
                {content.reusablePatterns.map((pattern) => (
                  <ListItem key={pattern} disableGutters>
                    <ListItemText primary={`· ${pattern}`} />
                  </ListItem>
                ))}
              </List>
            </Box>
          )}
          {content.adaptationSuggestions.length > 0 && (
            <Box>
              <Typography variant="subtitle2">改编建议</Typography>
              <List dense disablePadding>
                {content.adaptationSuggestions.map((suggestion) => (
                  <ListItem key={suggestion} disableGutters>
                    <ListItemText primary={`· ${suggestion}`} />
                  </ListItem>
                ))}
              </List>
            </Box>
          )}
        </Stack>
      </Paper>

      {content.risks.length > 0 && (
        <Alert severity="warning">
          以下为模型标注的不确定点，需人工复核后再采信：
          <List dense disablePadding>
            {content.risks.map((risk) => (
              <ListItem key={risk} disableGutters>
                <ListItemText primary={`· ${risk}`} />
              </ListItem>
            ))}
          </List>
        </Alert>
      )}
      <Alert severity="info">
        L0 结论仅基于 ASR 转写与客观数据；场景切点、OCR 花字与能量曲线在「时间轴信号」页签，属于 L1 本地特征。
      </Alert>
    </Stack>
  );
}

function EnergyStrip({ energy }: { energy: { t: number; rms: number }[] }) {
  const peak = Math.max(...energy.map((point) => point.rms), 1e-6);
  return (
    <Stack direction="row" alignItems="flex-end" sx={{ height: 48, gap: '1px', mb: 2 }}>
      {energy.map((point) => (
        <Box
          key={point.t}
          title={`${timecode(point.t)} · ${point.rms.toFixed(3)}`}
          sx={{ flexGrow: 1, height: `${Math.max((point.rms / peak) * 100, 4)}%`, bgcolor: 'primary.main', opacity: 0.7 }}
        />
      ))}
    </Stack>
  );
}

function SignalsTab({ report }: { report: AnalysisReport }) {
  const features = report.features;
  if (!features) {
    return (
      <Alert severity="warning">
        L1 本地特征未生成：{report.degraded.map((entry) => entry.reason).join('；') || '未知原因'}。当前仅提供转写。
      </Alert>
    );
  }

  const transcript = report.transcript?.segments ?? [];
  const rows = transcript.map((segment) => ({
    segment,
    cuts: features.sceneCuts.filter((cut) => cut.t >= segment.start && cut.t < segment.end).length,
    ocr: features.ocr.filter((entry) => entry.t >= segment.start && entry.t < segment.end).map((entry) => entry.text),
    emotion: features.emotion.find((point) => point.t >= segment.start)?.label ?? '—',
  }));

  return (
    <Stack spacing={2}>
      <Paper sx={{ p: 2 }}>
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mb: 2 }}>
          <Chip size="small" label={`切镜 ${features.cutsPerMinute} 次/分钟`} />
          <Chip
            size="small"
            label={`中位镜头 ${features.medianShotSeconds === null ? '—' : `${features.medianShotSeconds}s`}`}
          />
          <Chip size="small" label={`OCR 花字 ${features.ocr.length} 条`} />
        </Stack>
        <Typography variant="subtitle2" gutterBottom>
          声学能量（逐秒）
        </Typography>
        <EnergyStrip energy={features.energy} />
        <Box sx={{ overflowX: 'auto' }}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>时间</TableCell>
              <TableCell>转写（ASR）</TableCell>
              <TableCell>场景切点</TableCell>
              <TableCell>OCR 花字</TableCell>
              <TableCell>能量</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={`${row.segment.start}-${row.segment.end}`}>
                <TableCell sx={{ whiteSpace: 'nowrap' }}>{timecode(row.segment.start)}</TableCell>
                <TableCell>{row.segment.text}</TableCell>
                <TableCell>{row.cuts > 0 ? `切 ×${row.cuts}` : '—'}</TableCell>
                <TableCell>{row.ocr.length > 0 ? row.ocr.join(' / ') : '—'}</TableCell>
                <TableCell>{row.emotion}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        </Box>
      </Paper>
      {report.degraded.length > 0 && (
        <Alert severity="warning">
          部分降级：{report.degraded.map((entry) => `${entry.layer} — ${entry.reason}`).join('；')}
        </Alert>
      )}
      <Alert severity="info">
        能量标签为声学能量的分位代理（平稳 / 上升 / 峰值），不是情绪识别；OCR 依赖 rapidocr-onnxruntime，缺失时该列降级。
      </Alert>
    </Stack>
  );
}

function TranscriptTab({ segments, provider }: { segments: TranscriptSegment[]; provider: string }) {
  return (
    <Paper sx={{ p: 2 }}>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
        转写来源：{provider} · {segments.length} 段
      </Typography>
      <Box sx={{ overflowX: 'auto' }}>
      <Table size="small">
        <TableBody>
          {segments.map((segment, index) => (
            <TableRow key={`${segment.start}-${index}`}>
              <TableCell sx={{ whiteSpace: 'nowrap', width: 110 }}>
                {timecode(segment.start)}–{timecode(segment.end)}
              </TableCell>
              <TableCell>{segment.text}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      </Box>
    </Paper>
  );
}

function RunsCard({ itemId }: { itemId: number }) {
  const { data } = useGetAnalysisRunsQuery(itemId);
  const runs = data?.runs ?? [];
  if (runs.length === 0) return null;
  return (
    <Paper sx={{ p: 2 }}>
      <Typography variant="subtitle2" gutterBottom>
        分析记录
      </Typography>
      <Box sx={{ overflowX: 'auto' }}>
      <Table size="small">
        <TableHead>
          <TableRow>
            <TableCell>开始</TableCell>
            <TableCell>来源</TableCell>
            <TableCell>状态</TableCell>
            <TableCell>耗时</TableCell>
            <TableCell>错误</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {runs.slice(0, 5).map((run) => (
            <TableRow key={run.id}>
              <TableCell>{new Date(run.startedAt).toLocaleString('zh-CN')}</TableCell>
              <TableCell>{run.source === 'breakout' ? '爆款自动' : '手动'}</TableCell>
              <TableCell>
                <Chip
                  size="small"
                  color={run.status === 'success' ? 'success' : run.status === 'failed' ? 'error' : 'info'}
                  label={run.status}
                />
              </TableCell>
              <TableCell>{run.durationMs === null ? '—' : `${(run.durationMs / 1000).toFixed(1)}s`}</TableCell>
              <TableCell sx={{ maxWidth: 320, wordBreak: 'break-all' }}>{run.error ?? '—'}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      </Box>
    </Paper>
  );
}

function SnapshotsTab({ itemId }: { itemId: number }) {
  const { data, isLoading } = useGetItemSnapshotsQuery(itemId);

  if (isLoading) return <LinearProgress />;
  const snapshots = data?.snapshots ?? [];
  if (snapshots.length === 0) return <Alert severity="info">还没有详情快照。</Alert>;

  return (
    <Paper sx={{ p: 2 }}>
      <Typography variant="subtitle1" gutterBottom>
        详情快照（每次抓取单独一条，不覆盖历史）
      </Typography>
      <Box sx={{ overflowX: 'auto' }}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>抓取时间</TableCell>
              <TableCell>来源</TableCell>
              <TableCell>赞</TableCell>
              <TableCell>评</TableCell>
              <TableCell>藏</TableCell>
              <TableCell>转</TableCell>
              <TableCell>标题</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {snapshots.map((snapshot) => (
              <TableRow key={snapshot.id} hover>
                <TableCell>{new Date(snapshot.fetchedAt).toLocaleString('zh-CN')}</TableCell>
                <TableCell>{snapshot.source === 'detail' ? '详情页' : '主页卡片'}</TableCell>
                <TableCell>{formatCount(snapshot.metrics.like)}</TableCell>
                <TableCell>{formatCount(snapshot.metrics.comment)}</TableCell>
                <TableCell>{formatCount(snapshot.metrics.collect)}</TableCell>
                <TableCell>{formatCount(snapshot.metrics.share)}</TableCell>
                <TableCell sx={{ maxWidth: 280, wordBreak: 'break-word' }}>{snapshot.title || '—'}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Box>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
        可播放地址仅作来源记录（可能失效），播放以缓存文件为准。
      </Typography>
    </Paper>
  );
}

export default function AnalysisReportPage() {
  const { itemId } = useParams<{ itemId: string }>();
  const id = Number(itemId);
  const [tab, setTab] = useState(0);
  const [selectedReportId, setSelectedReportId] = useState<number | null>(null);
  const { data: item } = useGetItemQuery(id, { skip: !Number.isFinite(id) });
  const { data: reports, isLoading } = useGetItemReportsQuery(id, { skip: !Number.isFinite(id) });
  const { data: selected } = useGetReportQuery(selectedReportId ?? 0, { skip: selectedReportId === null });
  const [analyze, { isLoading: analyzing }] = useAnalyzeItemMutation();

  const report = selected ?? reports?.latest ?? null;

  if (!Number.isFinite(id)) return <Alert severity="error">作品不存在</Alert>;
  if (isLoading) return <LinearProgress />;

  return (
    <Box>
      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 2 }} flexWrap="wrap" useFlexGap>
        <Button component={RouterLink} to="/analysis" size="small">
          ← 返回作品库
        </Button>
        <Typography variant="h5">拆解报告</Typography>
        {item?.lifecycle === 'breakout' && <Chip size="small" color="error" label="爆款" />}
        {item?.isHot && <Chip size="small" color="warning" label="热门" />}
        {report && <Chip size="small" label={`v${report.version} · ${report.layers}`} />}
        {report?.status === 'partial' && <Chip size="small" color="warning" label="部分降级" />}
      </Stack>

      <Stack spacing={2}>
        <Paper sx={{ p: 2 }}>
          <Typography variant="h6">{item?.title || item?.platformId || '—'}</Typography>
          <Typography variant="body2" color="text.secondary">
            {item?.accountName || '未知账号'} · 发布 {item?.publishedAt ? new Date(item.publishedAt).toLocaleString('zh-CN') : '—'} ·
            数据观察 {item?.detailFetchedAt ? new Date(item.detailFetchedAt).toLocaleString('zh-CN') : '—'}
          </Typography>
          {item && (
            <Stack direction="row" spacing={3} sx={{ mt: 1.5 }} flexWrap="wrap" useFlexGap>
              <Typography variant="body2">赞 {formatCount(item.metrics.like)}</Typography>
              <Typography variant="body2">评 {formatCount(item.metrics.comment)}</Typography>
              <Typography variant="body2">藏 {formatCount(item.metrics.collect)}</Typography>
              <Typography variant="body2">转 {formatCount(item.metrics.share)}</Typography>
              <Typography variant="body2">
                相对热度 {item.relativeHeat === null ? '—' : `${item.relativeHeat.toFixed(1)}×`}
              </Typography>
            </Stack>
          )}
          <Stack direction="row" spacing={1} sx={{ mt: 2 }} flexWrap="wrap" useFlexGap alignItems="center">
            <Button
              variant="contained"
              size="small"
              disabled={analyzing || item?.cacheState !== 'cached'}
              onClick={() => void analyze(id)}
            >
              {report ? '重新分析' : '开始分析'}
            </Button>
            {item?.cacheState !== 'cached' && (
              <Typography variant="body2" color="text.secondary">
                需先缓存视频才能分析
              </Typography>
            )}
            {reports && reports.reports.length > 1 && (
              <FormControl size="small" sx={{ minWidth: 160 }}>
                <InputLabel id="report-version-label">报告版本</InputLabel>
                <Select
                  labelId="report-version-label"
                  label="报告版本"
                  value={selectedReportId ?? reports.latest?.id ?? ''}
                  onChange={(event) => setSelectedReportId(Number(event.target.value))}
                >
                  {reports.reports.map((meta) => (
                    <MenuItem key={meta.id} value={meta.id}>
                      v{meta.version} · {new Date(meta.createdAt).toLocaleString('zh-CN')}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            )}
          </Stack>
        </Paper>

        {item?.analysisState === 'running' || item?.analysisState === 'queued' ? (
          <Alert severity="info">分析进行中，完成后本页会自动刷新。</Alert>
        ) : null}
        {item?.analysisState === 'failed' && <Alert severity="error">最近一次分析失败，详见下方分析记录。</Alert>}

        <Tabs value={tab} onChange={(_event, next: number) => setTab(next)}>
          <Tab label="拆解报告" />
          <Tab label="时间轴信号" />
          <Tab label="转写" />
          <Tab label="指标快照" />
          <Tab label="原始物料" />
        </Tabs>

        {tab === 0 && (report ? <ReportTab report={report} /> : <Alert severity="info">还没有报告，点击「开始分析」。</Alert>)}
        {tab === 1 && (report ? <SignalsTab report={report} /> : <Alert severity="info">还没有报告。</Alert>)}
        {tab === 2 &&
          (report?.transcript ? (
            <TranscriptTab segments={report.transcript.segments} provider={report.transcript.provider} />
          ) : (
            <Alert severity="info">还没有转写结果。</Alert>
          ))}
        {tab === 3 && <SnapshotsTab itemId={id} />}
        {tab === 4 && (
          <Paper sx={{ p: 2 }}>
            <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap>
              {item?.cacheState === 'cached' && (
                <Link href={previewUrl(id)} target="_blank" rel="noreferrer" underline="hover">
                  播放（手机可播）
                </Link>
              )}
              {item?.cacheState === 'cached' && (
                <Link href={mediaFileUrl(id)} target="_blank" rel="noreferrer" underline="hover">
                  原片文件
                </Link>
              )}
              {item?.artifacts.includes('cover') && (
                <Link href={artifactUrl(id, 'cover')} target="_blank" rel="noreferrer" underline="hover">
                  封面
                </Link>
              )}
              {item?.artifacts.includes('first10s') && (
                <Link href={artifactUrl(id, 'first10s')} target="_blank" rel="noreferrer" underline="hover">
                  前 10 秒片段
                </Link>
              )}
            </Stack>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
              参考素材仅限内部分析，不进入发布物料。缓存被清空后重新分析会自动重新下载，并追加新版本报告。
            </Typography>
          </Paper>
        )}

        <RunsCard itemId={id} />
      </Stack>
    </Box>
  );
}
