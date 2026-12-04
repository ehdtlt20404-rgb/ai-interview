import { useEffect, useId, useRef, type KeyboardEvent } from 'react';
import { Link } from 'react-router';

import { LIMITS } from '../api/types';
import { useBeforeUnload } from '../hooks/useBeforeUnload';
import { formatElapsed, useElapsedSeconds } from '../hooks/useElapsedSeconds';
import { DONT_KNOW_TEXT, useInterviewSession, type ChatQuestion } from '../hooks/useInterviewSession';
import { Toast } from './Toast';
import { TypingText } from './TypingText';
import { WaitingDots } from './WaitingDots';
import styles from './InterviewChat.module.css';

export const ANSWER_WAITING_TEXT = '면접관이 답변을 보고 있습니다';
export const FINISH_WAITING_TEXT = '면접 위원회가 평가 중입니다';

const CATEGORY_CLASS: Record<string, string | undefined> = {
  기술: styles.catTech,
  인성: styles.catPersona,
  경험: styles.catExperience,
  상황: styles.catSituation,
  AI활용: styles.catAi,
};

function QuestionBubble({ q, isCurrent }: { q: ChatQuestion; isCurrent: boolean }) {
  return (
    <div className={styles.interviewerRow} id={`question-${q.id}`} data-question-id={q.id}>
      <div className={`${styles.bubble} ${styles.interviewer} ${isCurrent ? styles.current : ''}`}>
        <div className={styles.tags}>
          <span className={`${styles.tag} ${CATEGORY_CLASS[q.category] ?? ''}`}>{q.category}</span>
          {q.follow && <span className={`${styles.tag} ${styles.followTag}`}>꼬리질문</span>}
        </div>
        <p className={styles.text}>
          <TypingText text={q.question} animate={isCurrent} />
        </p>
      </div>
    </div>
  );
}

export function InterviewChat({ interviewId }: { interviewId: string }) {
  const ids = useId();
  const {
    loading,
    loadError,
    questions,
    current,
    progress,
    busy,
    draft,
    setDraft,
    toast,
    dismissToast,
    scrollTarget,
    clearScrollTarget,
    submitAnswer,
    finish,
  } = useInterviewSession(interviewId);
  const elapsed = useElapsedSeconds(current?.id ?? null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useBeforeUnload(draft.trim().length > 0);

  // 새 말풍선·대기 연출이 생기면 아래로
  const answeredCount = questions.filter((q) => q.answer !== null).length;
  useEffect(() => {
    bottomRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'end' });
  }, [answeredCount, questions.length, busy]);

  // 다음 질문으로 넘어가면 입력창에 포커스
  useEffect(() => {
    if (current) {
      textareaRef.current?.focus();
    }
  }, [current?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // INTERVIEW_INCOMPLETE 등: 지정된 질문으로 스크롤
  useEffect(() => {
    if (!scrollTarget) {
      return;
    }
    document.getElementById(`question-${scrollTarget}`)?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    clearScrollTarget();
  }, [scrollTarget, clearScrollTarget]);

  if (loading) {
    return (
      <div className={styles.center}>
        <WaitingDots message="면접 정보를 불러오는 중입니다" />
      </div>
    );
  }
  if (loadError) {
    return (
      <div className={styles.center}>
        <p role="alert">{loadError}</p>
        <Link to="/">새 면접 설정으로</Link>
      </div>
    );
  }

  const visible = current ? questions.slice(0, questions.indexOf(current) + 1) : questions;
  const inputDisabled = busy !== null || current === null;
  const percent = progress.total === 0 ? 0 : Math.round((progress.current / progress.total) * 100);

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (!inputDisabled) {
        submitAnswer();
      }
    }
  };

  const onDontKnow = () => {
    if (window.confirm(`"${DONT_KNOW_TEXT}"로 답변을 제출할까요?`)) {
      submitAnswer(DONT_KNOW_TEXT);
    }
  };

  return (
    <div className={styles.layout}>
      <header className={styles.progress}>
        <div className={styles.progressText}>
          <span aria-label="진행 상황">
            기본 질문 {progress.current} / {progress.total}
          </span>
          {current && (
            <span className={styles.timer} aria-label="현재 질문 경과 시간">
              ⏱ {formatElapsed(elapsed)}
            </span>
          )}
        </div>
        <div
          className={styles.bar}
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={progress.total}
          aria-valuenow={progress.current}
        >
          <div className={styles.barFill} style={{ width: `${percent}%` }} />
        </div>
      </header>

      <section className={styles.chat} aria-label="면접 대화">
        {visible.map((q) => (
          <div key={q.id} className={styles.turn}>
            <QuestionBubble q={q} isCurrent={q === current} />
            {q.answer !== null && (
              <div className={styles.myRow}>
                <div className={`${styles.bubble} ${styles.mine}`}>
                  <p className={styles.text}>{q.answer}</p>
                </div>
              </div>
            )}
          </div>
        ))}

        {busy === 'answer' && <WaitingDots message={ANSWER_WAITING_TEXT} />}
        {busy === 'finish' && (
          <div className={styles.finishing}>
            <WaitingDots message={FINISH_WAITING_TEXT} />
            <p className={styles.finishHint}>평가에는 보통 15~30초 걸립니다</p>
          </div>
        )}
        {current === null && busy === null && questions.length > 0 && (
          <div className={styles.finishBox}>
            <p>모든 질문에 답변했습니다.</p>
            <button type="button" className={styles.finishButton} onClick={() => void finish()}>
              면접 종료
            </button>
          </div>
        )}
        <div ref={bottomRef} />
      </section>

      <footer className={styles.inputArea}>
        <label htmlFor={`${ids}-answer`} className="visually-hidden">
          답변 입력
        </label>
        <textarea
          id={`${ids}-answer`}
          ref={textareaRef}
          className={styles.textarea}
          rows={3}
          maxLength={LIMITS.answerMax}
          value={draft}
          disabled={inputDisabled}
          placeholder={current ? '답변을 입력하세요 (Ctrl+Enter로 제출)' : ''}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
        />
        <div className={styles.inputActions}>
          <span className={styles.counter}>
            {draft.length} / {LIMITS.answerMax}
          </span>
          <button type="button" className={styles.secondary} disabled={inputDisabled} onClick={onDontKnow}>
            모르겠습니다
          </button>
          <button
            type="button"
            className={styles.primary}
            disabled={inputDisabled || draft.trim().length === 0}
            onClick={() => submitAnswer()}
          >
            답변 제출
          </button>
        </div>
      </footer>

      {toast && <Toast message={toast.message} onRetry={toast.retry} onClose={dismissToast} />}
    </div>
  );
}
