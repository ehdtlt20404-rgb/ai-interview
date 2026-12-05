import { Link, useParams } from 'react-router';

import { toUserMessage } from '../../api/errors';
import { interviewApi } from '../../api/interviews';
import { COMPANY_TIER_LABEL, INTERVIEW_STATUS_LABEL, type InterviewDetail } from '../../api/types';
import { InterviewResultView } from '../../components/InterviewResultView';
import { formatDateTime } from '../../lib/format';
import styles from '../admin.module.css';
import { useAdminLoad } from '../adminContext';

/** 면접 상세 (/admin/interviews/:id): 공개 상세 API + 결과 화면 컴포넌트 재사용 (게임 버튼은 숨김) */
export function InterviewDetailPage() {
  const { id = '' } = useParams();
  const { data, error, loading } = useAdminLoad<InterviewDetail>(`detail|${id}`, (signal) =>
    interviewApi.detail(id, signal),
  );

  return (
    <>
      <div className={styles.pageHead}>
        <h1 className={styles.pageTitle}>면접 상세</h1>
        <Link to="/admin/interviews" className={styles.ghostButton}>
          ← 면접 이력
        </Link>
      </div>
      {error ? (
        <p role="alert" className={styles.errorText}>
          {toUserMessage(error)}
        </p>
      ) : loading || !data ? (
        <p className={styles.muted}>불러오는 중…</p>
      ) : data.status === 'FINISHED' ? (
        <div className={styles.resultWrap}>
          <InterviewResultView interview={data} actions={false} />
        </div>
      ) : (
        <section className={styles.card}>
          <p>
            상태: <strong>{INTERVIEW_STATUS_LABEL[data.status]}</strong> · {COMPANY_TIER_LABEL[data.context.companyTier]}
            {data.context.companyName ? ` · ${data.context.companyName}` : ''} · {formatDateTime(data.createdAt)}
          </p>
          <p className={styles.muted}>평가가 끝난 면접만 결과를 볼 수 있습니다. (질문 {data.questions.length}개)</p>
        </section>
      )}
    </>
  );
}
