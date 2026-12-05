import * as Phaser from 'phaser';

import type { Company } from '../../api/types';
import { cssVar, hexColor } from '../../lib/cssVar';
import { devLog } from '../../lib/devLog';
import { GAME_FONT_STACK } from '../../lib/gameFont';
import {
  EventBus,
  TOWN_EVENTS,
  type DistrictPayload,
  type InteractPayload,
  type BusNearPayload,
  type NearPayload,
  type PausePayload,
  type PositionPayload,
} from '../EventBus';
import { DEFAULT_APPEARANCE, isValidAppearance } from '../character/CharacterAppearance';
import {
  LABEL_OFFSET_Y,
  applyCharacterAnimations,
  buildCharacterTextures,
  createNameLabel,
} from '../character/buildCharacterTextures';
import { ensureCharacterTexture } from '../character/ensureCharacterTexture';
import { ANIM, FRAME } from '../character/frames';
import { TIER_INFO, TIER_SHORT, TIER_TOKEN } from '../config/buildings';
import { DEPTH, characterDepth } from '../config/depth';
import {
  REGISTRY_APPEARANCE,
  REGISTRY_COMPANIES,
  REGISTRY_DEBUG_COLLISION,
  REGISTRY_LAYOUT,
  REGISTRY_SPAWN_FROM,
} from '../config/keys';
import { DOOR_RADIUS, MAP_HEIGHT, MAP_TILES_H, MAP_TILES_W, MAP_WIDTH, PLAYER_SPEED, TILE, TILE_SCALE } from '../config/world';
import { findNearbyDoor } from '../logic/doors';
import { distance, doorOf, doorRect, type Door } from '../logic/geometry';
import { isNearView } from '../logic/npcCulling';
import { facingFrom, normalizeVelocity, resolveBlockedAxes, type Facing } from '../logic/movement';
import { getSpawnPoint } from '../logic/spawn';
import {
  BLOCK_HOLD_MS,
  blockingKind,
  initialBlockState,
  pressedDirs,
  stepBlocked,
  type BlockState,
} from '../logic/blockedFeedback';
import { CameraFollow, minimapIgnoreList } from '../logic/townCamera';
import { townZoomFor, worldToScreen } from '../logic/viewport';
import { buildTownTilemap } from '../maps/buildTownTilemap';
import { FOOT, FOOT_OFFSET, boxToPixels, buildCollision, footRectAt, type TownCollision } from '../maps/collision';
import { findNeighborhoodAt, hitKey, hitLabel } from '../maps/city/neighborhoods';
import { layoutStats } from '../maps/regionLayout';
import { validateLayout, type MapLabel, type PlacedBuilding, type TownLayout } from '../maps/townLayout';
import { PEOPLE } from '../maps/urbanTiles';
import { Npc } from '../town/Npc';
import { NOT_READY_LABEL, matchBuildingsToCompanies } from '../town/companyMap';

type Keys = Record<'up' | 'down' | 'left' | 'right' | 'w' | 'a' | 's' | 'd' | 'space' | 'e', Phaser.Input.Keyboard.Key>;

/** 문 글로우 펄스 한 번(밝음 → 흐림 → 밝음) 길이(ms) */
const GLOW_PULSE_MS = 1000;
/** 버스 정류장 표지판 앞 이 반경(px) 안이면 E로 지역 선택 */
const BUS_RADIUS = 48;
/** 미니맵 위치 이벤트 간격(ms) */
const POSITION_INTERVAL = 100;

const FONT = GAME_FONT_STACK;

const LABEL_STYLE: Record<MapLabel['kind'], Phaser.Types.GameObjects.Text.TextStyle> = {
  district: { fontSize: '18px', fontStyle: 'bold', color: '#ffffff', backgroundColor: '#1e293bdd', padding: { x: 10, y: 4 } },
  town: { fontSize: '14px', fontStyle: 'bold', color: '#ffffff', backgroundColor: '#14532dcc', padding: { x: 6, y: 3 } },
  direction: { fontSize: '12px', fontStyle: 'bold', color: '#fef3c7', backgroundColor: '#78350fcc', padding: { x: 6, y: 3 } },
  bus: { fontSize: '13px', fontStyle: 'bold', color: '#ffffff', backgroundColor: '#1d4ed8dd', padding: { x: 6, y: 3 } },
};

