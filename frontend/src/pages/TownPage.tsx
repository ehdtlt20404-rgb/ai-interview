import * as Phaser from 'phaser';
import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';

import { EventBus, TOWN_EVENTS, type EnterBuildingPayload } from '../game/EventBus';
import type { CharacterAppearance } from '../game/character/CharacterAppearance';
import { createTownGameConfig } from '../game/config/gameConfig';
import { loadProfile } from '../game/profile/profileStorage';
import styles from './TownPage.module.css';

/** 2D 마을. 내 캐릭터가 없으면 먼저 만들게 한다 */
export default function TownPage() {
  const [profile] = useState(loadProfile);
  if (!profile.exists) {
    return <Navigate to="/character" replace />;
  }
  return <TownGame appearance={profile.profile.appearance} />;
}

/** 건물 문 앞에서 E/Space → 그 회사 면접실 (빠른 모드 /는 그대로) */
function TownGame({ appearance }: { appearance: CharacterAppearance }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const from = params.get('from');
  // 개발 모드에서만: /town?debugTiles=1 → 타일 카탈로그
  const debugTiles = import.meta.env.DEV && params.get('debugTiles') === '1';
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return undefined;
    }
    const game = new Phaser.Game(createTownGameConfig(container, from, appearance, debugTiles));
    const onEnter = ({ tier }: EnterBuildingPayload) => {
      navigate(`/room/new?tier=${encodeURIComponent(tier)}`);
    };
    EventBus.on(TOWN_EVENTS.enterBuilding, onEnter);
    return () => {
      // 리스너를 먼저 떼고 게임을 정리 (재방문 시 입력·캔버스 중복 방지)
      EventBus.off(TOWN_EVENTS.enterBuilding, onEnter);
      game.destroy(true);
    };
  }, [from, navigate, appearance, debugTiles]);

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
