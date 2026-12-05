import { useSearchParams } from 'react-router';

import { toUserMessage } from '../../api/errors';
import type { LlmStats } from '../../api/types';
import { totalsByOp } from '../../lib/llmTotals';
import styles from '../admin.module.css';
import { adminApi } from '../adminApi';
import { useAdminLoad } from '../adminContext';
import { DaysSelect } from '../DaysSelect';
import { parseDays } from '../parseDays';

const LLM_DAYS = [7, 30, 90] as const;
const DEFAULT_LLM_DAYS = 7;

const num = (n: number) => n.toLocaleString('ko-KR');

/** LLM 사용량: op별 호출·토큰·평균 ms·실패·잘림 (기간은 ?days=) */
export function LlmUsagePage() {
  const [params, setParams] = useSearchParams();
  const days = parseDays(params.get('days'), LLM_DAYS, DEFAULT_LLM_DAYS);
  const { data, error, loading } = useAdminLoad<LlmStats>(`llm|${days}`, (signal) => adminApi.statsLlm(days, signal));
  const ops = data ? totalsByOp(data.rows) : [];
  const maxCalls = Math.max(1, ...ops.map((o) => o.calls));

  return (
    <>
      <div className={styles.pageHead}>
        <h1 className={styles.pageTitle}>LLM 사용량</h1>
        <DaysSelect
          value={days}
          options={LLM_DAYS}
          onChange={(d) => setParams(d === DEFAULT_LLM_DAYS ? {} : { days: String(d) })}
        />
      </div>
      {error ? (
        <p role="alert" className={styles.errorText}>
          {toUserMessage(error)}
        </p>
      ) : loading || !data ? (
        <p className={styles.muted}>사용량을 불러오는 중…</p>
      ) : (
        <section className={styles.card} aria-label="op별 LLM 호출">
          <h2 className={styles.cardTitle}>
            op별 호출 <small className={styles.muted}>최근 {data.days}일 ({data.from}~)</small>
          </h2>
          {ops.length === 0 ? (
            <p className={styles.muted}>기간 내 호출 기록이 없습니다.</p>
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
                    <td className={styles.mono}>{o.op}</td>
                    <td>
                      <div className={styles.inlineBar}>
                        <span className={styles.barFill} style={{ width: `${(o.calls / maxCalls) * 100}%` }} />
                        <span className={styles.barText}>{num(o.calls)}</span>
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
      )}
    </>
  );
}
