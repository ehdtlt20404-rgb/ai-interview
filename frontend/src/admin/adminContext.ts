import { createContext, useContext, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';

import { isApiError } from '../api/client';

export interface AdminSession {
  username: string;
}

export const AdminContext = createContext<AdminSession | null>(null);

export function useAdminSession(): AdminSession {
  const s = useContext(AdminContext);
  if (!s) throw new Error('useAdminSession outside AdminLayout');
  return s;
}

/** 로그인 화면 주소 (돌아올 곳 next). 관리자 경로만 next로 받는다 (다른 사이트로 보내지 않게) */
export function loginPath(next: string): string {
  return `/admin/login?next=${encodeURIComponent(next)}`;
}

export function safeNext(next: string | null): string {
  return next && next.startsWith('/admin') && !next.startsWith('/admin/login') && !next.startsWith('//') ? next : '/admin';
}

interface LoadState<T> {
  key: string;
  data: T | null;
  error: unknown;
}

/**
 * 관리자 데이터 불러오기: key가 바뀌면 다시 부른다. 세션이 끝나 401이 오면 로그인 화면으로 (돌아올 곳 기억)
 */
export function useAdminLoad<T>(key: string, loader: (signal: AbortSignal) => Promise<T>) {
  const navigate = useNavigate();
  const location = useLocation();
  const [state, setState] = useState<LoadState<T> | null>(null);
  const here = location.pathname + location.search;

  useEffect(() => {
    const controller = new AbortController();
    loader(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setState({ key, data, error: null });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (isApiError(error) && error.status === 401) {
          navigate(loginPath(here), { replace: true });
          return;
        }
        setState({ key, data: null, error });
      });
    return () => controller.abort();
    // loader는 key로 대표된다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const current = state?.key === key ? state : null;
  return { data: current?.data ?? null, error: current?.error ?? null, loading: current === null };
}
