import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { Feature, Geometry } from 'geojson';

import type { Region } from '../../api/types';
import { devLog } from '../../lib/devLog';
import styles from './KoreaMap.module.css';
import { INSET, WORLD_H, WORLD_W, buildWorldGeometry, loadKorea, regionColor, type WorldGeometry } from './worldGeo';

interface KoreaMapProps {
  regions: readonly Region[];
  current: string | null;
  selected: string | null;
  hovered: string | null;
  onHover: (id: string | null) => void;
  onSelect: (id: string) => void;
}

/**
 * 대한민국 지도(world-atlas) 위 지역 영역: 대덕·부산은 원, 수도권 5곳은 오른쪽 위 확대 지도의 보로노이 칸.
 * 잠긴 지역은 회색 + 자물쇠, 마우스를 올리면 "준비 중"
 */
export default function KoreaMap({ regions, current, selected, hovered, onHover, onSelect }: KoreaMapProps) {
  const [korea, setKorea] = useState<Feature<Geometry> | null>(null);
  const [failed, setFailed] = useState(false);
  const [locked, setLocked] = useState<string | null>(null);
  const uid = useId().replace(/:/g, '');
  const logged = useRef(false);

  useEffect(() => {
    let alive = true;
    loadKorea().then(
      (f) => alive && setKorea(f),
      () => alive && setFailed(true),
    );
    return () => {
      alive = false;
    };
  }, []);

  const geo: WorldGeometry | null = useMemo(() => (korea ? buildWorldGeometry(korea, regions) : null), [korea, regions]);

  useEffect(() => {
    if (!geo || logged.current) return;
    logged.current = true;
    devLog(`[WORLD] projection ok regions=${geo.regions.length + geo.inset.cells.length} inset=${geo.inset.cells.length}`);
  }, [geo]);

  if (failed) return <p className={styles.fallback}>지도를 불러오지 못했어요.</p>;
  if (!geo) return <p className={styles.fallback}>지도를 그리는 중…</p>;

  const byId = new Map(regions.map((r, i) => [r.id, { region: r, color: regionColor(r.id, i) }]));
  const ids = {
    sea: `${uid}-sea`,
    korea: `${uid}-korea`,
    insetKorea: `${uid}-inset-korea`,
    capital: `${uid}-capital`,
  };
  const lockedArea = geo.locked.find((a) => a.id === locked) ?? null;

  /** 지역 도형 공통: 버튼 역할, 마우스·키보드로 보기, 눌러서 고르기 */
  const shapeProps = (id: string) => {
    const r = byId.get(id)!.region;
    return {
      role: 'button',
      tabIndex: 0,
      'aria-label': r.name,
      'aria-pressed': selected === id,
      'data-testid': `region-shape-${id}`,
      'data-current': current === id,
      'data-selected': selected === id,
      'data-hovered': hovered === id,
      className: styles.region,
      onMouseEnter: () => onHover(id),
      onFocus: () => onHover(id),
      onBlur: () => onHover(null),
      onClick: () => onSelect(id),
      onKeyDown: (e: KeyboardEvent) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(id);
        }
      },
    };
  };

  return (
    <div className={styles.wrap}>
      <svg viewBox={`0 0 ${WORLD_W} ${WORLD_H}`} className={styles.svg}>
        <defs>
          <linearGradient id={ids.sea} x1="0" y1="0" x2="0.4" y2="1">
            <stop offset="0" stopColor="#163a5f" />
            <stop offset="1" stopColor="#0a1a2e" />
          </linearGradient>
          <clipPath id={ids.korea}>
            <path d={geo.koreaPath} />
          </clipPath>
          <clipPath id={ids.insetKorea}>
            <path d={geo.inset.koreaPath} />
          </clipPath>
          <clipPath id={ids.capital}>
            <path d={geo.inset.capitalPath} />
          </clipPath>
        </defs>
        <rect width={WORLD_W} height={WORLD_H} fill={`url(#${ids.sea})`} rx={12} />
        <path d={geo.koreaPath} className={styles.land} />

        {/* 잠긴 지역 */}
        {geo.locked.map((a) => (
          <g
            key={a.id}
            role="img"
            aria-label={`${a.name} 준비 중`}
            data-testid={`locked-${a.id}`}
            className={styles.locked}
            onMouseEnter={() => setLocked(a.id)}
            onMouseLeave={() => setLocked(null)}
          >
            <circle cx={a.cx} cy={a.cy} r={a.r} clipPath={`url(#${ids.korea})`} />
            <text x={a.cx} y={a.cy + 5} className={styles.lockIcon} aria-hidden="true">
              🔒
            </text>
          </g>
        ))}

        {/* 수도권 묶음 (확대 지도에서 고른다) */}
        <g className={styles.capitalGroup} data-testid="capital-group">
          <path d={geo.capital.path} clipPath={`url(#${ids.korea})`} />
          <text x={geo.capital.labelX - 34} y={geo.capital.labelY - 14} className={styles.label}>
            수도권
          </text>
          <text x={geo.capital.labelX + 14} y={geo.capital.labelY - 14} className={styles.zoomMark}>
            확대 ↗
          </text>
          <line x1={geo.capital.labelX + 40} y1={geo.capital.labelY - 22} x2={INSET.x} y2={INSET.y + INSET.height} className={styles.leader} />
        </g>

        {/* 수도권 밖 지역 (원) */}
        {geo.regions.map((c) => {
          const meta = byId.get(c.id)!;
          return (
            <g key={c.id} {...shapeProps(c.id)}>
              <circle cx={c.cx} cy={c.cy} r={c.r} fill={meta.color} clipPath={`url(#${ids.korea})`} className={styles.fill} />
              <text x={c.cx} y={c.cy - c.r - 6} className={styles.label}>
                {meta.region.name}
              </text>
            </g>
          );
        })}

        {/* 수도권 확대 */}
        <g data-testid="capital-inset" aria-label="수도권 확대 지도">
          <rect x={INSET.x} y={INSET.y} width={INSET.width} height={INSET.height} rx={8} className={styles.insetFrame} />
          <svg x={INSET.x} y={INSET.y} width={INSET.width} height={INSET.height} viewBox={`0 0 ${INSET.width} ${INSET.height}`}>
            <path d={geo.inset.koreaPath} className={styles.land} />
            <g clipPath={`url(#${ids.insetKorea})`}>
              <g clipPath={`url(#${ids.capital})`}>
                {geo.inset.cells.map((c) => (
                  <g key={c.id} {...shapeProps(c.id)}>
                    <path d={c.path} fill={byId.get(c.id)!.color} className={styles.fill} />
                  </g>
                ))}
              </g>
              <path d={geo.inset.riverPath} className={styles.river} />
            </g>
            {geo.inset.cells.map((c) => (
              <text key={c.id} x={c.labelX} y={c.labelY} className={styles.insetLabel} aria-hidden="true">
                {byId.get(c.id)!.region.name}
              </text>
            ))}
            <text x={10} y={16} className={styles.insetTitle}>
              수도권 확대
            </text>
          </svg>
        </g>
      </svg>
      {lockedArea && (
        <div
          role="tooltip"
          className={styles.tooltip}
          style={{ left: `${(lockedArea.cx / WORLD_W) * 100}%`, top: `${((lockedArea.cy - lockedArea.r) / WORLD_H) * 100}%` }}
        >
          {lockedArea.name} · 준비 중
        </div>
      )}
    </div>
  );
}
