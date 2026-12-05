import { Navigate, Route, Routes } from 'react-router';

import { AdminLayout } from './AdminLayout';
import { AdminLoginPage } from './pages/AdminLoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { InterviewDetailPage } from './pages/InterviewDetailPage';
import { InterviewsPage } from './pages/InterviewsPage';
import { LlmUsagePage } from './pages/LlmUsagePage';

/** 관리자 영역 (/admin/*). 메인 번들과 따로 지연 로딩된다 (App.tsx의 React.lazy) */
export default function AdminApp() {
  return (
    <Routes>
      <Route path="login" element={<AdminLoginPage />} />
      <Route element={<AdminLayout />}>
        <Route index element={<DashboardPage />} />
        <Route path="interviews" element={<InterviewsPage />} />
        <Route path="interviews/:id" element={<InterviewDetailPage />} />
        <Route path="llm" element={<LlmUsagePage />} />
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Route>
    </Routes>
  );
}