export class TownScene extends Phaser.Scene {
  private player!: Phaser.Physics.Arcade.Sprite;
  private cameraFollow!: CameraFollow;
  private nameLabel!: Phaser.GameObjects.Text;
  private keys!: Keys;
  private doors: Door[] = [];
  private companies = new Map<string, Company>();
  /** 문 칸 위쪽 가운데 (말풍선 기준점, 월드 px) */
  private doorTops = new Map<string, { x: number; y: number }>();
  private lastHint: NearPayload | null = null;
  private positionElapsed = 0;
  private npcs: Npc[] = [];
  private facing: Facing = 'up';
  private nearId: string | null = null;
  private district: string | null = null;
  /** 충돌 디버그 오버레이 (개발 모드: F3 또는 ?debugCollision=1) */
  private debugGraphics: Phaser.GameObjects.Graphics | null = null;
  /** 진입 반경 안 문의 노란 외곽 글로우 (town:near에 연동) */
  private doorGlow!: Phaser.GameObjects.Graphics;
  private glowTween: Phaser.Tweens.Tween | null = null;
  private blockState: BlockState = initialBlockState();
  private layout!: TownLayout;
  private buildings: readonly PlacedBuilding[] = [];
  private collision!: TownCollision;
  /** 충돌 박스(px) — 막힘 피드백에서 무엇에 막혔는지 찾는다 */
  private pixelBoxes: Array<{ x: number; y: number; w: number; h: number; kind: TownCollision['boxes'][number]['kind'] }> = [];
  private busNear = false;
  private lastBusHint: BusNearPayload | null = null;

  constructor() {
    super('TownScene');
  }

