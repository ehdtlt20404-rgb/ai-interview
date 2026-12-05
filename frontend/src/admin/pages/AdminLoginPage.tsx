import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import { isApiError } from '../../api/client';
import { toUserMessage } from '../../api/errors';
import styles from '../admin.module.css';
import { adminApi } from '../adminApi';
import { safeNext } from '../adminContext';

const LOGIN_MESSAGES = {
  invalid: '아이디 또는 비밀번호가 올바르지 않습니다',
  tooMany: '잠시 후 다시 시도하세요',
} as const;

/** 실패 응답 → 화면 문구. 아이디·비밀번호 중 무엇이 틀렸는지는 알려 주지 않는다 */
function loginErrorMessage(e: unknown): string {
  if (isApiError(e) && e.kind === 'SERVER') {
    if (e.status === 429) return LOGIN_MESSAGES.tooMany;
    if (e.status === 401) return LOGIN_MESSAGES.invalid;
  }
  return toUserMessage(e);
}

/** 관리자 로그인 (/admin/login?next=). 이미 로그인돼 있으면 바로 next로 */
export function AdminLoginPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    // 로그인 확인 겸 CSRF 쿠키 받기 (401이 정상)
    const controller = new AbortController();
    adminApi
      .me(controller.signal)
      .then(() => {
        if (!controller.signal.aborted) navigate(next, { replace: true });
      })
      .catch(() => {});
    return () => controller.abort();
  }, [navigate, next]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await adminApi.login(username, password);
      navigate(next, { replace: true });
    } catch (err) {
      setError(loginErrorMessage(err));
      setPassword('');
      setSubmitting(false);
    }
  };

  return (
    <div className={styles.shell}>
      <form className={styles.loginCard} onSubmit={(e) => void submit(e)} aria-label="관리자 로그인">
        <h1 className={styles.loginTitle}>관리자 로그인</h1>
        <label className={styles.field}>
          아이디
          <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required />
        </label>
        <label className={styles.field}>
          비밀번호
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            required
          />
        </label>
        {error && (
          <p role="alert" className={styles.formError}>
            {error}
          </p>
        )}
        <button type="submit" className={styles.primaryButton} disabled={submitting}>
          {submitting ? '확인 중…' : '로그인'}
        </button>
      </form>
    </div>
  );
}
