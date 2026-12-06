import type React from 'react';
import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';

import type { Company } from '../../api/types';
import { MAP_TILES_H, MAP_TILES_W, TILE } from '../../game/config/world';
import { minimapHoverAt, terrainRuns, type MinimapHover, type MinimapLayout } from '../../game/logic/minimap';
import { NOT_READY_LABEL } from '../../game/town/companyMap';
import { devLog } from '../../lib/devLog';
import { matchRequiredSkills } from '../../lib/skillMatch';
import { TierBadge } from './TierBadge';
import styles from './TownHud.module.css';

const SKILL_CHIPS = 4;

interface PlayerPanelProps {
  name: string;
  skills: readonly string[];
  district: string | null;
  /** 지금 지역 이름 */
  region?: string;
  /** 지금 지역 id: 있으면 [지역 이동] 버튼 (월드맵에 지금 지역 표시) */
  regionId?: string;
}

/** 왼쪽 위: 내 캐릭터 이름·현재 지구·내 스택·조작법 */
export function PlayerPanel({ name, skills, district, region, regionId }: PlayerPanelProps) {
  const shown = skills.slice(0, SKILL_CHIPS);
  const more = skills.length - shown.length;
  return (
    <section className={styles.player} aria-label="내 캐릭터">
      <div className={styles.playerName}>{name}</div>
      <div className={styles.playerPlace}>
        <span>
          📍 {region ? `${region} · ` : ''}
          {district ?? '마을'}
        </span>
        {regionId && (
          <Link className={styles.moveRegion} to={`/world?from=${encodeURIComponent(regionId)}`}>
            지역 이동
          </Link>
        )}
      </div>
      {skills.length > 0 ? (
        <ul className={styles.skills} aria-label="내 스택">
          {shown.map((s) => (
            <li key={s}>{s}</li>
          ))}
          {more > 0 && <li className={styles.more}>+{more}</li>}
        </ul>
      ) : (
        <p className={styles.noSkills}>
          <Link to="/character">이력서에 스택을 넣어 보세요</Link>
        </p>
      )}
      <p className={styles.keys}>
        <kbd>WASD</kbd> 이동 · 문 앞·정류장 <kbd>E</kbd>
      </p>
      <Link className={styles.customize} to="/character">
        캐릭터 꾸미기
      </Link>
      <Link className={styles.credits} to="/credits">
        Credits
      </Link>
    </section>
  );
}

interface MinimapProps {
  /** 지금 마을 (지구·건물) */
  layout: MinimapLayout;
  /** 플레이어 월드 px */
  position: { x: number; y: number } | null;
  nearId: string | null;
  /** 건물 점 호버에 보일 회사 (id → 회사). 없으면 "준비 중" */
  companies?: ReadonlyMap<string, Company>;
}

interface HoverState {
  hover: MinimapHover;
  /** 미니맵 안 마우스 위치(px) — 툴팁 기준점 */
  x: number;
  y: number;
}


/**
 * 오른쪽 아래: 지구(구역 색)·건물(규모 색)·내 위치.
 * 마우스를 올리면 그 자리의 지구(이름·분야·규모별 회사 수) 또는 건물(회사명·규모 배지) 툴팁. 클릭해도 이동하지 않는다
 */
export function Minimap({ layout, position, nearId, companies }: MinimapProps) {
  const [hover, setHover] = useState<HoverState | null>(null);
  const runs = useMemo(() => terrainRuns(layout.terrain), [layout.terrain]);
  const lastLogged = useRef<string | null>(null);

  const onMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const next = minimapHoverAt(x, y, rect, layout);
    if (next.kind === 'neighborhood' && lastLogged.current !== next.summary.key) {
      lastLogged.current = next.summary.key;
      devLog(`[MINIMAP] hover district=${next.summary.title} companies=${next.summary.total}`);
    }
    setHover({ hover: next, x, y });
  };

  return (
    <figure className={styles.minimap} aria-label="미니맵">
      <svg
        viewBox={`0 0 ${MAP_TILES_W} ${MAP_TILES_H}`}
        role="img"
        aria-label="마을 지도"
        data-testid="minimap-svg"
        onMouseMove={onMove}
        onMouseLeave={() => {
          setHover(null);
          lastLogged.current = null;
        }}
      >
        <rect className={styles.mapGround} x={0} y={0} width={MAP_TILES_W} height={MAP_TILES_H} />
        {runs.map((r) => (
          <rect key={`${r.x},${r.y}`} x={r.x} y={r.y} width={r.width} height={1} className={styles.mapTerrain} data-terrain={r.code} />
        ))}
        {layout.roads.map((r) => (
          <rect
            key={`road-${r.tileX},${r.tileY}`}
            x={r.tileX}
            y={r.tileY}
            width={r.widthTiles}
            height={r.heightTiles}
            className={styles.mapRoad}
            data-testid="minimap-road"
          />
        ))}
        <rect
          x={layout.plaza.tileX}
          y={layout.plaza.tileY}
          width={layout.plaza.widthTiles}
          height={layout.plaza.heightTiles}
          className={styles.mapPlaza}
        />
        {layout.fillers.map((f) => (
          <rect
            key={`filler-${f.tileX},${f.tileY}`}
            x={f.tileX}
            y={f.tileY}
            width={f.widthTiles}
            height={f.heightTiles}
            className={styles.mapFiller}
          />
        ))}
        {layout.buildings.map((b) => (
          <rect
            key={b.companyId}
            x={b.tileX}
            y={b.tileY}
            width={b.widthTiles}
            height={b.heightTiles}
            className={styles.mapBuilding}
            data-tier={b.tier}
            data-near={b.companyId === nearId}
          />
        ))}
        {position && (
          <circle
            className={styles.mapPlayer}
            data-testid="minimap-player"
            cx={position.x / TILE}
            cy={position.y / TILE}
            r={1.6}
          />
        )}
      </svg>
      {hover && <MinimapTooltip state={hover} companies={companies} />}
    </figure>
  );
}

