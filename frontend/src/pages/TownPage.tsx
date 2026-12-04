import * as Phaser from 'phaser';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router';

import type { Company } from '../api/types';
import { PostingCard } from '../components/PostingCard';
import { DistrictBanner, DoorHint, HudLayer, Minimap, PlayerPanel } from '../components/town/TownHud';
import {
  EventBus,
  TOWN_EVENTS,
  type DistrictPayload,
  type InteractPayload,
  type NearPayload,
  type PositionPayload,
} from '../game/EventBus';
import { createTownGameConfig } from '../game/config/gameConfig';
import { townZoomFor } from '../game/logic/viewport';
import { BUILDINGS } from '../game/maps/townLayout';
import { loadProfile, type StoredProfile } from '../game/profile/profileStorage';
import { matchBuildingsToCompanies } from '../game/town/companyMap';
import { devLog } from '../lib/devLog';
import { loadGameFont } from '../lib/gameFont';
import { matchRequiredSkills } from '../lib/skillMatch';
import { useCompanies } from '../hooks/useCompanies';
import { useViewportSize } from '../hooks/useViewportSize';
import styles from './TownPage.module.css';

/** 2D 마을. 내 캐릭터가 없으면 먼저 만들게 한다 */
export default function TownPage() {
  const [profile] = useState(loadProfile);
  if (!profile.exists) {
    return <Navigate to="/character" replace />;
  }
  return <TownLoader profile={profile.profile} />;
}

/** 게임 픽셀 폰트(간판 글자)를 기다린다. 실패·시간 초과여도 진행 */
function useGameFontReady(): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let alive = true;
    void loadGameFont().then(() => {
      if (alive) setReady(true);
    });
    return () => {
      alive = false;
    };
  }, []);
  return ready;
}

/** 회사 카탈로그(+ 간판 폰트)를 받은 뒤 마을을 연다 (카탈로그 실패해도 열고 건물은 "준비 중") */
function TownLoader({ profile }: { profile: StoredProfile }) {
  const catalog = useCompanies();
  const fontReady = useGameFontReady();
  if (catalog.status === 'loading' || !fontReady) {
    return (
      <main className={styles.page}>
        <p className={styles.notice}>마을 지도를 불러오는 중…</p>
      </main>
    );
  }
  return <TownGame profile={profile} companies={catalog.companies} />;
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

/**
 * 마을: 네비 아래 전체를 캔버스로 채우고, HUD(패널·미니맵·배너·문 앞 말풍선)는 React로 위에 얹는다.
 * 문 앞 E는 채용공고 카드만 연다. 면접은 카드의 [면접 보기]로만 시작한다
 */
function TownGame({ profile, companies }: { profile: StoredProfile; companies: Company[] | null }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const from = params.get('from');
  // 개발 모드에서만: /town?debugTiles=1 → 타일 카탈로그
  const debugTiles = import.meta.env.DEV && params.get('debugTiles') === '1';
  // 개발 모드에서만: /town?debugCollision=1 → 충돌 박스 오버레이 (F3로도 켜고 끔)
  const debugCollision = import.meta.env.DEV && params.get('debugCollision') === '1';
  const containerRef = useRef<HTMLDivElement>(null);
  const appearance = profile.appearance;
  const [near, setNear] = useState<NearPayload | null>(null);
  const [district, setDistrict] = useState<{ title: string; seq: number } | null>(null);
  const [position, setPosition] = useState<PositionPayload | null>(null);
  const viewport = useViewportSize();
  const compact = townZoomFor(viewport.width, viewport.height) < 1;
  const companyById = useMemo(() => new Map((companies ?? []).map((c) => [c.id, c])), [companies]);
  const [card, setCard] = useState<Company | null>(null);
  const mySkills = profile.applicant.skills;

  // 카드가 열려 있는 동안 마을을 멈춘다 (이동·E·키 가로채기 끔)
  useEffect(() => {
    EventBus.emit(TOWN_EVENTS.pause, { paused: card !== null });
  }, [card]);

  useEffect(() => {
    reportMismatch(companies);
  }, [companies]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return undefined;
    }
    const game = new Phaser.Game(
      createTownGameConfig(container, { spawnFrom: from, appearance, companies, debugTiles, debugCollision }),
    );
    const byId = new Map((companies ?? []).map((c) => [c.id, c]));
    const onInteract = ({ companyId }: InteractPayload) => {
      const company = byId.get(companyId);
      if (!company) {
        // 카탈로그를 못 받은 건물("준비 중")은 카드가 없다
        devLog(`[TOWN] card skip companyId=${companyId} reason=not-ready`);
        return;
      }
      const skills = matchRequiredSkills(company.requiredSkills, mySkills);
      devLog(`[TOWN] card open companyId=${companyId} match=${skills.filter((x) => x.matched).length}/${skills.length}`);
      setCard(company);
    };
    const onNear = (payload: NearPayload) => setNear(payload);
    const onFar = () => setNear(null);
    const onDistrict = ({ title }: DistrictPayload) => setDistrict((prev) => ({ title, seq: (prev?.seq ?? 0) + 1 }));
    const onPosition = (payload: PositionPayload) => setPosition(payload);
    EventBus.on(TOWN_EVENTS.interact, onInteract);
    EventBus.on(TOWN_EVENTS.near, onNear);
    EventBus.on(TOWN_EVENTS.far, onFar);
    EventBus.on(TOWN_EVENTS.district, onDistrict);
    EventBus.on(TOWN_EVENTS.position, onPosition);
    return () => {
      // 리스너를 먼저 떼고 게임을 정리 (재방문 시 입력·캔버스 중복 방지)
      EventBus.off(TOWN_EVENTS.interact, onInteract);
      EventBus.off(TOWN_EVENTS.near, onNear);
      EventBus.off(TOWN_EVENTS.far, onFar);
      EventBus.off(TOWN_EVENTS.district, onDistrict);
      EventBus.off(TOWN_EVENTS.position, onPosition);
      game.destroy(true);
    };
  }, [from, appearance, companies, mySkills, debugTiles, debugCollision]);

  const startInterview = (company: Company) => {
    navigate(`/room/new?tier=${encodeURIComponent(company.tier)}&company=${encodeURIComponent(company.id)}`);
  };

  return (
    <main className={styles.page} data-testid="town-page">
      <h1 className="visually-hidden">마을</h1>
      <div ref={containerRef} className={styles.game} data-testid="town-game" />
      <HudLayer compact={compact}>
        <PlayerPanel name={appearance.name} skills={profile.applicant.skills} district={district?.title ?? null} />
        <DistrictBanner title={district?.title ?? null} seq={district?.seq ?? 0} />
        <Minimap position={position} nearId={near?.companyId ?? null} companies={companyById} />
        {near && !card && (
          <DoorHint
            company={companyById.get(near.companyId) ?? null}
            mySkills={mySkills}
            screenX={near.screenX}
            screenY={near.screenY}
          />
        )}
      </HudLayer>
      {card && (
        <PostingCard company={card} mySkills={mySkills} onStart={() => startInterview(card)} onClose={() => setCard(null)} />
      )}
    </main>
  );
}
