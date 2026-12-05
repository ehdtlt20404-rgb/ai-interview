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
const LegacyTownRedirect = lazy(() => import('./pages/TownPage').then((m) => ({ default: m.LegacyTownRedirect })));
const WorldPage = lazy(() => import('./pages/WorldPage'));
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
        path="/world"
        element={
          <Suspense fallback={<p style={{ padding: 24 }}>지도를 불러오는 중…</p>}>
            <WorldPage />
          </Suspense>
        }
      />
      <Route
        path="/town"
        element={
          <Suspense fallback={<p style={{ padding: 24 }}>마을을 불러오는 중…</p>}>
            <LegacyTownRedirect />
          </Suspense>
        }
      />
      <Route
        path="/town/:regionId"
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

/** 상단 메뉴: 아이콘은 장식(aria-hidden), 이름은 글자 */
const NAV_ITEMS = [
  { to: '/town', icon: '🏙', label: '마을', end: false },
  { to: '/world', icon: '🗺', label: '지역 선택', end: false },
  { to: '/character', icon: '🧑', label: '내 캐릭터', end: false },
  { to: '/history', icon: '📜', label: '이력', end: false },
  { to: '/stats', icon: '📊', label: '통계', end: false },
  { to: '/', icon: '⚡', label: '빠른 모드', end: true },
] as const;

export function App() {
  return (
    <>
      <header className={styles.nav}>
        <NavLink to="/town" className={styles.brand} aria-label="AI 면접 마을 홈">
          AI 면접 마을
        </NavLink>
        <nav className={styles.menu} aria-label="주 메뉴">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) => (isActive ? `${styles.item} ${styles.active}` : styles.item)}
            >
              <span className={styles.icon} aria-hidden="true">
                {item.icon}
              </span>
              {item.label}
            </NavLink>
          ))}
        </nav>
      </header>
      <AppRoutes />
    </>
  );
}
