import { useEffect, useState } from 'react';
import { Alert, Button, Chip, LinearProgress, Paper, Stack, TextField, Typography } from '@mui/material';
import { useGetAsrConfigQuery, useSaveAsrConfigMutation } from '../../api/asr';

export default function AsrPanel() {
  const { data, isLoading } = useGetAsrConfigQuery();
  const [save, { isLoading: saving }] = useSaveAsrConfigMutation();
  const [binaryPath, setBinaryPath] = useState('');
  const [modelPath, setModelPath] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [model, setModel] = useState('');
  const [apiKey, setApiKey] = useState('');

  useEffect(() => {
    if (!data) return;
    setBinaryPath(data.config.whisperCpp.binaryPath);
    setModelPath(data.config.whisperCpp.modelPath);
    setBaseUrl(data.config.cloud.baseUrl);
    setModel(data.config.cloud.model);
    setApiKey('');
  }, [data]);

  if (isLoading || !data) return <LinearProgress />;

  return (
    <Stack spacing={2}>
      <Paper sx={{ p: 2 }}>
        <Typography variant="h6" gutterBottom>
          通道优先级
        </Typography>
        <Stack spacing={1}>
          {data.providers.map((provider) => (
            <Stack key={provider.id} direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
              <Chip size="small" color={provider.available ? 'success' : 'default'} label={provider.available ? '可用' : '不可用'} />
              <Typography variant="body2">{provider.label}</Typography>
              <Typography variant="body2" color="text.secondary">
                {provider.reason}
              </Typography>
            </Stack>
          ))}
        </Stack>
        <Alert severity="info" sx={{ mt: 2 }}>
          按 whisper.cpp → Python 加速 → 云 ASR 依次尝试，前一级失败自动降级；全部不可用时拆解会停在 ASR 步骤并说明原因。
        </Alert>
      </Paper>

      <Paper sx={{ p: 2 }}>
        <Typography variant="h6" gutterBottom>
          whisper.cpp（零 Python，双平台）
        </Typography>
        <Stack spacing={2}>
          <TextField
            size="small"
            label="二进制路径"
            value={binaryPath}
            onChange={(event) => setBinaryPath(event.target.value)}
            placeholder="macOS: ./bin/whisper-cli · Windows: C:\tools\whisper\whisper-cli.exe"
            fullWidth
          />
          <TextField
            size="small"
            label="模型路径（ggml）"
            value={modelPath}
            onChange={(event) => setModelPath(event.target.value)}
            placeholder="ggml-small.bin"
            fullWidth
          />
        </Stack>
      </Paper>

      <Paper sx={{ p: 2 }}>
        <Typography variant="h6" gutterBottom>
          云 ASR 兜底（OpenAI 兼容 /audio/transcriptions）
        </Typography>
        <Stack spacing={2}>
          <TextField
            size="small"
            label="Base URL"
            value={baseUrl}
            onChange={(event) => setBaseUrl(event.target.value)}
            placeholder="https://api.example.com/v1"
            fullWidth
          />
          <TextField
            size="small"
            label="模型"
            value={model}
            onChange={(event) => setModel(event.target.value)}
            placeholder="qwen3-asr-flash"
            fullWidth
          />
          <TextField
            size="small"
            type="password"
            label={`API Key（当前：${data.config.cloud.keyHint}，留空保持不变）`}
            value={apiKey}
            onChange={(event) => setApiKey(event.target.value)}
            fullWidth
          />
        </Stack>
      </Paper>

      <Stack direction="row" spacing={1}>
        <Button
          variant="contained"
          disabled={saving}
          onClick={() =>
            void save({
              whisperCpp: { binaryPath, modelPath },
              cloud: { baseUrl, model, ...(apiKey ? { apiKey } : {}) },
            })
          }
        >
          保存
        </Button>
      </Stack>
    </Stack>
  );
}
