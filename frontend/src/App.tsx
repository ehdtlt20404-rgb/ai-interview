import { lazy, Suspense } from 'react';
import { NavLink, Navigate, Route, Routes, useLocation, useParams } from 'react-router';

import { resultPathOf } from './hooks/useInterviewSession';
import CreditsPage from './pages/CreditsPage';
import { InterviewPage } from './pages/InterviewPage';
import { ResultPage } from './pages/ResultPage';
import { SetupPage } from './pages/SetupPage';
import styles from './App.module.css';

/** phaser가 메인 번들에 들어가지 않게 마을은 지연 로딩 */
const TownPage = lazy(() => import('./pages/TownPage'));
const LegacyTownRedirect = lazy(() => import('./pages/TownPage').then((m) => ({ default: m.LegacyTownRedirect })));
const WorldPage = lazy(() => import('./pages/WorldPage'));
const CharacterPage = lazy(() => import('./pages/CharacterPage'));
const RoomPage = lazy(() => import('./pages/RoomPage'));
/** 관리자 영역은 플레이어 번들과 분리 */
const AdminApp = lazy(() => import('./admin/AdminApp'));

/** 3-1의 /result/:id 주소 호환 */
function LegacyResultRedirect() {
  const { id = '' } = useParams();
  return <Navigate to={resultPathOf(id)} replace />;
}

/** 예전 이력 상세 주소 → 관리자 상세 */
function LegacyHistoryDetailRedirect() {
  const { id = '' } = useParams();
  return <Navigate to={`/admin/interviews/${encodeURIComponent(id)}`} replace />;
}

/** 예전 이력 목록 주소 → 관리자 이력 (필터 쿼리는 그대로) */
function LegacyHistoryRedirect() {
  const { search } = useLocation();
  return <Navigate to={`/admin/interviews${search}`} replace />;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<SetupPage />} />
      <Route path="/interview/:id" element={<InterviewPage />} />
      <Route path="/interviews/:id/result" element={<ResultPage />} />
      <Route path="/result/:id" element={<LegacyResultRedirect />} />
      <Route path="/history" element={<LegacyHistoryRedirect />} />
      <Route path="/history/:id" element={<LegacyHistoryDetailRedirect />} />
      <Route path="/stats" element={<Navigate to="/admin" replace />} />
      <Route path="/credits" element={<CreditsPage />} />
      <Route
        path="/admin/*"
        element={
          <Suspense fallback={<p style={{ padding: 24 }}>관리자 화면을 불러오는 중…</p>}>
            <AdminApp />
          </Suspense>
        }
      />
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

/** 상단 메뉴: 아이콘은 장식(aria-hidden), 이름은 글자. 운영용 이력·통계는 관리자(/admin, 주소로만 접근)로 옮겼다 */
const NAV_ITEMS = [
  { to: '/town', icon: '🏙', label: '마을', end: false },
  { to: '/world', icon: '🗺', label: '지역 선택', end: false },
  { to: '/character', icon: '🧑', label: '내 캐릭터', end: false },
  { to: '/', icon: '⚡', label: '빠른 모드', end: true },
] as const;

export function App() {
  // 관리자 화면은 자기 레이아웃(사이드바)을 쓴다: 게임 상단 메뉴를 숨긴다
  const { pathname } = useLocation();
  if (pathname === '/admin' || pathname.startsWith('/admin/')) {
    return <AppRoutes />;
  }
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