  create(): void {
    this.nearId = null;
    this.district = null;
    this.npcs = [];
    this.doorTops.clear();
    this.lastHint = null;
    this.positionElapsed = POSITION_INTERVAL;
    this.busNear = false;
    this.lastBusHint = null;
    this.physics.world.setBounds(0, 0, MAP_WIDTH, MAP_HEIGHT);

    this.layout = this.registry.get(REGISTRY_LAYOUT) as TownLayout;
    this.buildings = this.layout.buildings;
    this.collision = buildCollision(this.layout);
    this.pixelBoxes = this.collision.boxes.map((b) => ({ ...boxToPixels(b), kind: b.kind }));
    const { map } = buildTownTilemap(this, this.layout);
    // 차는 주차 칸에만 (차로 가운데·횡단보도·인도와 겹치면 validateLayout이 예외)
    const report = validateLayout(this.layout, map);
    devLog(`[TOWN] cars=${report.cars} slots=${report.slots} invalid=${report.invalid}`);
    const obstacles = this.createObstacles();
    this.blockState = initialBlockState();
    const catalog = (this.registry.get(REGISTRY_COMPANIES) as Company[] | null | undefined) ?? null;
    this.companies = matchBuildingsToCompanies(this.buildings, catalog).byId;

    // 건물: 입구 위 간판(회사명 + 아래 작은 규모 배지). 충돌은 건물 외곽 전체(문도 막힘, 문 앞에서 E)
    this.doors = this.buildings.map(doorOf);
    const signBg = cssVar('--c-panel', '#141b2e');
    const signText = cssVar('--c-text', '#e5e7eb');
    const tierText = cssVar('--tier-text', '#0b1020');
    for (const b of this.buildings) {
      const door = doorRect(b);
      const name = this.companies.get(b.companyId)?.name ?? NOT_READY_LABEL;
      const cx = door.x + door.width / 2;
      // 배지(아래) → 이름(그 위) 순서로 쌓는다
      const badge = this.add
        .text(cx, door.y - 2, TIER_SHORT[b.tier], {
          fontFamily: FONT,
          fontSize: '11px',
          fontStyle: 'bold',
          color: tierText,
          backgroundColor: cssVar(TIER_TOKEN[b.tier], hexColor(TIER_INFO[b.tier].color)),
          padding: { x: 4, y: 1 },
          resolution: 2,
        })
        .setOrigin(0.5, 1)
        .setDepth(DEPTH.sign);
      this.add
        .text(cx, badge.y - badge.height, name, {
          fontFamily: FONT,
          fontSize: '12px',
          fontStyle: 'bold',
          color: signText,
          backgroundColor: `${signBg}e6`,
          padding: { x: 5, y: 2 },
          resolution: 2,
        })
        .setOrigin(0.5, 1)
        .setDepth(DEPTH.sign);
      // 말풍선은 간판 위에 뜬다
      this.doorTops.set(b.companyId, { x: cx, y: badge.y - badge.height - 22 });
    }

    // 지구 입구 간판, 광장 표지판·이정표
    for (const label of this.layout.labels) {
      this.add
        .text(label.x * TILE, label.y * TILE, label.text, { fontFamily: FONT, ...LABEL_STYLE[label.kind] })
        .setOrigin(0.5, 1)
        .setDepth(DEPTH.sign);
    }

    // 플레이어 (16×20 도트 × 3)
    const spawn = getSpawnPoint(this.registry.get(REGISTRY_SPAWN_FROM) as string | null, this.layout);
    const stored: unknown = this.registry.get(REGISTRY_APPEARANCE);
    const appearance = isValidAppearance(stored) ? stored : DEFAULT_APPEARANCE;
    const textureKey = ensureCharacterTexture(this, appearance, buildCharacterTextures);
    this.player = this.physics.add.sprite(spawn.x, spawn.y, textureKey, FRAME.idle(this.facing)).setScale(TILE_SCALE);
    applyCharacterAnimations(this.player, textureKey);
    this.player.anims.play(ANIM.idle(this.facing));
    // 충돌은 발 영역만 (프레임 기준 10×6, 몸 하단 정렬 → 화면 30×18)
    this.player.body!.setSize(FOOT.w, FOOT.h).setOffset(FOOT_OFFSET.x, FOOT_OFFSET.y);
    this.player.setCollideWorldBounds(true);
    this.physics.add.collider(this.player, obstacles);
    this.player.setDepth(characterDepth(this.player.body!.bottom));
    this.nameLabel = createNameLabel(this, appearance.name).setDepth(DEPTH.label);
    this.events.on(Phaser.Scenes.Events.POST_UPDATE, this.afterPhysics, this);
    devLog(`[TOWN] spawn from=${spawn.from ?? 'default'} x=${spawn.x} y=${spawn.y}`);

    // 지구 둘레 인도를 걷는 사람들 (길마다 walkers명, 시작 모퉁이를 나눈다)
    let p = 0;
    for (const route of this.layout.npcRoutes) {
      for (let w = 0; w < route.walkers; w++) {
        const start = Math.floor((w * route.points.length) / route.walkers);
        this.npcs.push(new Npc(this, PEOPLE[p % PEOPLE.length]!, route, start));
        p++;
      }
    }
    devLog(`[TOWN] npc spawned=${this.npcs.length} count=${this.npcs.length}`);
    const stats = layoutStats(this.layout);
    devLog(
      `[TOWN] region=${this.layout.regionId} roads=${stats.roads} blocks=${stats.blocks} lots=${stats.lots} companies=${stats.companies} fillers=${stats.fillers} density=${stats.density.toFixed(2)}`,
    );
    devLog(`[TOWN] size=${MAP_TILES_W}x${MAP_TILES_H} npcs=${this.npcs.length} neighborhoods=${this.layout.neighborhoods.length}`);

    // 카메라: 플레이어 추적(lerp 0.1), 맵 경계에서 멈춤. 캔버스는 창 크기를 따른다 (Scale.RESIZE)
    // 미니맵은 React SVG라 미니맵 카메라가 없고, main 카메라에는 ignore를 걸지 않는다
    this.cameraFollow = new CameraFollow(this.cameras.main, this.player);
    this.cameraFollow.follow();
    minimapIgnoreList<Phaser.GameObjects.GameObject>([], this.player);
    this.applyViewport(this.scale.gameSize.width, this.scale.gameSize.height);
    this.scale.on(Phaser.Scale.Events.RESIZE, this.onResize, this);

    // React(채용공고 카드)가 멈춤을 보낸다. 씬이 끝나면 꼭 떼기 (파괴된 씬이 이벤트를 받지 않게)
    EventBus.on(TOWN_EVENTS.pause, this.onPause, this);
    // 문 글로우: 문 앞 말풍선과 같은 near/far 이벤트를 듣는다
    // above(지붕) 위·간판 아래: 문 앞에 선 플레이어에 가려지지 않게 외곽선은 캐릭터보다 위에 그린다
    this.doorGlow = this.add.graphics().setDepth(DEPTH.above + 1).setVisible(false);
    this.glowTween = null;
    EventBus.on(TOWN_EVENTS.near, this.onNearGlow, this);
    EventBus.on(TOWN_EVENTS.far, this.onFarGlow, this);
    const cleanup = () => {
      EventBus.off(TOWN_EVENTS.pause, this.onPause, this);
      EventBus.off(TOWN_EVENTS.near, this.onNearGlow, this);
      EventBus.off(TOWN_EVENTS.far, this.onFarGlow, this);
      this.scale.off(Phaser.Scale.Events.RESIZE, this.onResize, this);
    };
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, cleanup);
    this.events.once(Phaser.Scenes.Events.DESTROY, cleanup);

