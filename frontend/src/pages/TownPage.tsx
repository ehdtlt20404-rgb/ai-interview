import * as Phaser from 'phaser';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router';

import type { Company, Region } from '../api/types';
import { PostingCard } from '../components/PostingCard';
import { BusHint, DistrictBanner, DoorHint, HudLayer, Minimap, PlayerPanel } from '../components/town/TownHud';
import {
  EventBus,
  TOWN_EVENTS,
  type BusNearPayload,
  type DistrictPayload,
  type InteractPayload,
  type NearPayload,
  type PositionPayload,
} from '../game/EventBus';
import { createTownGameConfig } from '../game/config/gameConfig';
import { townZoomFor } from '../game/logic/viewport';
import { buildRegionLayout } from '../game/maps/regionLayout';
import type { TownLayout } from '../game/maps/townLayout';
import { toProceduralLook } from '../game/character/limezu/proceduralLook';
import { loadProfile, saveLastRegion, type StoredProfile } from '../game/profile/profileStorage';
import { devLog } from '../lib/devLog';
import { loadGameFont } from '../lib/gameFont';
import { matchRequiredSkills } from '../lib/skillMatch';
import { useRegionTown } from '../hooks/useRegions';
import { useViewportSize } from '../hooks/useViewportSize';
import styles from './TownPage.module.css';

/** /town (예전 주소): 마지막 지역 마을로, 고른 지역이 없으면 지역 선택. ?from= 복귀는 그대로 넘긴다 */
export function LegacyTownRedirect() {
  const [params] = useSearchParams();
  const [profile] = useState(loadProfile);
  if (!profile.exists) {
    return <Navigate to="/character" replace />;
  }
  const last = profile.profile.lastRegionId;
  const search = params.toString();
  if (!last) {
    return <Navigate to="/world" replace />;
  }
  return <Navigate to={`/town/${encodeURIComponent(last)}${search ? `?${search}` : ''}`} replace />;
}

