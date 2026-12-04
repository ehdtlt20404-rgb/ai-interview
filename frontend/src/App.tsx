import { lazy, Suspense } from 'react';
import { NavLink, Navigate, Route, Routes, useParams } from 'react-router';

import { resultPathOf } from './hooks/useInterviewSession';
import { HistoryPage } from './pages/HistoryPage';
import { InterviewPage } from './pages/InterviewPage';
import { ResultPage } from './pages/ResultPage';
import { SetupPage } from './pages/SetupPage';
import { StatsPage } from './pages/StatsPage';
import styles from './App.module.css';

/** phaser가 메인 번들에 들어가지 않게 마을은 지연 로딩 */
const TownPage = lazy(() => import('./pages/TownPage'));
const CharacterPage = lazy(() => import('./pages/CharacterPage'));
const RoomPage = lazy(() => import('./pages/RoomPage'));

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
      <Route
        path="/character"
        element={
          <Suspense fallback={<p style={{ padding: 24 }}>캐릭터를 불러오는 중…</p>}>
            <CharacterPage />
          </Suspense>
        }
      />
      <Route
        path="/room/:id"
        element={
          <Suspense fallback={<p style={{ padding: 24 }}>면접실을 불러오는 중…</p>}>
            <RoomPage />
          </Suspense>
        }
      />
      <Route
        path="/town"
        element={
          <Suspense fallback={<p style={{ padding: 24 }}>마을을 불러오는 중…</p>}>
            <TownPage />
          </Suspense>
        }
      />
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
          빠른 모드
        </NavLink>
        <NavLink to="/town">마을</NavLink>
        <NavLink to="/character">내 캐릭터</NavLink>
        <NavLink to="/history">이력</NavLink>
        <NavLink to="/stats">통계</NavLink>
      </nav>
      <AppRoutes />
    </>
  );
}
