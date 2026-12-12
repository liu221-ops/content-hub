import { Alert, Paper, Typography } from '@mui/material';

interface Props {
  title: string;
  description: string;
}

export default function PagePlaceholder({ title, description }: Props) {
  return (
    <Paper sx={{ p: 3 }}>
      <Typography variant="h5" gutterBottom>
        {title}
      </Typography>
      <Alert severity="info">{description}</Alert>
    </Paper>
  );
}