/** 지역 마을 /town/:regionId. 내 캐릭터가 없으면 먼저 만들게 한다 */
export default function TownPage() {
  const { regionId = '' } = useParams();
  const [profile] = useState(loadProfile);
  if (!profile.exists) {
    return <Navigate to="/character" replace />;
  }
  // 지역이 바뀌면(버스 정류장 → 다른 지역) 게임을 새로 만든다
  return <TownLoader key={regionId} regionId={regionId} profile={profile.profile} />;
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

/** 지역 정보·회사(+ 간판 폰트)를 받은 뒤 그 지역 레이아웃으로 마을을 연다 */
function TownLoader({ regionId, profile }: { regionId: string; profile: StoredProfile }) {
  const town = useRegionTown(regionId);
  const fontReady = useGameFontReady();
  const layout = useMemo<TownLayout | null>(
    () => (town.status === 'ready' ? buildRegionLayout(town.region, town.companies, town.region.mapSeed) : null),
    [town],
  );
  useEffect(() => {
    if (town.status === 'ready') saveLastRegion(regionId);
  }, [town.status, regionId]);

  if (town.status === 'missing') {
    devLog(`[TOWN] unknown region=${regionId} → /world`);
    return <Navigate to="/world" replace />;
  }
  if (town.status === 'error') {
    return (
      <main className={styles.page}>
        <div className={styles.notice} role="alert">
          <p>마을 정보를 불러오지 못했어요. 백엔드가 켜져 있는지 확인하세요.</p>
          <button type="button" className={styles.retry} onClick={town.retry}>
            다시 시도
          </button>{' '}
          <Link to="/world">지역 선택으로</Link>
        </div>
      </main>
    );
  }
  if (town.status === 'loading' || !fontReady || !layout) {
    return (
      <main className={styles.page}>
        <p className={styles.notice}>마을 지도를 불러오는 중…</p>
      </main>
    );
  }
  return <TownGame profile={profile} region={town.region} companies={town.companies} layout={layout} />;
}

interface TownGameProps {
  profile: StoredProfile;
  region: Region;
  companies: Company[];
  layout: TownLayout;
}

/**
 * 마을: 네비 아래 전체를 캔버스로 채우고, HUD(패널·미니맵·배너·문 앞 말풍선)는 React로 위에 얹는다.
 * 문 앞 E는 채용공고 카드만 연다. 면접은 카드의 [면접 보기]로만 시작한다. 버스 정류장 E → 지역 선택
 */
function TownGame({ profile, region, companies, layout }: TownGameProps) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const from = params.get('from');
  // 개발 모드에서만: ?debugTiles=1 → 타일 카탈로그
  const debugTiles = import.meta.env.DEV && params.get('debugTiles') === '1';
  // 개발 모드에서만: ?debugCollision=1 → 충돌 박스 오버레이 (F3로도 켜고 끔)
  const debugCollision = import.meta.env.DEV && params.get('debugCollision') === '1';
  const containerRef = useRef<HTMLDivElement>(null);
  const appearance = profile.appearance;
  const [near, setNear] = useState<NearPayload | null>(null);
  const [bus, setBus] = useState<BusNearPayload | null>(null);
  const [district, setDistrict] = useState<{ title: string; seq: number } | null>(null);
  const [position, setPosition] = useState<PositionPayload | null>(null);
  const viewport = useViewportSize();
  const compact = townZoomFor(viewport.width, viewport.height) < 1;
  const companyById = useMemo(() => new Map(companies.map((c) => [c.id, c])), [companies]);
  const [card, setCard] = useState<Company | null>(null);
  const mySkills = profile.applicant.skills;

  // 카드가 열려 있는 동안 마을을 멈춘다 (이동·E·키 가로채기 끔)
  useEffect(() => {
    EventBus.emit(TOWN_EVENTS.pause, { paused: card !== null });
  }, [card]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return undefined;
    }
    const game = new Phaser.Game(
      // 6-B(4) 임시: 마을은 아직 코드 생성 캐릭터 (5에서 LimeZu로)
      createTownGameConfig(container, { spawnFrom: from, appearance: toProceduralLook(appearance), companies, layout, debugTiles, debugCollision }),
    );
    const byId = new Map(companies.map((c) => [c.id, c]));
    const onInteract = ({ companyId }: InteractPayload) => {
      const company = byId.get(companyId);
      if (!company) {
        devLog(`[TOWN] card skip companyId=${companyId} reason=not-ready`);
        return;
      }
      const skills = matchRequiredSkills(company.requiredSkills, mySkills);
      devLog(`[TOWN] card open companyId=${companyId} match=${skills.filter((x) => x.matched).length}/${skills.length}`);
      setCard(company);
    };
    const onNear = (payload: NearPayload) => setNear(payload);
    const onFar = () => setNear(null);
    const onBusNear = (payload: BusNearPayload) => setBus(payload);
    const onBusFar = () => setBus(null);
    const onBus = () => navigate(`/world?from=${encodeURIComponent(region.id)}`);
    const onDistrict = ({ title }: DistrictPayload) => setDistrict((prev) => ({ title, seq: (prev?.seq ?? 0) + 1 }));
    const onPosition = (payload: PositionPayload) => setPosition(payload);
    EventBus.on(TOWN_EVENTS.interact, onInteract);
    EventBus.on(TOWN_EVENTS.near, onNear);
    EventBus.on(TOWN_EVENTS.far, onFar);
    EventBus.on(TOWN_EVENTS.busNear, onBusNear);
    EventBus.on(TOWN_EVENTS.busFar, onBusFar);
    EventBus.on(TOWN_EVENTS.bus, onBus);
    EventBus.on(TOWN_EVENTS.district, onDistrict);
    EventBus.on(TOWN_EVENTS.position, onPosition);
    return () => {
      // 리스너를 먼저 떼고 게임을 정리 (재방문 시 입력·캔버스 중복 방지)
      EventBus.off(TOWN_EVENTS.interact, onInteract);
      EventBus.off(TOWN_EVENTS.near, onNear);
      EventBus.off(TOWN_EVENTS.far, onFar);
      EventBus.off(TOWN_EVENTS.busNear, onBusNear);
      EventBus.off(TOWN_EVENTS.busFar, onBusFar);
      EventBus.off(TOWN_EVENTS.bus, onBus);
      EventBus.off(TOWN_EVENTS.district, onDistrict);
      EventBus.off(TOWN_EVENTS.position, onPosition);
      game.destroy(true);
    };
  }, [from, appearance, companies, layout, mySkills, debugTiles, debugCollision, navigate, region.id]);

  const startInterview = (company: Company) => {
    navigate(`/room/new?tier=${encodeURIComponent(company.tier)}&company=${encodeURIComponent(company.id)}`);
  };

  return (
    <main className={styles.page} data-testid="town-page" data-region={region.id}>
      <h1 className="visually-hidden">{region.name} 마을</h1>
      <div ref={containerRef} className={styles.game} data-testid="town-game" />
      <HudLayer compact={compact}>
        <PlayerPanel
          name={appearance.name}
          skills={profile.applicant.skills}
          district={district?.title ?? null}
          region={region.name}
          regionId={region.id}
        />
        <DistrictBanner title={district?.title ?? null} seq={district?.seq ?? 0} />
        <Minimap layout={layout} position={position} nearId={near?.companyId ?? null} companies={companyById} />
        {near && !card && (
          <DoorHint
            company={companyById.get(near.companyId) ?? null}
            mySkills={mySkills}
            screenX={near.screenX}
            screenY={near.screenY}
          />
        )}
        {bus && !near && !card && <BusHint screenX={bus.screenX} screenY={bus.screenY} />}
      </HudLayer>
      {card && (
        <PostingCard company={card} mySkills={mySkills} onStart={() => startInterview(card)} onClose={() => setCard(null)} />
      )}
    </main>
  );
}