    // 입력: 방향키 + WASD, 상호작용은 Space / E
    const K = Phaser.Input.Keyboard.KeyCodes;
    this.keys = this.input.keyboard!.addKeys({
      up: K.UP,
      down: K.DOWN,
      left: K.LEFT,
      right: K.RIGHT,
      w: K.W,
      a: K.A,
      s: K.S,
      d: K.D,
      space: K.SPACE,
      e: K.E,
    }) as Keys;

    // 충돌 디버그 (개발 모드에서만)
    this.debugGraphics = null;
    if (import.meta.env.DEV) {
      this.input.keyboard!.addCapture(K.F3);
      this.input.keyboard!.on('keydown-F3', () => this.toggleCollisionDebug());
      if (this.registry.get(REGISTRY_DEBUG_COLLISION) === true) {
        this.toggleCollisionDebug();
      }
    }
  }

  private onResize(gameSize: Phaser.Structs.Size): void {
    this.applyViewport(gameSize.width, gameSize.height);
  }

  /**
   * 화면 크기 → 카메라 크기·줌·경계만 다시 계산하고 추적을 재확인 (작은 화면은 0.75배로 더 넓게).
   * centerOn·setScroll은 쓰지 않는다 — 위치는 추적(lerp 0.1)이 맞춘다.
   */
  private applyViewport(width: number, height: number): void {
    const zoom = townZoomFor(width, height);
    this.cameraFollow.resize(width, height, zoom, { width: MAP_WIDTH, height: MAP_HEIGHT });
    // 말풍선 위치도 다음 프레임에 다시 보낸다
    this.lastHint = null;
    devLog(`[TOWN] resize w=${Math.round(width)} h=${Math.round(height)} zoom=${zoom}`);
    // 캔버스가 창보다 크면 부모 높이가 풀린 것 (플레이어가 화면 밖 캔버스 가운데에 그려진다)
    if (height > window.innerHeight || width > window.innerWidth) {
      devLog(`[CAM] canvas larger than window canvas=${Math.round(width)}x${Math.round(height)} window=${window.innerWidth}x${window.innerHeight}`);
    }
    this.logPlayer();
  }

  /** 플레이어 상태 (생성 시·리사이즈 시 1회) */
  private logPlayer(): void {
    const p = this.player;
    devLog(
      `[TOWN] player x=${Math.round(p.x)} y=${Math.round(p.y)} depth=${Math.round(p.depth)} visible=${p.visible} alpha=${p.alpha} texture=${p.texture.key}`,
    );
  }

  private onPause({ paused }: PausePayload): void {
    const keyboard = this.input.keyboard;
    if (!keyboard) return;
    keyboard.enabled = !paused;
    // 눌린 채로 남은 키를 풀고, 카드가 열린 동안은 Space·방향키를 가로채지 않는다 (버튼·스크롤이 동작하게)
    keyboard.resetKeys();
    if (paused) {
      keyboard.disableGlobalCapture();
    } else {
      keyboard.enableGlobalCapture();
    }
  }

  /** 진입 반경에 들어온 문: 노란 외곽선 + 바깥 번짐, 1초 주기로 밝아졌다 흐려진다 */
  private onNearGlow({ companyId }: NearPayload): void {
    const door = this.doors.find((d) => d.companyId === companyId);
    if (!door || this.doorGlow.getData('companyId') === companyId) return;
    const yellow = Phaser.Display.Color.HexStringToColor(cssVar('--c-warning', '#fbbf24')).color;
    const x = door.x - TILE / 2;
    const y = door.y - TILE / 2;
    this.doorGlow
      .clear()
      .lineStyle(10, yellow, 0.4)
      .strokeRect(x - 5, y - 5, TILE + 10, TILE + 10)
      .lineStyle(4, yellow, 1)
      .strokeRect(x - 1, y - 1, TILE + 2, TILE + 2)
      .setData('companyId', companyId)
      .setAlpha(1)
      .setVisible(true);
    this.glowTween?.stop();
    this.glowTween = this.tweens.add({
      targets: this.doorGlow,
      alpha: 0.5,
      duration: GLOW_PULSE_MS / 2,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
  }

  private onFarGlow(): void {
    this.glowTween?.stop();
    this.glowTween = null;
    this.doorGlow.setVisible(false).setData('companyId', null);
  }

  /** 막힌 방향으로 계속 밀면: 발밑 먼지 2개 + 0.1초 흔들림 */
  private updateBlockedFeedback(dx: number, dy: number, delta: number): void {
    const body = this.player.body as Phaser.Physics.Arcade.Body;
    const blocked = { up: body.blocked.up, down: body.blocked.down, left: body.blocked.left, right: body.blocked.right };
    const { state, fire } = stepBlocked(this.blockState, pressedDirs(dx, dy), blocked, delta);
    this.blockState = state;
    if (!fire || !state.dir) return;
    const foot = footRectAt(this.player.x, this.player.y, TILE_SCALE);
    const kind = blockingKind(foot, state.dir, this.pixelBoxes);
    devLog(`[TOWN] blocked dir=${state.dir} x=${Math.round(this.player.x)} y=${Math.round(this.player.y)} kind=${kind} heldMs>=${BLOCK_HOLD_MS}`);
    const dust = Phaser.Display.Color.HexStringToColor(cssVar('--c-text-muted', '#9aa3b8')).color;
    const footY = foot.y + foot.h;
    for (const sx of [-1, 1]) {
      const puff = this.add
        .rectangle(this.player.x + sx * (foot.w / 2 - 3), footY - 3, 6, 6, dust, 0.9)
        .setDepth(characterDepth(footY) + 1);
      this.tweens.add({
        targets: puff,
        x: puff.x + sx * 8,
        y: puff.y - 8,
        alpha: 0,
        duration: 300,
        onComplete: () => puff.destroy(),
      });
    }
    this.cameras.main.shake(100, 0.002);
  }

  /** 보이지 않는 zone 바디 (Arcade static). 박스는 종류별 규칙으로 계산돼 있다 */
  private createObstacles(): Phaser.Physics.Arcade.StaticGroup {
    const group = this.physics.add.staticGroup();
    const collision = this.collision;
    for (const box of collision.boxes) {
      const r = boxToPixels(box);
      const zone = this.add.zone(r.x + r.w / 2, r.y + r.h / 2, r.w, r.h);
      group.add(zone);
    }
    group.refresh();
    const kinds = Object.entries(collision.kinds)
      .map(([k, n]) => `${k}:${n}`)
      .join(',');
    devLog(`[TOWN] collision boxes=${collision.boxes.length} merged=${collision.raw - collision.boxes.length} kinds={${kinds}}`);
    return group;
  }

  /** 충돌 박스(빨강)·문 진입 반경(노랑)은 한 번 그리고, 발 박스(초록)는 매 프레임 */
  private toggleCollisionDebug(): void {
    if (this.debugGraphics) {
      this.debugGraphics.destroy();
      this.debugGraphics = null;
      return;
    }
    const g = this.add.graphics().setDepth(DEPTH.debug);
    g.lineStyle(2, 0xff0000, 0.9);
    for (const box of this.collision.boxes) {
      const r = boxToPixels(box);
      g.strokeRect(r.x, r.y, r.w, r.h);
    }
    g.lineStyle(2, 0xffff00, 0.9);
    for (const door of this.doors) {
      g.strokeCircle(door.x, door.y, DOOR_RADIUS);
    }
    const foot = this.add.graphics().setDepth(DEPTH.debug + 1);
    g.once(Phaser.GameObjects.Events.DESTROY, () => foot.destroy());
    g.setData('foot', foot);
    this.debugGraphics = g;
  }

  private drawFootDebug(): void {
    const foot = this.debugGraphics?.getData('foot') as Phaser.GameObjects.Graphics | undefined;
    const body = this.player.body as Phaser.Physics.Arcade.Body;
    if (!foot) return;
    foot.clear().lineStyle(2, 0x00ff00, 1).strokeRect(body.x, body.y, body.width, body.height);
  }

  /** 물리 이동이 끝난 뒤: 깊이 = 100 + 발 y, 이름표를 머리 위로 */
  private afterPhysics(): void {
    const body = this.player.body as Phaser.Physics.Arcade.Body;
    this.player.setDepth(characterDepth(body.bottom));
    this.drawFootDebug();
    this.nameLabel.setPosition(Math.round(this.player.x), Math.round(this.player.y - LABEL_OFFSET_Y * TILE_SCALE));
  }

  update(_time: number, delta: number): void {
    // 화면 근처(카메라 ±1화면) NPC만 움직인다
    const view = this.cameras.main.worldView;
    for (const npc of this.npcs) {
      if (isNearView(npc.sprite.x, npc.sprite.y, view)) npc.update(delta);
    }
    this.updateDistrict();
    this.positionElapsed += delta;
    if (this.positionElapsed >= POSITION_INTERVAL) {
      this.positionElapsed = 0;
      const payload: PositionPayload = { x: Math.round(this.player.x), y: Math.round(this.player.y) };
      EventBus.emit(TOWN_EVENTS.position, payload);
    }

    // 채용공고 카드가 열려 있으면 React가 키 입력을 꺼 둔다 → 멈춰 서 있기
    if (!this.input.keyboard?.enabled) {
      this.player.setVelocity(0, 0);
      this.player.anims.play(ANIM.idle(this.facing), true);
      return;
    }
    const k = this.keys;
    const dx = (k.right.isDown || k.d.isDown ? 1 : 0) - (k.left.isDown || k.a.isDown ? 1 : 0);
    const dy = (k.down.isDown || k.s.isDown ? 1 : 0) - (k.up.isDown || k.w.isDown ? 1 : 0);
    // 막힌 축은 0, 남은 축은 그대로 → 벽·모서리를 따라 미끄러진다
    const body = this.player.body as Phaser.Physics.Arcade.Body;
    const { vx, vy } = resolveBlockedAxes(normalizeVelocity(dx, dy, PLAYER_SPEED), body.blocked);
    this.player.setVelocity(vx, vy);

    this.facing = facingFrom(dx, dy, this.facing);
    // 막혀서 속도가 0인 프레임에도 걷는 모습 유지 (입력 기준)
    const moving = dx !== 0 || dy !== 0;
    this.player.anims.play(moving ? ANIM.walk(this.facing) : ANIM.idle(this.facing), true);
    this.updateBlockedFeedback(dx, dy, delta);

    const near = findNearbyDoor({ x: this.player.x, y: this.player.y }, this.doors, DOOR_RADIUS);
    this.updateDoorHint(near?.companyId ?? null);
    const atBus = !near && distance({ x: this.player.x, y: this.player.y }, this.layout.busStop.stand) <= BUS_RADIUS;
    this.updateBusHint(atBus);

    // JustDown: 누르고 있어도 한 번만
    const pressed = Phaser.Input.Keyboard.JustDown(k.space) || Phaser.Input.Keyboard.JustDown(k.e);
    if (atBus && pressed) {
      this.player.setVelocity(0, 0);
      this.player.anims.play(ANIM.idle(this.facing), true);
      devLog(`[TOWN] bus stop region=${this.layout.regionId}`);
      EventBus.emit(TOWN_EVENTS.bus);
      return;
    }
    if (near && pressed) {
      this.player.setVelocity(0, 0);
      this.player.anims.play(ANIM.idle(this.facing), true);
      devLog(`[TOWN] interact companyId=${near.companyId}`);
      const payload: InteractPayload = { companyId: near.companyId, tier: near.tier };
      EventBus.emit(TOWN_EVENTS.interact, payload);
    }
  }

  /**
   * 문 앞 말풍선(React)용: 반경 안이면 문 위 화면 좌표를 보낸다 (카메라가 움직여 1px 이상 바뀔 때마다).
   * 반경을 벗어나면 far 한 번
   */
  private updateDoorHint(nearId: string | null): void {
    if (nearId === null) {
      if (this.nearId !== null) {
        this.nearId = null;
        this.lastHint = null;
        EventBus.emit(TOWN_EVENTS.far);
      }
      return;
    }
    const top = this.doorTops.get(nearId);
    if (!top) return;
    const cam = this.cameras.main;
    const screen = worldToScreen(top.x, top.y, { x: cam.worldView.x, y: cam.worldView.y, zoom: cam.zoom });
    const payload: NearPayload = { companyId: nearId, screenX: Math.round(screen.x), screenY: Math.round(screen.y) };
    const last = this.lastHint;
    if (last && last.companyId === nearId && last.screenX === payload.screenX && last.screenY === payload.screenY) {
      return;
    }
    if (this.nearId !== nearId) {
      const company = this.companies.get(nearId);
      devLog(`[TOWN] near companyId=${nearId} tier=${company?.tier ?? '-'} skills=${company?.requiredSkills.join('|') ?? '-'}`);
    }
    this.nearId = nearId;
    this.lastHint = payload;
    EventBus.emit(TOWN_EVENTS.near, payload);
  }

  /** 버스 정류장 말풍선(React)용: 앞에 서 있으면 표지판 위 화면 좌표, 벗어나면 busFar 한 번 */
  private updateBusHint(atBus: boolean): void {
    if (!atBus) {
      if (this.busNear) {
        this.busNear = false;
        this.lastBusHint = null;
        EventBus.emit(TOWN_EVENTS.busFar);
      }
      return;
    }
    const [tx, ty] = this.layout.busStop.tile;
    const cam = this.cameras.main;
    const screen = worldToScreen((tx + 0.5) * TILE, (ty - 1.6) * TILE, { x: cam.worldView.x, y: cam.worldView.y, zoom: cam.zoom });
    const payload: BusNearPayload = { screenX: Math.round(screen.x), screenY: Math.round(screen.y) };
    const last = this.lastBusHint;
    if (last && last.screenX === payload.screenX && last.screenY === payload.screenY) return;
    if (!this.busNear) devLog(`[TOWN] bus near region=${this.layout.regionId}`);
    this.busNear = true;
    this.lastBusHint = payload;
    EventBus.emit(TOWN_EVENTS.busNear, payload);
  }

  /** 동네(같은 분야 회사 무리)·광장에 들어서면 배너용 이벤트 (어디에도 안 속한 길 위에서는 직전 동네 유지) */
  private updateDistrict(): void {
    const hit = findNeighborhoodAt(this.layout, this.player.x, this.player.y);
    if (!hit || hitKey(hit) === this.district) {
      return;
    }
    this.district = hitKey(hit);
    const title = hitLabel(hit);
    devLog(`[TOWN] district enter name=${title}`);
    const payload: DistrictPayload = { key: this.district, title };
    EventBus.emit(TOWN_EVENTS.district, payload);
  }
}
