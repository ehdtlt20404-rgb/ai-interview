import { NavLink, Navigate, Route, Routes, useParams } from 'react-router';

import { resultPathOf } from './hooks/useInterview';
import { HistoryPage } from './pages/HistoryPage';
import { InterviewPage } from './pages/InterviewPage';
import { ResultPage } from './pages/ResultPage';
import { SetupPage } from './pages/SetupPage';
import { StatsPage } from './pages/StatsPage';
import styles from './App.module.css';

/** 3-1의 /result/:id 주소 호환 */
function LegacyResultRedirect() {
  const { id = '' } = useParams();
  return <Navigate to={resultPathOf(id)} replace />;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<SetupPage />} />
      <Route path="/interview/:id" element={<InterviewPage />} />
      <Route path="/interviews/:id/result" element={<ResultPage />} />
      <Route path="/result/:id" element={<LegacyResultRedirect />} />
      <Route path="/history" element={<HistoryPage />} />
      <Route path="/history/:id" element={<ResultPage title="면접 이력 상세" />} />
      <Route path="/stats" element={<StatsPage />} />
      <Route path="*" element={<SetupPage />} />
    </Routes>
  );
}

export function App() {
  return (
    <>
      <nav className={styles.nav}>
        <span className={styles.brand}>AI 모의면접</span>
        <NavLink to="/" end>
          새 면접
        </NavLink>
        <NavLink to="/history">이력</NavLink>
        <NavLink to="/stats">통계</NavLink>
      </nav>
      <AppRoutes />
    </>
  );
}
