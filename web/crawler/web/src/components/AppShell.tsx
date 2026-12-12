import { useState, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Alert,
  AppBar,
  Box,
  BottomNavigation,
  BottomNavigationAction,
  Chip,
  Drawer,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Paper,
  Toolbar,
  Tooltip,
  Typography,
  useMediaQuery,
} from '@mui/material';
import { useTheme } from '@mui/material/styles';
import MenuIcon from '@mui/icons-material/Menu';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import TravelExploreIcon from '@mui/icons-material/TravelExplore';
import AnalyticsIcon from '@mui/icons-material/Analytics';
import SettingsIcon from '@mui/icons-material/Settings';
import { useAppSelector } from '../store/hooks';

interface NavItem {
  to: string;
  label: string;
  shortLabel: string;
  icon: ReactNode;
  enabled: boolean;
  note?: string;
}

const NAV_ITEMS: NavItem[] = [
  { to: '/collection', label: '抓取管理', shortLabel: '抓取', icon: <TravelExploreIcon />, enabled: true },
  { to: '/analysis', label: '视频拆解', shortLabel: '拆解', icon: <AnalyticsIcon />, enabled: true },
  { to: '/settings', label: '设置', shortLabel: '设置', icon: <SettingsIcon />, enabled: true },
  { to: '/dashboard', label: '仪表盘', shortLabel: '仪表盘', icon: <MenuIcon />, enabled: false, note: 'M1 后置' },
];

const DRAWER_WIDTH = 220;
const DRAWER_COLLAPSED_WIDTH = 56;

export default function AppShell() {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const [collapsed, setCollapsed] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const { status, dataAsOf, hostGuidance } = useAppSelector((state) => state.connection);

  const width = collapsed ? DRAWER_COLLAPSED_WIDTH : DRAWER_WIDTH;
  const activeItems = NAV_ITEMS.filter((item) => item.enabled);
  const activeIndex = Math.max(
    0,
    activeItems.findIndex((item) => location.pathname.startsWith(item.to)),
  );

  const connectionBanner =
    status === 'connected' ? null : (
      <Alert severity={status === 'connecting' ? 'info' : 'warning'} sx={{ borderRadius: 0 }}>
        {status === 'connecting'
          ? '正在连接后端服务…'
          : `连接已断开，正在自动重连…（页面数据截至 ${dataAsOf ? new Date(dataAsOf).toLocaleTimeString('zh-CN') : '—'}）`}
      </Alert>
    );

  const guidanceBanner = hostGuidance ? (
    <Alert severity="warning" sx={{ borderRadius: 0 }}>
      宿主机操作：{hostGuidance.message}
    </Alert>
  ) : null;

  const footer = (
    <Typography variant="body2" color="text.secondary" sx={{ px: 2, py: 1 }}>
      数据截至 {dataAsOf ? new Date(dataAsOf).toLocaleString('zh-CN') : '—'}
    </Typography>
  );

  if (isMobile) {
    return (
      <Box sx={{ pb: 8 }}>
        <AppBar position="sticky">
          <Toolbar variant="dense">
            <Typography variant="h6" sx={{ flexGrow: 1 }}>
              自媒体工作台
            </Typography>
            <Chip
              size="small"
              color={status === 'connected' ? 'success' : 'warning'}
              label={status === 'connected' ? '在线' : '离线'}
            />
          </Toolbar>
        </AppBar>
        {connectionBanner}
        {guidanceBanner}
        <Box sx={{ p: 2 }}>
          <Outlet />
        </Box>
        {footer}
        <Paper sx={{ position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 1200 }} elevation={3}>
          <BottomNavigation
            showLabels
            value={activeIndex}
            onChange={(_, index) => navigate(activeItems[index].to)}
          >
            {activeItems.map((item) => (
              <BottomNavigationAction key={item.to} label={item.shortLabel} icon={item.icon} />
            ))}
          </BottomNavigation>
        </Paper>
      </Box>
    );
  }

  return (
    <Box sx={{ display: 'flex', minHeight: '100vh' }}>
      <Drawer
        variant="permanent"
        sx={{
          width,
          flexShrink: 0,
          '& .MuiDrawer-paper': { width, boxSizing: 'border-box', overflowX: 'hidden' },
        }}
      >
        <Toolbar variant="dense" sx={{ justifyContent: collapsed ? 'center' : 'space-between' }}>
          {!collapsed && (
            <Typography variant="h6" noWrap>
              自媒体工作台
            </Typography>
          )}
          <IconButton size="small" onClick={() => setCollapsed((value) => !value)}>
            {collapsed ? <MenuIcon /> : <ChevronLeftIcon />}
          </IconButton>
        </Toolbar>
        <List>
          {NAV_ITEMS.map((item) =>
            item.enabled ? (
              <ListItemButton
                key={item.to}
                component={NavLink}
                to={item.to}
                sx={{ justifyContent: collapsed ? 'center' : 'flex-start', px: collapsed ? 1 : 2 }}
              >
                <ListItemIcon sx={{ minWidth: collapsed ? 0 : 40 }}>{item.icon}</ListItemIcon>
                {!collapsed && <ListItemText primary={item.label} />}
              </ListItemButton>
            ) : (
              <Tooltip key={item.to} title={item.note ?? ''} placement="right">
                <ListItemButton disabled sx={{ justifyContent: collapsed ? 'center' : 'flex-start', px: collapsed ? 1 : 2 }}>
                  <ListItemIcon sx={{ minWidth: collapsed ? 0 : 40 }}>{item.icon}</ListItemIcon>
                  {!collapsed && <ListItemText primary={item.label} secondary={item.note} />}
                </ListItemButton>
              </Tooltip>
            ),
          )}
        </List>
        <Box sx={{ flexGrow: 1 }} />
        <Box sx={{ p: 1 }}>
          <Chip
            size="small"
            color={status === 'connected' ? 'success' : 'warning'}
            label={status === 'connected' ? '服务在线' : '服务离线'}
          />
        </Box>
      </Drawer>
      <Box component="main" sx={{ flexGrow: 1, minWidth: 0 }}>
        {connectionBanner}
        {guidanceBanner}
        <Box sx={{ p: 3 }}>
          <Outlet />
        </Box>
        {footer}
      </Box>
    </Box>
  );
}
