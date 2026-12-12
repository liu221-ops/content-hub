import { useEffect, useState } from 'react';
import { Alert, Button, Chip, LinearProgress, Paper, Stack, TextField, Typography } from '@mui/material';
import type { MonitoringPolicy } from '@shared/types';
import {
  useGetMonitoringPolicyQuery,
  useRunDueDetailUpdatesMutation,
  useSetMonitoringPolicyMutation,
} from '../../api/monitoring';

const FIELDS: { key: keyof MonitoringPolicy; label: string; hint: string }[] = [
  { key: 'windowDays', label: '监控窗口（天）', hint: '连续监控到期后默认移出监控库，数据保留' },
  { key: 'defaultPerDay', label: '默认详情更新（次/日）', hint: '点赞 ≤1000 的视频' },
  { key: 'risingPerDay', label: '>1000 赞（次/日）', hint: '提频档' },
  { key: 'hotPerDay', label: '≥1 万赞热门（次/日）', hint: '热门档' },
];

export default function MonitoringPanel() {
  const { data, isLoading } = useGetMonitoringPolicyQuery();
  const [save, { isLoading: saving }] = useSetMonitoringPolicyMutation();
  const [runDue, { isLoading: running }] = useRunDueDetailUpdatesMutation();
  const [draft, setDraft] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!data) return;
    setDraft(Object.fromEntries(FIELDS.map((field) => [field.key, String(data.policy[field.key])])));
  }, [data]);

  if (isLoading || !data) return <LinearProgress />;

  const submit = (): void => {
    const patch: Partial<MonitoringPolicy> = {};
    for (const field of FIELDS) {
      const value = Number(draft[field.key]);
      if (Number.isFinite(value) && value >= 1) patch[field.key] = Math.round(value);
    }
    void save(patch);
  };

  return (
    <Stack spacing={2}>
      <Alert severity="info">
        监控库内的视频每日更新详情（标题 / 发布时间 / 四项互动 / 封面 / 可播放地址），每次抓取单独存一条快照、不覆盖历史；
        窗口到期后停止更新，快照、缓存与报告保留。详情更新走独立串行队列，与主页列表检查分列预算。
      </Alert>

      <Paper sx={{ p: 2 }}>
        <Typography variant="h6" gutterBottom>
          监控策略
        </Typography>
        <Stack spacing={2}>
          {FIELDS.map((field) => (
            <Stack key={field.key} direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems={{ sm: 'center' }}>
              <TextField
                size="small"
                type="number"
                label={field.label}
                value={draft[field.key] ?? ''}
                onChange={(event) => setDraft((current) => ({ ...current, [field.key]: event.target.value }))}
                sx={{ width: 220 }}
              />
              <Typography variant="body2" color="text.secondary">
                {field.hint}
              </Typography>
            </Stack>
          ))}
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
            <Button variant="contained" size="small" disabled={saving} onClick={submit}>
              保存策略
            </Button>
            <Button variant="outlined" size="small" disabled={running} onClick={() => void runDue()}>
              立即更新到期详情
            </Button>
            <Chip size="small" label={`待执行 ${data.queue.queued}`} />
            {data.queue.working && <Chip size="small" color="info" label="执行中" />}
            {data.queue.blockedUntil && (
              <Chip
                size="small"
                color="warning"
                label={`风控冷却至 ${new Date(data.queue.blockedUntil).toLocaleTimeString('zh-CN')}`}
              />
            )}
          </Stack>
        </Stack>
      </Paper>
    </Stack>
  );
}
