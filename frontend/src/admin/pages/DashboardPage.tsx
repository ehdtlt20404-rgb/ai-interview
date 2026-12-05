import { useSearchParams } from 'react-router';

import { toUserMessage } from '../../api/errors';
import { COMPANY_TIER_LABEL, type GroupStat, type InterviewStats } from '../../api/types';
import styles from '../admin.module.css';
import { adminApi } from '../adminApi';
import { useAdminLoad } from '../adminContext';
import { DaysSelect } from '../DaysSelect';
import { parseDays } from '../parseDays';

const DASHBOARD_DAYS = [7, 30, 90, 365] as const;
const DEFAULT_DASHBOARD_DAYS = 30;

interface Row {
  key: string;
  label: string;
  interviews: number;
  finished: number;
  avgTotal: number | null;
  passRate: number | null;
}

const pct = (r: number | null) => (r === null ? '-' : `${Math.round(r * 100)}%`);

function StatTable({ title, rows, testIdPrefix }: { title: string; rows: Row[]; testIdPrefix: string }) {
  const max = Math.max(1, ...rows.map((r) => r.interviews));
  return (
    <section className={styles.card} aria-label={title}>
      <h2 className={styles.cardTitle}>{title}</h2>
      <table className={styles.table}>
        <thead>
          <tr>
            <th>구분</th>
            <th>면접 수</th>
            <th>완료</th>
            <th>평균 점수</th>
            <th>합격률</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} data-testid={`${testIdPrefix}-${r.key}`}>
              <td>{r.label}</td>
              <td>
                <div className={styles.inlineBar}>
                  <span className={styles.barFill} style={{ width: `${(r.interviews / max) * 100}%` }} data-testid="bar" />
                  <span className={styles.barText}>{r.interviews}</span>
                </div>
              </td>
              <td>{r.finished}</td>
              <td>{r.avgTotal === null ? '-' : `${r.avgTotal}점`}</td>
              <td>{pct(r.passRate)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

const fromGroup = (g: GroupStat): Row => g;

/** 대시보드: 면접 수·평균 점수·합격률을 회사 규모·지역·분야별로 (기간은 ?days=) */
export function DashboardPage() {
  const [params, setParams] = useSearchParams();
  const days = parseDays(params.get('days'), DASHBOARD_DAYS, DEFAULT_DASHBOARD_DAYS);
  const { data, error, loading } = useAdminLoad<InterviewStats>(`stats|${days}`, (signal) =>
    adminApi.statsInterviews(days, signal),
  );

  return (
    <>
      <div className={styles.pageHead}>
        <h1 className={styles.pageTitle}>대시보드</h1>
        <DaysSelect
          value={days}
          options={DASHBOARD_DAYS}
          onChange={(d) => setParams(d === DEFAULT_DASHBOARD_DAYS ? {} : { days: String(d) })}
        />
      </div>
      {error ? (
        <p role="alert" className={styles.errorText}>
          {toUserMessage(error)}
        </p>
      ) : loading || !data ? (
        <p className={styles.muted}>통계를 불러오는 중…</p>
      ) : (
        <>
          <p className={styles.muted}>
            최근 {data.days}일 ({data.from}~). 평균 점수·합격률은 평가 완료된 면접 기준, 지역·분야는 회사를 골라 본 면접만 셉니다.
          </p>
          <div className={styles.grid}>
            <StatTable
              title="회사 규모별"
              testIdPrefix="tier"
              rows={data.tiers.map((t) => ({ ...t, key: t.tier, label: COMPANY_TIER_LABEL[t.tier] }))}
            />
            <StatTable title="지역별" testIdPrefix="region" rows={data.regions.map(fromGroup)} />
            <StatTable title="분야별" testIdPrefix="domain" rows={data.domains.map(fromGroup)} />
          </div>
        </>
      )}
    </>
  );
}
