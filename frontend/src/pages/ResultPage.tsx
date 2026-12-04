import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';

import { isApiError } from '../api/client';
import { interviewApi } from '../api/interviews';
import type { InterviewDetail } from '../api/types';
import styles from './Page.module.css';

/** 결과 화면 (상세 구성은 다음 단계). 지금은 총점·합격·요약만 표시 */
export function ResultPage() {
  const { id = '' } = useParams();
  const [detail, setDetail] = useState<InterviewDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    interviewApi
      .detail(id, controller.signal)
      .then((d) => {
        if (!controller.signal.aborted) {
          setDetail(d);
          setError(null);
        }
      })
      .catch((e: unknown) => {
        if (!controller.signal.aborted) {
          setError(isApiError(e) ? e.message : '결과를 불러오지 못했습니다');
        }
      });
    return () => controller.abort();
  }, [id, reloadKey]);

  return (
    <main className={styles.page}>
      <h1 className={styles.title}>면접 결과</h1>
      {error && <p role="alert">{error}</p>}
      {!error && !detail && <p>불러오는 중…</p>}
      {detail?.result && (
        <section>
          <p className={styles.score}>
            {detail.result.total}점 · {detail.result.pass ? '합격' : '불합격'}
          </p>
          <p>{detail.result.summary}</p>
        </section>
      )}
      {detail && !detail.result && (
        <section>
          <p>{detail.status === 'EVALUATING' ? '아직 평가 중입니다.' : '평가가 완료되지 않은 면접입니다.'}</p>
          <button type="button" onClick={() => setReloadKey((k) => k + 1)}>
            새로고침
          </button>
          {detail.status !== 'EVALUATING' && <Link to={`/interview/${encodeURIComponent(id)}`}>면접으로 돌아가기</Link>}
        </section>
      )}
      <p>
        <Link to="/">새 면접 시작</Link>
      </p>
    </main>
  );
}
