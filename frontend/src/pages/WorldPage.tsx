import { useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router';

import type { Region } from '../api/types';
import { TIER_SHORT, TIER_TOKEN } from '../game/config/buildings';
import { loadProfile } from '../game/profile/profileStorage';
import { devLog } from '../lib/devLog';
import { useRegions } from '../hooks/useRegions';
import KoreaMap from '../components/world/KoreaMap';
import styles from './WorldPage.module.css';

/** 지역 선택 (월드맵). 지역 영역에 마우스를 올리면 지역 카드, 누르면 카드 고정 + [이 지역으로 출발] */
export default function WorldPage() {
  const [profile] = useState(loadProfile);
  if (!profile.exists) {
    return <Navigate to="/character" replace />;
  }
  return <WorldMap lastRegionId={profile.profile.lastRegionId ?? null} />;
}

function WorldMap({ lastRegionId }: { lastRegionId: string | null }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  // 지금 지역: 마을에서 왔으면 ?from=, 상단 메뉴로 왔으면 마지막으로 있던 지역
  const current = params.get('from') ?? lastRegionId;
  const state = useRegions();
  const [hovered, setHovered] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const logged = useRef<string | null>(null);

  const regions = useMemo(() => state.regions ?? [], [state.regions]);
  const shownId = hovered ?? selected ?? (current && regions.some((r) => r.id === current) ? current : null);
  const shown = regions.find((r) => r.id === shownId) ?? null;
  const currentRegion = regions.find((r) => r.id === current) ?? null;

  useEffect(() => {
    if (!hovered || logged.current === hovered) return;
    const r = regions.find((x) => x.id === hovered);
    if (!r) return;
    logged.current = hovered;
    devLog(`[WORLD] hover region=${r.id} companies=${r.companyCount}`);
  }, [hovered, regions]);

  const go = (r: Region) => {
    devLog(`[WORLD] depart region=${r.id}`);
    navigate(`/town/${encodeURIComponent(r.id)}`);
  };

  return (
    <main className={styles.page}>
      <header className={styles.head}>
        <h1 className={styles.title}>어느 지역에서 취업해 볼까요?</h1>
        <p className={styles.sub}>지역마다 회사 분야와 규모가 달라요. 지역에 마우스를 올려 보고, 눌러서 고르세요. 수도권은 오른쪽 위 확대 지도에서 골라요.</p>
      </header>
      {state.status === 'loading' && <p className={styles.notice}>지역 정보를 불러오는 중…</p>}
      {state.status === 'error' && (
        <div className={styles.notice} role="alert">
          <p>지역 정보를 불러오지 못했어요. 백엔드가 켜져 있는지 확인하세요.</p>
          <button type="button" className={styles.depart} onClick={state.retry}>
            다시 시도
          </button>
        </div>
      )}
      {state.status === 'ready' && currentRegion && (
        <p className={styles.back}>
          지금 지역: <strong>{currentRegion.name}</strong>{' '}
          <button type="button" className={styles.backButton} onClick={() => go(currentRegion)}>
            현재 지역으로 돌아가기
          </button>
        </p>
      )}
      {state.status === 'ready' && (
        <div className={styles.layout}>
          <div className={styles.map} data-testid="world-map" onMouseLeave={() => setHovered(null)}>
            <KoreaMap
              regions={regions}
              current={current}
              selected={selected}
              hovered={hovered}
              onHover={setHovered}
              onSelect={setSelected}
            />
          </div>
          <RegionCard
            region={shown}
            fixed={shown !== null && shown.id === selected}
            current={shown !== null && shown.id === current}
            onDepart={go}
          />
        </div>
      )}
    </main>
  );
}

interface RegionCardProps {
  region: Region | null;
  /** 핀을 눌러 고른 지역 (출발 버튼) */
  fixed: boolean;
  /** 버스 정류장에서 온 지금 지역 */
  current: boolean;
  onDepart: (r: Region) => void;
}

/** 지역 카드: 이름·설명·특화 칩·회사 수·규모별 막대·분야별 수 */
function RegionCard({ region, fixed, current, onDepart }: RegionCardProps) {
  if (!region) {
    return (
      <aside className={styles.card} aria-label="지역 정보">
        <p className={styles.empty}>지도에서 지역을 골라 보세요.</p>
      </aside>
    );
  }
  const max = Math.max(1, ...region.tierCounts.map((t) => t.count));
  return (
    <aside className={styles.card} aria-label={`${region.name} 지역 정보`} data-testid="region-card">
      <div className={styles.cardHead}>
        <h2 className={styles.cardTitle}>{region.name}</h2>
        {current && <span className={styles.currentBadge}>지금 지역</span>}
      </div>
      <p className={styles.desc}>{region.description}</p>
      <ul className={styles.chips} aria-label="특화 분야">
        {region.specialtyLabels.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ul>
      <p className={styles.total}>
        회사 <strong data-testid="region-total">{region.companyCount}</strong>곳
      </p>
      <ul className={styles.bars} aria-label="규모별 회사 수">
        {region.tierCounts.map((t) => (
          <li key={t.tier} data-testid={`tier-${t.tier}`}>
            <span className={styles.barLabel}>{TIER_SHORT[t.tier]}</span>
            <span className={styles.barTrack}>
              <span
                className={styles.barFill}
                style={{ width: `${(t.count / max) * 100}%`, background: `var(${TIER_TOKEN[t.tier]})` }}
              />
            </span>
            <span className={styles.barCount}>{t.count}</span>
          </li>
        ))}
      </ul>
      <ul className={styles.domains} aria-label="분야별 회사 수">
        {region.domainCounts.map((d) => (
          <li key={d.domain}>
            {d.label} <strong>{d.count}</strong>
          </li>
        ))}
      </ul>
      {fixed && (
        <button type="button" className={styles.depart} onClick={() => onDepart(region)}>
          이 지역으로 출발
        </button>
      )}
    </aside>
  );
}
