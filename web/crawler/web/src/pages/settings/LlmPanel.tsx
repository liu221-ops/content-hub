import { useState } from 'react';
import {
  Alert,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  InputLabel,
  LinearProgress,
  MenuItem,
  Paper,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import {
  type LlmEndpointView,
  type LlmRole,
  useDeleteLlmEndpointMutation,
  useGetLlmConfigQuery,
  useGetLlmUsageQuery,
  useSaveLlmEndpointMutation,
  useSetLlmRolesMutation,
  useTestLlmEndpointMutation,
} from '../../api/llm';

const ROLE_LABEL: Record<LlmRole, string> = {
  light: '轻量结构化（聚类/打标/分段）',
  deep: '深度分析（拆解/评估/画像）',
  fallback: '默认兜底',
};

interface EndpointDraft {
  id?: string;
  name: string;
  baseUrl: string;
  apiKey: string;
  model: string;
}

const EMPTY_DRAFT: EndpointDraft = { name: '', baseUrl: '', apiKey: '', model: '' };

function EndpointDialog({
  open,
  draft,
  onClose,
}: {
  open: boolean;
  draft: EndpointDraft;
  onClose: () => void;
}) {
  const [form, setForm] = useState<EndpointDraft>(draft);
  const [save, { isLoading, error }] = useSaveLlmEndpointMutation();

  const submit = async (): Promise<void> => {
    const result = await save({
      id: form.id,
      name: form.name,
      baseUrl: form.baseUrl,
      model: form.model,
      apiKey: form.apiKey || undefined,
    });
    if ('data' in result) onClose();
  };

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>{form.id ? '编辑接口' : '添加接口'}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <TextField
            size="small"
            label="名称"
            value={form.name}
            onChange={(event) => setForm({ ...form, name: event.target.value })}
            required
          />
          <TextField
            size="small"
            label="Base URL（OpenAI 兼容）"
            value={form.baseUrl}
            onChange={(event) => setForm({ ...form, baseUrl: event.target.value })}
            placeholder="https://api.example.com/v1"
            required
          />
          <TextField
            size="small"
            label="模型"
            value={form.model}
            onChange={(event) => setForm({ ...form, model: event.target.value })}
            required
          />
          <TextField
            size="small"
            type="password"
            label={form.id ? 'API Key（留空则保持不变）' : 'API Key'}
            value={form.apiKey}
            onChange={(event) => setForm({ ...form, apiKey: event.target.value })}
          />
          <Alert severity="info">Key 只保存在宿主机配置文件（0600），不会下发到前端。</Alert>
          {error && <Alert severity="error">保存失败，请检查 Base URL 与字段。</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>取消</Button>
        <Button
          variant="contained"
          disabled={isLoading || !form.name || !form.baseUrl || !form.model}
          onClick={() => void submit()}
        >
          保存
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function EndpointRow({ endpoint, onEdit }: { endpoint: LlmEndpointView; onEdit: (endpoint: LlmEndpointView) => void }) {
  const [test, { isLoading, data }] = useTestLlmEndpointMutation();
  const [remove] = useDeleteLlmEndpointMutation();

  return (
    <TableRow hover>
      <TableCell>{endpoint.name}</TableCell>
      <TableCell sx={{ wordBreak: 'break-all' }}>{endpoint.baseUrl}</TableCell>
      <TableCell>{endpoint.model}</TableCell>
      <TableCell>{endpoint.keyHint}</TableCell>
      <TableCell>
        {data ? (
          <Chip size="small" color={data.ok ? 'success' : 'error'} label={data.ok ? `通过 · ${data.ms}ms` : data.error} />
        ) : (
          <Chip size="small" label="未自检" />
        )}
      </TableCell>
      <TableCell>
        <Stack direction="row" spacing={1}>
          <Button size="small" disabled={isLoading} onClick={() => void test(endpoint.id)}>
            自检
          </Button>
          <Button size="small" onClick={() => onEdit(endpoint)}>
            编辑
          </Button>
          <Button size="small" color="error" onClick={() => void remove(endpoint.id)}>
            删除
          </Button>
        </Stack>
      </TableCell>
    </TableRow>
  );
}

export default function LlmPanel() {
  const { data: config, isLoading } = useGetLlmConfigQuery();
  const { data: usage } = useGetLlmUsageQuery();
  const [setRoles] = useSetLlmRolesMutation();
  const [draft, setDraft] = useState<EndpointDraft | null>(null);

  if (isLoading || !config) return <LinearProgress />;

  const roleSelect = (role: LlmRole) => (
    <FormControl size="small" sx={{ minWidth: 220 }}>
      <InputLabel id={`role-${role}`}>{ROLE_LABEL[role]}</InputLabel>
      <Select
        labelId={`role-${role}`}
        label={ROLE_LABEL[role]}
        value={config.roles[role] ?? ''}
        onChange={(event) => void setRoles({ [role]: (event.target.value as string) || null })}
      >
        <MenuItem value="">未指定</MenuItem>
        {config.endpoints.map((endpoint) => (
          <MenuItem key={endpoint.id} value={endpoint.id}>
            {endpoint.name} · {endpoint.model}
          </MenuItem>
        ))}
      </Select>
    </FormControl>
  );

  return (
    <Stack spacing={2}>
      <Paper sx={{ p: 2 }}>
        <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
          <Typography variant="h6">LLM 接口（OpenAI 兼容）</Typography>
          <Button variant="contained" size="small" onClick={() => setDraft(EMPTY_DRAFT)}>
            添加接口
          </Button>
        </Stack>
        {config.endpoints.length === 0 ? (
          <Alert severity="warning">尚未配置接口，拆解分析无法运行。</Alert>
        ) : (
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>名称</TableCell>
                <TableCell>Base URL</TableCell>
                <TableCell>模型</TableCell>
                <TableCell>Key</TableCell>
                <TableCell>自检</TableCell>
                <TableCell>操作</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {config.endpoints.map((endpoint) => (
                <EndpointRow
                  key={endpoint.id}
                  endpoint={endpoint}
                  onEdit={(target) =>
                    setDraft({
                      id: target.id,
                      name: target.name,
                      baseUrl: target.baseUrl,
                      apiKey: '',
                      model: target.model,
                    })
                  }
                />
              ))}
            </TableBody>
          </Table>
        )}
      </Paper>

      <Paper sx={{ p: 2 }}>
        <Typography variant="h6" gutterBottom>
          用途路由（指定 &gt; 默认兜底）
        </Typography>
        <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap>
          {roleSelect('light')}
          {roleSelect('deep')}
          {roleSelect('fallback')}
        </Stack>
      </Paper>

      <Paper sx={{ p: 2 }}>
        <Typography variant="h6" gutterBottom>
          用量（按用途角色）
        </Typography>
        {!usage || usage.length === 0 ? (
          <Alert severity="info">还没有调用记录。</Alert>
        ) : (
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>角色</TableCell>
                <TableCell>接口</TableCell>
                <TableCell>模型</TableCell>
                <TableCell>调用次数</TableCell>
                <TableCell>输入 token</TableCell>
                <TableCell>输出 token</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {usage.map((row) => (
                <TableRow key={`${row.role}-${row.endpoint_name}-${row.model}`}>
                  <TableCell>{ROLE_LABEL[row.role as LlmRole] ?? row.role}</TableCell>
                  <TableCell>{row.endpoint_name}</TableCell>
                  <TableCell>{row.model}</TableCell>
                  <TableCell>{row.calls}</TableCell>
                  <TableCell>{row.prompt_tokens}</TableCell>
                  <TableCell>{row.completion_tokens}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Paper>

      {draft && (
        <EndpointDialog key={draft.id ?? 'new'} open onClose={() => setDraft(null)} draft={draft} />
      )}
    </Stack>
  );
}
