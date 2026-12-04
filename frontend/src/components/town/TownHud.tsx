import type React from 'react';
import { Link } from 'react-router';

import type { Company } from '../../api/types';
import { MAP_TILES_H, MAP_TILES_W, TILE } from '../../game/config/world';
import { DISTRICTS } from '../../game/maps/districts';
import { BUILDINGS } from '../../game/maps/townLayout';
import { NOT_READY_LABEL } from '../../game/town/companyMap';
import { matchRequiredSkills } from '../../lib/skillMatch';
import { TierBadge } from './TierBadge';
import styles from './TownHud.module.css';

const SKILL_CHIPS = 4;

interface PlayerPanelProps {
  name: string;
  skills: readonly string[];
  district: string | null;
}

/** 왼쪽 위: 내 캐릭터 이름·현재 지구·내 스택·조작법 */
export function PlayerPanel({ name, skills, district }: PlayerPanelProps) {
  const shown = skills.slice(0, SKILL_CHIPS);
  const more = skills.length - shown.length;
  return (
    <section className={styles.player} aria-label="내 캐릭터">
      <div className={styles.playerName}>{name}</div>
      <div className={styles.playerPlace}>📍 {district ?? '마을'}</div>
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
        <kbd>WASD</kbd> 이동 · 문 앞 <kbd>E</kbd>
      </p>
      <Link className={styles.customize} to="/character">
        캐릭터 꾸미기
      </Link>
    </section>
  );
}

interface MinimapProps {
  /** 플레이어 월드 px */
  position: { x: number; y: number } | null;
  nearId: string | null;
}

const hex = (color: number) => `#${color.toString(16).padStart(6, '0')}`;

/** 오른쪽 아래: 지구(구역 색)·건물(규모 색)·내 위치 */
export function Minimap({ position, nearId }: MinimapProps) {
  return (
    <figure className={styles.minimap} aria-label="미니맵">
      <svg viewBox={`0 0 ${MAP_TILES_W} ${MAP_TILES_H}`} role="img" aria-label="마을 지도">
        <rect className={styles.mapGround} x={0} y={0} width={MAP_TILES_W} height={MAP_TILES_H} />
        {DISTRICTS.map((d) => (
          <rect
            key={d.key}
            x={d.rect.tileX}
            y={d.rect.tileY}
            width={d.rect.widthTiles}
            height={d.rect.heightTiles}
            fill={hex(d.color)}
            className={styles.mapDistrict}
          />
        ))}
        {BUILDINGS.map((b) => (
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
    </figure>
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

/** HUD 레이어 (캔버스 위 전체, 빈 곳은 클릭이 캔버스로 통과) */
export function HudLayer({ compact, children }: { compact: boolean; children: React.ReactNode }) {
  return (
    <div className={compact ? `${styles.layer} ${styles.compact}` : styles.layer} data-testid="town-hud" data-compact={compact}>
      {children}
    </div>
  );
}
