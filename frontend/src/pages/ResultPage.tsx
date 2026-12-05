import { Link, useParams } from 'react-router';

import { toUserMessage } from '../api/errors';
import { InterviewResultView } from '../components/InterviewResultView';
import { WaitingDots } from '../components/WaitingDots';
import { useInterviewPolling } from '../hooks/useInterviewPolling';
import styles from './Page.module.css';

/**
 * 결과 상세 (/interviews/:id/result). 이력 상세는 관리자(/admin/interviews/:id)로 옮겼다.
 * EVALUATING이면 폴링, FAILED·IN_PROGRESS면 안내, FINISHED면 InterviewResultView.
 */
export function ResultPage({ title = '면접 결과' }: { title?: string }) {
  const { id = '' } = useParams();
  const { interview, error, polling, timedOut, reload } = useInterviewPolling(id);
  const interviewPath = `/interview/${encodeURIComponent(id)}`;

  let body;
  if (error && !interview) {
    body = (
      <div className={styles.notice} role="alert">
        <p>{toUserMessage(error)}</p>
        <button type="button" className={styles.retry} onClick={reload}>
          다시 불러오기
        </button>
      </div>
    );
  } else if (!interview) {
    body = <WaitingDots message="결과를 불러오는 중입니다" />;
  } else if (interview.status === 'EVALUATING') {
    body = (
      <div className={styles.notice}>
        {error ? (
          <p role="alert">{toUserMessage(error)}</p>
        ) : timedOut ? (
          <p>평가가 예상보다 오래 걸리고 있습니다. 잠시 후 다시 확인해 주세요.</p>
        ) : (
          <WaitingDots message="면접 위원회가 평가 중입니다" />
        )}
        {!polling && (
          <button type="button" className={styles.retry} onClick={reload}>
            다시 확인
          </button>
        )}
      </div>
    );
  } else if (interview.status === 'FAILED') {
    body = (
      <div className={styles.notice} role="alert">
        <p>평가 중 오류가 발생했습니다. 답변은 저장되어 있으니 면접 화면에서 다시 평가를 요청해 주세요.</p>
        <Link to={interviewPath}>면접 화면으로 가서 다시 평가</Link>
      </div>
    );
  } else if (interview.status === 'IN_PROGRESS') {
    body = (
      <div className={styles.notice}>
        <p>아직 진행 중인 면접입니다.</p>
        <Link to={interviewPath}>면접 이어서 하기</Link>
      </div>
    );
  } else {
    body = <InterviewResultView interview={interview} />;
  }

  return (
    <main className={styles.page}>
      <h1 className={styles.title}>{title}</h1>
      {body}
    </main>
  );
}
