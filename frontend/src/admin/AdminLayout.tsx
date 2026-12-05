import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router';

import { isApiError } from '../api/client';
import { toUserMessage } from '../api/errors';
import styles from './admin.module.css';
import { adminApi } from './adminApi';
import { AdminContext, loginPath, type AdminSession } from './adminContext';

const MENU = [
  { to: '/admin', label: '대시보드', end: true },
  { to: '/admin/interviews', label: '면접 이력', end: false },
  { to: '/admin/llm', label: 'LLM 사용량', end: false },
] as const;

/**
 * 관리자 레이아웃 + 가드: 들어올 때 GET /api/admin/me → 401이면 /admin/login?next=지금 주소.
 * 왼쪽 사이드바, 위에 아이디 + 로그아웃
 */
export function AdminLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const [session, setSession] = useState<AdminSession | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    adminApi
      .me(controller.signal)
      .then((me) => {
        if (!controller.signal.aborted) setSession({ username: me.username });
      })
      .catch((e: unknown) => {
        if (controller.signal.aborted) return;
        if (isApiError(e) && e.status === 401) {
          navigate(loginPath(location.pathname + location.search), { replace: true });
        } else {
          setError(e);
        }
      });
    return () => controller.abort();
    // 처음 들어올 때 한 번 (페이지 이동마다 확인하지 않는다: 각 API가 401이면 useAdminLoad가 로그인으로 보낸다)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const logout = async () => {
    setLoggingOut(true);
    try {
      await adminApi.logout();
    } catch {
      // 세션이 이미 끝났어도 로그인 화면으로
    }
    navigate('/admin/login', { replace: true });
  };

  if (error) {
    return (
      <div className={styles.shell}>
        <p role="alert" className={styles.centerNotice}>
          {toUserMessage(error)}
        </p>
      </div>
    );
  }
  if (!session) {
    return (
      <div className={styles.shell}>
        <p className={styles.centerNotice}>관리자 확인 중…</p>
      </div>
    );
  }

  return (
    <AdminContext.Provider value={session}>
      <div className={styles.layout}>
        <aside className={styles.sidebar}>
          <p className={styles.brand}>관리자</p>
          <nav aria-label="관리자 메뉴">
            {MENU.map((m) => (
              <NavLink
                key={m.to}
                to={m.to}
                end={m.end}
                className={({ isActive }) => (isActive ? `${styles.menuItem} ${styles.menuActive}` : styles.menuItem)}
              >
                {m.label}
              </NavLink>
            ))}
          </nav>
        </aside>
        <div className={styles.main}>
          <header className={styles.topbar}>
            <span className={styles.user} data-testid="admin-username">
              {session.username}
            </span>
            <button type="button" className={styles.ghostButton} onClick={() => void logout()} disabled={loggingOut}>
              로그아웃
            </button>
          </header>
          <div className={styles.content}>
            <Outlet />
          </div>
        </div>
      </div>
    </AdminContext.Provider>
  );
}
