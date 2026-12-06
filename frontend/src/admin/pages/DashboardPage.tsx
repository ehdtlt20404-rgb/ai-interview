import { useState } from 'react';
import { useSearchParams } from 'react-router';

import { toUserMessage } from '../../api/errors';
import {
  ANSWER_LEVELS,
  COMPANY_TIER_LABEL,
  COMPANY_TIERS,
  type CompanyTier,
  type GroupStat,
  type LlmDaily,
  type StatsBreakdown,
  type StatsLevels,
  type StatsOverview,
} from '../../api/types';
import { TIER_TOKEN } from '../../game/config/buildings';
import styles from '../admin.module.css';
import { adminApi } from '../adminApi';
import { useAdminLoad } from '../adminContext';
import { BarChart, Donut, HBarChart, type HBarDatum, Histogram, pctText } from '../charts';
import { PERIODS, type Period, parsePeriod, periodLabel } from './dashboardPeriod';

/** 일별 그래프는 최근 30칸까지 */
const DAILY_BARS = 30;
/** 한 줄 전체를 쓰는 카드의 viewBox 너비 */
const WIDE = 1100;

const num = (n: number) => n.toLocaleString('ko-KR');
const score = (v: number | null) => (v === null ? '-' : `${v}점`);
const mmdd = (date: string) => date.slice(5);

interface DashboardData {
  overview: StatsOverview;
  breakdown: StatsBreakdown;
  llm: LlmDaily;
}

function Card({ title, children, wide }: { title: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <section className={`${styles.card} ${wide ? styles.cardWide : ''}`} aria-label={title}>
      <h2 className={styles.cardTitle}>{title}</h2>
      {children}
    </section>
  );
}

function SummaryCards({ o }: { o: StatsOverview }) {
  const items = [
    { label: '총 면접', value: `${num(o.total)}건` },
    { label: '완료', value: `${num(o.finished)}건` },
    { label: '평균 점수', value: score(o.avgTotal) },
    { label: '합격률', value: pctText(o.passRate) },
  ];
  return (
    <div className={styles.summaryRow}>
      {items.map((it) => (
        <section key={it.label} className={styles.summaryCard} aria-label={it.label}>
          <p className={styles.summaryLabel}>{it.label}</p>
          <p className={styles.summaryValue} data-testid={`summary-${it.label}`}>
            {it.value}
          </p>
        </section>
      ))}
    </div>
  );
}

/** 건수 + 평균 점수 가로 막대 (지역·분야) */
const countRows = (rows: GroupStat[]): HBarDatum[] =>
  rows.map((g) => ({
    key: g.key,
    label: g.label,
    value: g.interviews,
    valueText: `${g.interviews}건 · 평균 ${score(g.avgTotal)}`,
    detail: `완료 ${g.finished}건, 합격률 ${pctText(g.passRate)}`,
  }));

function LevelsCard({ days }: { days: number }) {
  const [tier, setTier] = useState<CompanyTier | null>(null);
  const { data, error } = useAdminLoad<StatsLevels>(`levels|${days}|${tier ?? ''}`, (signal) =>
    adminApi.statsLevels(days, tier, signal),
  );
  return (
    <>
      <Card title="답변 레벨 분포">
        <label className={styles.inlineField}>
          회사 규모
          <select value={tier ?? ''} onChange={(e) => setTier((e.target.value || null) as CompanyTier | null)}>
            <option value="">전체</option>
            {COMPANY_TIERS.map((t) => (
              <option key={t} value={t}>
                {COMPANY_TIER_LABEL[t]}
              </option>
            ))}
          </select>
        </label>
        {error ? (
          <p className={styles.errorText}>{toUserMessage(error)}</p>
        ) : !data ? (
          <p className={styles.muted}>불러오는 중…</p>
        ) : (
          <Donut
            title="답변 레벨 분포"
            centerText={`${data.classified}개`}
            slices={ANSWER_LEVELS.map((level, i) => ({
              label: level,
              value: data.levels.find((l) => l.level === level)?.count ?? 0,
              color: `var(--level-${i})`,
            }))}
          />
        )}
      </Card>
      <Card title="꼬리질문 (면접당 평균)">
        {data && (
          <HBarChart
            title="회사 규모별 평균 꼬리질문"
            data={data.followUps.map((f) => ({
              key: f.tier,
              label: COMPANY_TIER_LABEL[f.tier],
              value: f.avgFollowUps,
              valueText: `${f.avgFollowUps}개 · ${f.interviews}건`,
              detail: `꼬리질문 ${f.followUps}개`,
              color: `var(${TIER_TOKEN[f.tier]})`,
            }))}
          />
        )}
      </Card>
    </>
  );
}

