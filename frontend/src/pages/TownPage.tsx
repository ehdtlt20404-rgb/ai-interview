import * as Phaser from 'phaser';
import { useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import { EventBus, TOWN_EVENTS, type EnterBuildingPayload } from '../game/EventBus';
import { createTownGameConfig } from '../game/config/gameConfig';
import styles from './TownPage.module.css';

/** 2D 마을. 건물 문 앞에서 E/Space → 그 회사 규모로 면접 설정 화면 */
export default function TownPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const from = params.get('from');
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return undefined;
    }
    const game = new Phaser.Game(createTownGameConfig(container, from));
    const onEnter = ({ tier }: EnterBuildingPayload) => {
      navigate(`/?tier=${encodeURIComponent(tier)}`);
    };
    EventBus.on(TOWN_EVENTS.enterBuilding, onEnter);
    return () => {
      // 리스너를 먼저 떼고 게임을 정리 (재방문 시 입력·캔버스 중복 방지)
      EventBus.off(TOWN_EVENTS.enterBuilding, onEnter);
      game.destroy(true);
    };
  }, [from, navigate]);

  return (
    <main className={styles.page}>
      <div className={styles.header}>
        <h1 className={styles.title}>마을</h1>
        <p className={styles.help}>
          <kbd>방향키</kbd>/<kbd>WASD</kbd> 이동 · 건물 문 앞에서 <kbd>E</kbd> 또는 <kbd>Space</kbd>로 들어가기
        </p>
      </div>
      <div ref={containerRef} className={styles.game} data-testid="town-game" />
    </main>
  );
}
