import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import AppShell from './components/AppShell';
import TokenGate from './components/TokenGate';
import AnalysisListPage from './pages/AnalysisListPage';
import AnalysisReportPage from './pages/AnalysisReportPage';
import CollectionPage from './pages/CollectionPage';
import SettingsPage from './pages/SettingsPage';
import { useGetAccessStatusQuery } from './api/access';
import { getToken } from './api/base';
import { useServerEvents } from './api/ws';
import { setAuthorized } from './store/authSlice';
import { useAppDispatch, useAppSelector } from './store/hooks';

function AuthenticatedApp() {
  useServerEvents();
  const dispatch = useAppDispatch();
  const { isSuccess } = useGetAccessStatusQuery();

  useEffect(() => {
    if (isSuccess) dispatch(setAuthorized());
  }, [isSuccess, dispatch]);

  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<Navigate to="/collection" replace />} />
        <Route path="/collection" element={<CollectionPage />} />
        <Route path="/analysis" element={<AnalysisListPage />} />
        <Route path="/analysis/:itemId" element={<AnalysisReportPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/collection" replace />} />
      </Route>
    </Routes>
  );
}

export default function App() {
  const status = useAppSelector((state) => state.auth.status);

  if (status === 'unauthorized' || !getToken()) {
    return (
      <BrowserRouter>
        <TokenGate />
      </BrowserRouter>
    );
  }

  return (
    <BrowserRouter>
      <AuthenticatedApp />
    </BrowserRouter>
  );
}