function LlmCards({ llm }: { llm: LlmDaily }) {
  const daily = llm.daily.slice(-DAILY_BARS);
  const every = daily.length > 10 ? 5 : 1;
  return (
    <>
      <Card title="LLM 일별 호출">
        <BarChart
          title="LLM 일별 호출 수"
          series={[{ name: '호출', color: 'var(--c-cyan)' }]}
          data={daily.map((d) => ({ label: mmdd(d.date), values: [d.calls] }))}
          xLabelEvery={every}
        />
      </Card>
      <Card title="LLM 일별 토큰">
        <BarChart
          title="LLM 일별 토큰"
          series={[
            { name: '입력 토큰', color: 'var(--c-violet)' },
            { name: '출력 토큰', color: 'var(--c-cyan)' },
          ]}
          data={daily.map((d) => ({ label: mmdd(d.date), values: [d.inTok, d.outTok] }))}
          formatValue={(v) => (v >= 1000 ? `${Math.round(v / 100) / 10}k` : String(v))}
          xLabelEvery={every}
        />
      </Card>
      <Card title="op별 평균 응답시간·실패·잘림" wide>
        <HBarChart
          width={WIDE}
          valueWidth={220}
          title="op별 평균 응답시간"
          data={llm.ops.map((o) => ({
            key: o.op,
            label: o.op,
            value: o.avgMs,
            valueText: `${num(Math.round(o.avgMs))}ms · 실패 ${pctText(o.failureRate)} · 잘림 ${pctText(o.truncatedRate)}`,
            detail: `${o.calls}회 중 실패 ${o.failures}, 잘림 ${o.truncated}`,
            color: o.failures > 0 ? 'var(--c-danger)' : 'var(--c-cyan)',
          }))}
        />
      </Card>
    </>
  );
}

function PeriodFilter({ value, onChange }: { value: Period; onChange: (p: Period) => void }) {
  return (
    <div role="radiogroup" aria-label="기간" className={styles.segmented}>
      {PERIODS.map((p) => (
        <button
          key={p}
          type="button"
          role="radio"
          aria-checked={p === value}
          className={p === value ? styles.segmentOn : styles.segment}
          onClick={() => onChange(p)}
        >
          {periodLabel(p)}
        </button>
      ))}
    </div>
  );
}

/** 대시보드: 요약 카드 + 그래프 (기간 ?days=7|30|all, 기본 30) */
export function DashboardPage() {
  const [params, setParams] = useSearchParams();
  const period = parsePeriod(params.get('days'));
  const { data, error, loading } = useAdminLoad<DashboardData>(`dash|${period}`, async (signal) => {
    const [overview, breakdown, llm] = await Promise.all([
      adminApi.statsOverview(period, signal),
      adminApi.statsBreakdown(period, signal),
      adminApi.statsLlmDaily(period, signal),
    ]);
    return { overview, breakdown, llm };
  });

  return (
    <>
      <div className={styles.pageHead}>
        <h1 className={styles.pageTitle}>대시보드</h1>
        <PeriodFilter
          value={period}
          onChange={(p) => setParams(p === 30 ? {} : { days: p === 0 ? 'all' : String(p) })}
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
            {period === 0 ? '전체 기간' : `최근 ${period}일`} ({data.overview.from}~). 평균 점수·합격률은 평가 완료된 면접 기준,
            지역·분야는 회사를 골라 본 면접만 셉니다.
          </p>
          <SummaryCards o={data.overview} />
          <div className={styles.grid}>
            <Card title="일별 면접 수" wide>
              <BarChart
                width={WIDE}
                title="일별 면접 수"
                series={[
                  { name: '완료', color: 'var(--c-success)' },
                  { name: '진행 중', color: 'var(--c-violet)' },
                ]}
                data={data.overview.daily.slice(-DAILY_BARS).map((d) => ({ label: mmdd(d.date), values: [d.finished, d.inProgress] }))}
                xLabelEvery={data.overview.daily.length > 10 ? 5 : 1}
              />
            </Card>
            <Card title="점수 분포">
              <Histogram title="점수 분포" buckets={data.overview.histogram} passScore={data.overview.passScore} />
            </Card>
            <Card title="회사 규모별 합격률">
              <HBarChart
                title="회사 규모별 합격률"
                max={1}
                data={data.breakdown.tiers.map((t) => ({
                  key: t.key,
                  label: t.label,
                  value: t.passRate ?? 0,
                  valueText: `${pctText(t.passRate)} · ${t.interviews}건`,
                  detail: `완료 ${t.finished}건, 평균 ${score(t.avgTotal)}`,
                  color: `var(${TIER_TOKEN[t.key as CompanyTier]})`,
                }))}
              />
            </Card>
            <Card title="지역별">
              <HBarChart title="지역별 면접 수" data={countRows(data.breakdown.regions)} />
            </Card>
            <Card title="분야별">
              <HBarChart title="분야별 면접 수" data={countRows(data.breakdown.domains)} color="var(--c-cyan)" />
            </Card>
            <LevelsCard days={period} />
            <LlmCards llm={data.llm} />
          </div>
        </>
      )}
    </>
  );
}
