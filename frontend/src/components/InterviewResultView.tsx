import { useState } from 'react';
import { Link, useNavigate } from 'react-router';

import { CAREER_LABEL, COMPANY_TIER_LABEL, type InterviewDetail, type QuestionDetail } from '../api/types';
import { displayGap } from '../lib/gap';
import { groupQuestions } from '../lib/questionGroups';
import { saveSetup, setupFromContext } from '../settings/setup';
import { LevelBadge } from './LevelBadge';
import styles from './InterviewResultView.module.css';

function QuestionCard({ q, label }: { q: QuestionDetail; label: string }) {
  const [showBetter, setShowBetter] = useState(false);
  const betterId = `better-${q.id}`;
  return (
    <article className={`${styles.card} ${q.follow ? styles.followCard : ''}`} data-testid={`question-card-${q.id}`}>
      <header className={styles.cardHeader}>
        <span className={styles.qLabel}>{label}</span>
        {q.follow && <span className={styles.followLabel}>꼬리질문</span>}
        <span className={styles.category}>{q.category}</span>
        <LevelBadge level={q.answerLevel} />
        <span className={styles.score} aria-label="점수">
          {q.score === null ? '-' : q.score} <small>/ 10</small>
        </span>
      </header>
      <p className={styles.question}>{q.question}</p>

      <section className={styles.block}>
        <h4>내 답변</h4>
        <p className={styles.answer}>{q.answer ?? '(답변 없음)'}</p>
      </section>
      {q.answerGap && (
        <section className={styles.block}>
          <h4>부족한 점</h4>
          <p className={styles.gap}>{displayGap(q.answerGap)}</p>
        </section>
      )}
      {q.feedback && (
        <section className={styles.block}>
          <h4>피드백</h4>
          <p>{q.feedback}</p>
        </section>
      )}
      {q.better && (
        <section className={styles.block}>
          <button
            type="button"
            className={styles.toggle}
            aria-expanded={showBetter}
            aria-controls={betterId}
            onClick={() => setShowBetter((v) => !v)}
          >
            {showBetter ? '모범답안 접기' : '모범답안 보기'}
          </button>
          {showBetter && (
            <p id={betterId} className={styles.better}>
              {q.better}
            </p>
          )}
        </section>
      )}
    </article>
  );
}

/** 결과 상세 (결과 화면·관리자 면접 상세 공용). FINISHED 면접을 받는다 */
/** actions=false: 관리자 상세처럼 게임 버튼(다시 보기·마을로)을 숨긴다 */
export function InterviewResultView({ interview, actions = true }: { interview: InterviewDetail; actions?: boolean }) {
  const navigate = useNavigate();
  const { context: ctx, result } = interview;
  const groups = groupQuestions(interview.questions);

  const retryWithSameSetup = () => {
    saveSetup(setupFromContext(ctx));
    navigate('/');
  };

  return (
    <div className={styles.view}>
      <header className={styles.header}>
        <div className={styles.scoreBox}>
          <span className={styles.total} aria-label="총점">
            {result ? result.total : '-'}
            <small>점</small>
          </span>
          {result && (
            <span className={`${styles.passBadge} ${result.pass ? styles.pass : styles.fail}`}>
              {result.pass ? '합격' : '불합격'}
            </span>
          )}
          <span className={styles.passScore}>합격 기준 {interview.passScore}점</span>
        </div>
        <dl className={styles.meta}>
          {ctx.companyName?.trim() && (
            <div>
              <dt>회사</dt>
              <dd>{ctx.companyName}</dd>
            </div>
          )}
          <div>
            <dt>규모</dt>
            <dd>{COMPANY_TIER_LABEL[ctx.companyTier]}</dd>
          </div>
          <div>
            <dt>경력</dt>
            <dd>{CAREER_LABEL[ctx.career]}</dd>
          </div>
          <div>
            <dt>스택</dt>
            <dd>
              {ctx.skills.map((s) => (
                <span key={s} className={styles.skill}>
                  {s}
                </span>
              ))}
            </dd>
          </div>
        </dl>
      </header>

      {result && (
        <section className={styles.summary}>
          <h2>총평</h2>
          <p>{result.summary}</p>
          {(result.strengths.length > 0 || result.weaknesses.length > 0) && (
            <div className={styles.sw}>
              {result.strengths.length > 0 && (
                <div>
                  <h3>강점</h3>
                  <ul>
                    {result.strengths.map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ul>
                </div>
              )}
              {result.weaknesses.length > 0 && (
                <div>
                  <h3>보완할 점</h3>
                  <ul>
                    {result.weaknesses.map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      <section className={styles.questions} aria-label="문항별 평가">
        {groups.map((g) => (
          <div key={g.question.id} className={styles.group}>
            <QuestionCard q={g.question} label={g.label} />
            {g.followUps.length > 0 && (
              <div className={styles.followUps}>
                {g.followUps.map((f) => (
                  <QuestionCard key={f.id} q={f} label={`${g.label}-꼬리`} />
                ))}
              </div>
            )}
          </div>
        ))}
      </section>

      {actions && (
        <footer className={styles.actions}>
          <button type="button" className={styles.primary} onClick={retryWithSameSetup}>
            같은 설정으로 다시 보기
          </button>
          <Link to={`/town?from=${encodeURIComponent(ctx.companyTier)}`} className={styles.secondary}>
            마을로 돌아가기
          </Link>
        </footer>
      )}
    </div>
  );
}
