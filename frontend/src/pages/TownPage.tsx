import * as Phaser from 'phaser';
import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';

import type { Company } from '../api/types';
import { EventBus, TOWN_EVENTS, type InteractPayload } from '../game/EventBus';
import type { CharacterAppearance } from '../game/character/CharacterAppearance';
import { createTownGameConfig } from '../game/config/gameConfig';
import { BUILDINGS } from '../game/maps/townLayout';
import { loadProfile } from '../game/profile/profileStorage';
import { matchBuildingsToCompanies } from '../game/town/companyMap';
import { useCompanies } from '../hooks/useCompanies';
import styles from './TownPage.module.css';

/** 2D 마을. 내 캐릭터가 없으면 먼저 만들게 한다 */
export default function TownPage() {
  const [profile] = useState(loadProfile);
  if (!profile.exists) {
    return <Navigate to="/character" replace />;
  }
  return <TownLoader appearance={profile.profile.appearance} />;
}

/** 회사 카탈로그를 받은 뒤 마을을 연다 (실패해도 열고 건물은 "준비 중") */
function TownLoader({ appearance }: { appearance: CharacterAppearance }) {
  const catalog = useCompanies();
  if (catalog.status === 'loading') {
    return <p className={styles.notice}>마을 지도를 불러오는 중…</p>;
  }
  return <TownGame appearance={appearance} companies={catalog.companies} />;
}

/** 레이아웃 companyId가 카탈로그에 없으면 개발 모드에서 알린다 */
function reportMismatch(companies: readonly Company[] | null): void {
  if (!import.meta.env.DEV || companies === null) {
    return;
  }
  const { missing, tierMismatch } = matchBuildingsToCompanies(BUILDINGS, companies);
  if (missing.length > 0 || tierMismatch.length > 0) {
    console.error(`[TOWN] layout/catalog mismatch missing=${missing.join(',')} tier=${tierMismatch.join(',')}`);
  }
}

/** 건물 문 앞에서 E/Space → 그 회사 면접실 (빠른 모드 /는 그대로) */
function TownGame({ appearance, companies }: { appearance: CharacterAppearance; companies: Company[] | null }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const from = params.get('from');
  // 개발 모드에서만: /town?debugTiles=1 → 타일 카탈로그
  const debugTiles = import.meta.env.DEV && params.get('debugTiles') === '1';
  // 개발 모드에서만: /town?debugCollision=1 → 충돌 박스 오버레이 (F3로도 켜고 끔)
  const debugCollision = import.meta.env.DEV && params.get('debugCollision') === '1';
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    reportMismatch(companies);
  }, [companies]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return undefined;
    }
    const game = new Phaser.Game(createTownGameConfig(container, { spawnFrom: from, appearance, companies, debugTiles, debugCollision }));
    const onInteract = ({ tier }: InteractPayload) => {
      navigate(`/room/new?tier=${encodeURIComponent(tier)}`);
    };
    EventBus.on(TOWN_EVENTS.interact, onInteract);
    return () => {
      // 리스너를 먼저 떼고 게임을 정리 (재방문 시 입력·캔버스 중복 방지)
      EventBus.off(TOWN_EVENTS.interact, onInteract);
      game.destroy(true);
    };
  }, [from, navigate, appearance, companies, debugTiles, debugCollision]);

  return (
    <main className={styles.page}>
      <div className={styles.header}>
        <h1 className={styles.title}>마을</h1>
        <p className={styles.help}>
          <kbd>방향키</kbd>/<kbd>WASD</kbd> 이동 · 건물 문 앞에서 <kbd>E</kbd> 또는 <kbd>Space</kbd>로 들어가기 ·{' '}
          <Link to="/character">캐릭터 꾸미기</Link>
        </p>
      </div>
      <div ref={containerRef} className={styles.game} data-testid="town-game" />
    </main>
  );
}