function MinimapTooltip({ state, companies }: { state: HoverState; companies?: ReadonlyMap<string, Company> }) {
  const { hover } = state;
  let body: React.ReactNode;
  if (hover.kind === 'building') {
    const company = companies?.get(hover.building.companyId);
    body = (
      <div className={styles.tipTitle}>
        <span>{company?.name ?? NOT_READY_LABEL}</span>
        <TierBadge tier={hover.building.tier} />
      </div>
    );
  } else if (hover.kind === 'neighborhood') {
    const s = hover.summary;
    body = (
      <>
        <div className={styles.tipTitle}>{s.title}</div>
        <div className={styles.tipField}>{s.field}</div>
        <div className={styles.tipCounts}>{s.countText}</div>
      </>
    );
  } else {
    body = <div className={styles.tipField}>대로</div>;
  }
  return (
    <div className={styles.tooltip} style={{ left: state.x, top: state.y }} role="tooltip" data-testid="minimap-tooltip">
      {body}
    </div>
  );
}

/** 위 가운데: 지구에 들어서면 잠깐 뜨는 배너 (seq가 바뀔 때마다 CSS 애니메이션을 다시 재생) */
export function DistrictBanner({ title, seq }: { title: string | null; seq: number }) {
  if (!title) return null;
  return (
    <div key={seq} className={styles.banner} role="status" aria-live="polite" data-testid="district-banner">
      📍 {title}
    </div>
  );
}

interface DoorHintProps {
  company: Company | null;
  /** 내 이력서 스택 (필수 스택 일치 표시) */
  mySkills: readonly string[];
  screenX: number;
  screenY: number;
}

const HINT_SKILLS = 4;

/**
 * 문 앞 말풍선 (위치는 Phaser가 보낸 화면 좌표).
 * 1줄 회사명 + 규모 배지 / 2줄 분야 · 필수 스택 칩 4개 / 3줄 [E] 채용공고 보기
 */
export function DoorHint({ company, mySkills, screenX, screenY }: DoorHintProps) {
  const skills = company ? matchRequiredSkills(company.requiredSkills, mySkills).slice(0, HINT_SKILLS) : [];
  return (
    <div className={styles.hint} style={{ left: screenX, top: screenY }} role="status" data-testid="door-hint">
      <div className={styles.hintTitle}>
        <span>{company?.name ?? NOT_READY_LABEL}</span>
        {company && <TierBadge tier={company.tier} />}
      </div>
      {company ? (
        <>
          <div className={styles.hintMeta}>
            <span className={styles.hintDomain}>{company.domainLabel}</span>
            <ul className={styles.hintSkills} aria-label="필수 스택">
              {skills.map((s) => (
                <li key={s.skill} data-matched={s.matched}>
                  {s.matched ? '✓' : ''}
                  {s.skill}
                </li>
              ))}
            </ul>
          </div>
          <div className={styles.hintAction}>
            <kbd>E</kbd> 채용공고 보기
          </div>
        </>
      ) : (
        <div className={styles.hintMeta}>회사 정보를 불러오지 못했어요</div>
      )}
    </div>
  );
}

/** 버스 정류장 앞 말풍선: E로 지역 선택 */
export function BusHint({ screenX, screenY }: { screenX: number; screenY: number }) {
  return (
    <div className={styles.hint} style={{ left: screenX, top: screenY }} role="status" data-testid="bus-hint">
      <div className={styles.hintTitle}>
        <span>🚌 버스 정류장</span>
      </div>
      <div className={styles.hintAction}>
        <kbd>E</kbd> 다른 지역으로
      </div>
    </div>
  );
}

/** HUD 레이어 (캔버스 위 전체, 빈 곳은 클릭이 캔버스로 통과) */
export function HudLayer({ compact, children }: { compact: boolean; children: React.ReactNode }) {
  return (
    <div className={compact ? `${styles.layer} ${styles.compact}` : styles.layer} data-testid="town-hud" data-compact={compact}>
      {children}
    </div>
  );
}
