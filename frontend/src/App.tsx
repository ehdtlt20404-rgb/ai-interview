import { NavLink, Route, Routes } from 'react-router';

import { HistoryPage } from './pages/HistoryPage';
import { InterviewPage } from './pages/InterviewPage';
import { ResultPage } from './pages/ResultPage';
import { SetupPage } from './pages/SetupPage';
import styles from './App.module.css';

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<SetupPage />} />
      <Route path="/interview/:id" element={<InterviewPage />} />
      <Route path="/result/:id" element={<ResultPage />} />
      <Route path="/history" element={<HistoryPage />} />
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
        <NavLink to="/history">기록</NavLink>
      </nav>
      <AppRoutes />
    </>
  );
}
