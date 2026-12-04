import { useEffect, useState } from 'react';

import { toUserMessage } from '../api/errors';
import { statsApi } from '../api/interviews';
import { COMPANY_TIER_LABEL, type InterviewStats, type LlmStats } from '../api/types';
import { WaitingDots } from '../components/WaitingDots';
import { totalsByOp } from '../lib/llmTotals';
import styles from './StatsPage.module.css';
import page from './Page.module.css';

export const INTERVIEW_STATS_DAYS = 30;
export const LLM_STATS_DAYS = 7;

const num = (n: number) => n.toLocaleString('ko-KR');

function Bar({ label, percent, text }: { label: string; percent: number; text: string }) {
  const width = Math.max(0, Math.min(100, percent));
  return (
    <div className={styles.barRow}>
      <span className={styles.barLabel}>{label}</span>
      <div className={styles.track}>
        <div className={styles.fill} style={{ width: `${width}%` }} data-testid={`bar-${label}`} />
      </div>
      <span className={styles.barValue}>{text}</span>
    </div>
  );
}

interface Loaded {
  interviews: InterviewStats;
  llm: LlmStats;
}

export function StatsPage() {
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      statsApi.interviews(INTERVIEW_STATS_DAYS, controller.signal),
      statsApi.llm(LLM_STATS_DAYS, controller.signal),
    ])
      .then(([interviews, llm]) => {
        if (!controller.signal.aborted) {
          setData({ interviews, llm });
        }
      })
      .catch((e: unknown) => {
        if (!controller.signal.aborted) {
          setError(e);
        }
      });
    return () => controller.abort();
  }, []);

  let body;
  if (error) {
    body = <p role="alert">{toUserMessage(error)}</p>;
  } else if (!data) {
    body = <WaitingDots message="통계를 불러오는 중입니다" />;
  } else {
    const maxInterviews = Math.max(1, ...data.interviews.tiers.map((t) => t.interviews));
    const ops = totalsByOp(data.llm.rows);
    const maxCalls = Math.max(1, ...ops.map((o) => o.calls));
    body = (
      <>
        <section className={styles.section} aria-labelledby="tier-stats">
          <h2 id="tier-stats">
            회사 규모별 <small>최근 {data.interviews.days}일 ({data.interviews.from}~)</small>
          </h2>
          <div className={styles.tiers}>
            {data.interviews.tiers.map((t) => (
              <div key={t.tier} className={styles.tier} data-testid={`tier-${t.tier}`}>
                <h3>{COMPANY_TIER_LABEL[t.tier]}</h3>
                <Bar label="면접 수" percent={(t.interviews / maxInterviews) * 100} text={`${t.interviews}회`} />
                <Bar
                  label="평균 점수"
                  percent={t.avgTotal ?? 0}
                  text={t.avgTotal === null ? '-' : `${t.avgTotal}점`}
                />
                <Bar
                  label="합격률"
                  percent={(t.passRate ?? 0) * 100}
                  text={t.passRate === null ? '-' : `${Math.round(t.passRate * 100)}%`}
                />
              </div>
            ))}
          </div>
          <p className={styles.note}>평균 점수·합격률은 평가 완료된 면접 기준입니다.</p>
        </section>

        <section className={styles.section} aria-labelledby="llm-stats">
          <h2 id="llm-stats">
            LLM 호출 <small>최근 {data.llm.days}일 ({data.llm.from}~)</small>
          </h2>
          {ops.length === 0 ? (
            <p className={styles.note}>기간 내 호출 기록이 없습니다.</p>
          ) : (
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>op</th>
                  <th>호출 수</th>
                  <th>평균 ms</th>
                  <th>inTok</th>
                  <th>outTok</th>
                  <th>실패</th>
                  <th>잘림</th>
                </tr>
              </thead>
              <tbody>
                {ops.map((o) => (
                  <tr key={o.op} data-testid={`op-${o.op}`}>
                    <td>{o.op}</td>
                    <td>
                      <div className={styles.inlineBar}>
                        <div className={styles.fill} style={{ width: `${(o.calls / maxCalls) * 100}%` }} />
                        <span>{num(o.calls)}</span>
                      </div>
                    </td>
                    <td>{num(o.avgMs)}</td>
                    <td>{num(o.inTok)}</td>
                    <td>{num(o.outTok)}</td>
                    <td className={o.failures > 0 ? styles.warn : ''}>{num(o.failures)}</td>
                    <td className={o.truncated > 0 ? styles.warn : ''}>{num(o.truncated)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </>
    );
  }

  return (
    <main className={page.page}>
      <h1 className={page.title}>통계</h1>
      {body}
    </main>
  );
}
