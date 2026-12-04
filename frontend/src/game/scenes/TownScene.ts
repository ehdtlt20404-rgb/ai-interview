import * as Phaser from 'phaser';

import type { Company } from '../../api/types';
import { devLog } from '../../lib/devLog';
import { EventBus, TOWN_EVENTS, type DistrictPayload, type InteractPayload, type NearPayload } from '../EventBus';
import { DEFAULT_APPEARANCE, isValidAppearance } from '../character/CharacterAppearance';
import {
  LABEL_OFFSET_Y,
  applyCharacterAnimations,
  buildCharacterTextures,
  createNameLabel,
} from '../character/buildCharacterTextures';
import { ANIM, FRAME } from '../character/frames';
import { REGISTRY_APPEARANCE, REGISTRY_COMPANIES, REGISTRY_DEBUG_COLLISION, REGISTRY_SPAWN_FROM } from '../config/keys';
import { DOOR_RADIUS, MAP_HEIGHT, MAP_TILES_H, MAP_TILES_W, MAP_WIDTH, PLAYER_SPEED, TILE, TILE_SCALE } from '../config/world';
import { findNearbyDoor } from '../logic/doors';
import { buildingRect, doorOf, doorRect, type Door } from '../logic/geometry';
import { facingFrom, normalizeVelocity, resolveBlockedAxes, type Facing } from '../logic/movement';
import { getSpawnPoint } from '../logic/spawn';
import { ABOVE_DEPTH, buildTownTilemap } from '../maps/buildTownTilemap';
import { FOOT, FOOT_OFFSET, TOWN_COLLISION, boxToPixels } from '../maps/collision';
import { districtTitle, findDistrictAt, type DistrictKey } from '../maps/districts';
import { BUILDINGS, TOWN_LAYOUT, type MapLabel } from '../maps/townLayout';
import { PEOPLE } from '../maps/urbanTiles';
import { Npc } from '../town/Npc';
import { NOT_READY_LABEL, matchBuildingsToCompanies } from '../town/companyMap';

type Keys = Record<'up' | 'down' | 'left' | 'right' | 'w' | 'a' | 's' | 'd' | 'space' | 'e', Phaser.Input.Keyboard.Key>;

/** 간판·말풍선·이름표는 above(지붕·나무 윗부분)보다 위 */
const SIGN_DEPTH = ABOVE_DEPTH + 10;
const LABEL_DEPTH = ABOVE_DEPTH + 20;
const BUBBLE_DEPTH = ABOVE_DEPTH + 30;

const FONT = 'sans-serif';

const LABEL_STYLE: Record<MapLabel['kind'], Phaser.Types.GameObjects.Text.TextStyle> = {
  district: { fontSize: '18px', fontStyle: 'bold', color: '#ffffff', backgroundColor: '#1e293bdd', padding: { x: 10, y: 4 } },
  town: { fontSize: '14px', fontStyle: 'bold', color: '#ffffff', backgroundColor: '#14532dcc', padding: { x: 6, y: 3 } },
  direction: { fontSize: '12px', fontStyle: 'bold', color: '#fef3c7', backgroundColor: '#78350fcc', padding: { x: 6, y: 3 } },
};

export class TownScene extends Phaser.Scene {
  private player!: Phaser.Physics.Arcade.Sprite;
  private nameLabel!: Phaser.GameObjects.Text;
  private keys!: Keys;
  private doors: Door[] = [];
  private companies = new Map<string, Company>();
  private bubbles = new Map<string, Phaser.GameObjects.Text>();
  private npcs: Npc[] = [];
  private facing: Facing = 'up';
  private nearId: string | null = null;
  private district: DistrictKey | null = null;
  /** 충돌 디버그 오버레이 (개발 모드: F3 또는 ?debugCollision=1) */
  private debugGraphics: Phaser.GameObjects.Graphics | null = null;

  constructor() {
    super('TownScene');
  }

  create(): void {
    this.nearId = null;
    this.district = null;
    this.npcs = [];
    this.bubbles.clear();
    this.physics.world.setBounds(0, 0, MAP_WIDTH, MAP_HEIGHT);

    buildTownTilemap(this, TOWN_LAYOUT);
    const obstacles = this.createObstacles();
    const catalog = (this.registry.get(REGISTRY_COMPANIES) as Company[] | null | undefined) ?? null;
    this.companies = matchBuildingsToCompanies(BUILDINGS, catalog).byId;
    devLog(
      `[TOWN] map size=${MAP_TILES_W}x${MAP_TILES_H} districts=${TOWN_LAYOUT.districts.length} buildings=${BUILDINGS.length}`,
    );

    // 건물: 입구 위 간판(회사명) + 진입 말풍선. 충돌은 건물 외곽 전체(문도 막힘, 문 앞에서 E)
    this.doors = BUILDINGS.map(doorOf);
    for (const b of BUILDINGS) {
      const door = doorRect(b);
      const name = this.companies.get(b.companyId)?.name ?? NOT_READY_LABEL;
      this.add
        .text(door.x + door.width / 2, door.y - 2, name, {
          fontFamily: FONT,
          fontSize: '12px',
          fontStyle: 'bold',
          color: '#ffffff',
          backgroundColor: '#111827cc',
          padding: { x: 5, y: 2 },
        })
        .setOrigin(0.5, 1)
        .setDepth(SIGN_DEPTH);
      const rect = buildingRect(b);
      const bubble = this.add
        .text(rect.x + rect.width / 2, door.y - 26, `[E] 들어가기 · ${name}`, {
          fontFamily: FONT,
          fontSize: '13px',
          color: '#1d2129',
          backgroundColor: '#ffffffee',
          padding: { x: 8, y: 5 },
          align: 'center',
        })
        .setOrigin(0.5, 1)
        .setDepth(BUBBLE_DEPTH)
        .setVisible(false);
      this.bubbles.set(b.companyId, bubble);
    }

    // 지구 입구 간판, 광장 표지판·이정표
    for (const label of TOWN_LAYOUT.labels) {
      this.add
        .text(label.x * TILE, label.y * TILE, label.text, { fontFamily: FONT, ...LABEL_STYLE[label.kind] })
        .setOrigin(0.5, 1)
        .setDepth(SIGN_DEPTH);
    }

    // 플레이어 (16×20 도트 × 3)
    const spawn = getSpawnPoint(this.registry.get(REGISTRY_SPAWN_FROM) as string | null);
    const stored: unknown = this.registry.get(REGISTRY_APPEARANCE);
    const appearance = isValidAppearance(stored) ? stored : DEFAULT_APPEARANCE;
    const textureKey = buildCharacterTextures(this, appearance);
    this.player = this.physics.add.sprite(spawn.x, spawn.y, textureKey, FRAME.idle(this.facing)).setScale(TILE_SCALE);
    applyCharacterAnimations(this.player, textureKey);
    this.player.anims.play(ANIM.idle(this.facing));
    // 충돌은 발 영역만 (프레임 기준 10×6, 몸 하단 정렬 → 화면 30×18)
    this.player.body!.setSize(FOOT.w, FOOT.h).setOffset(FOOT_OFFSET.x, FOOT_OFFSET.y);
    this.player.setCollideWorldBounds(true);
    this.physics.add.collider(this.player, obstacles);
    this.nameLabel = createNameLabel(this, appearance.name).setDepth(LABEL_DEPTH);
    this.events.on(Phaser.Scenes.Events.POST_UPDATE, this.afterPhysics, this);
    devLog(`[TOWN] spawn from=${spawn.from ?? 'default'} x=${spawn.x} y=${spawn.y}`);

    // 지구 둘레 인도를 걷는 사람들 (길마다 walkers명, 시작 모퉁이를 나눈다)
    let p = 0;
    for (const route of TOWN_LAYOUT.npcRoutes) {
      for (let w = 0; w < route.walkers; w++) {
        const start = Math.floor((w * route.points.length) / route.walkers);
        this.npcs.push(new Npc(this, PEOPLE[p % PEOPLE.length]!, route, start));
        p++;
      }
    }
    devLog(`[TOWN] npc spawned=${this.npcs.length} count=${this.npcs.length}`);

    // 카메라: 플레이어 추적(lerp 0.1), 맵 경계에서 멈춤
    this.cameras.main.setBounds(0, 0, MAP_WIDTH, MAP_HEIGHT);
    this.cameras.main.startFollow(this.player, true, 0.1, 0.1);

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

  /** 보이지 않는 zone 바디 (Arcade static). 박스는 종류별 규칙으로 계산돼 있다 */
  private createObstacles(): Phaser.Physics.Arcade.StaticGroup {
    const group = this.physics.add.staticGroup();
    for (const box of TOWN_COLLISION.boxes) {
      const r = boxToPixels(box);
      const zone = this.add.zone(r.x + r.w / 2, r.y + r.h / 2, r.w, r.h);
      group.add(zone);
    }
    group.refresh();
    const kinds = Object.entries(TOWN_COLLISION.kinds)
      .map(([k, n]) => `${k}:${n}`)
      .join(',');
    devLog(`[TOWN] collision boxes=${TOWN_COLLISION.boxes.length} merged=${TOWN_COLLISION.raw - TOWN_COLLISION.boxes.length} kinds={${kinds}}`);
    return group;
  }

  /** 충돌 박스(빨강)·문 진입 반경(노랑)은 한 번 그리고, 발 박스(초록)는 매 프레임 */
  private toggleCollisionDebug(): void {
    if (this.debugGraphics) {
      this.debugGraphics.destroy();
      this.debugGraphics = null;
      return;
    }
    const g = this.add.graphics().setDepth(ABOVE_DEPTH + 5);
    g.lineStyle(2, 0xff0000, 0.9);
    for (const box of TOWN_COLLISION.boxes) {
      const r = boxToPixels(box);
      g.strokeRect(r.x, r.y, r.w, r.h);
    }
    g.lineStyle(2, 0xffff00, 0.9);
    for (const door of this.doors) {
      g.strokeCircle(door.x, door.y, DOOR_RADIUS);
    }
    const foot = this.add.graphics().setDepth(ABOVE_DEPTH + 6);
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

  /** 물리 이동이 끝난 뒤: 깊이 = 발 y, 이름표를 머리 위로 */
  private afterPhysics(): void {
    const body = this.player.body as Phaser.Physics.Arcade.Body;
    this.player.setDepth(body.bottom);
    this.drawFootDebug();
    this.nameLabel.setPosition(Math.round(this.player.x), Math.round(this.player.y - LABEL_OFFSET_Y * TILE_SCALE));
  }

  update(_time: number, delta: number): void {
    for (const npc of this.npcs) {
      npc.update(delta);
    }
    this.updateDistrict();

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

    const near = findNearbyDoor({ x: this.player.x, y: this.player.y }, this.doors, DOOR_RADIUS);
    const nearId = near?.companyId ?? null;
    if (nearId !== this.nearId) {
      if (this.nearId) {
        this.bubbles.get(this.nearId)?.setVisible(false);
      }
      if (near) {
        this.bubbles.get(near.companyId)?.setVisible(true);
        devLog(`[TOWN] near companyId=${near.companyId} dist=${Math.round(near.distance)}`);
      }
      this.nearId = nearId;
      const payload: NearPayload = { companyId: nearId };
      EventBus.emit(TOWN_EVENTS.near, payload);
    }

    // JustDown: 누르고 있어도 한 번만
    const pressed = Phaser.Input.Keyboard.JustDown(k.space) || Phaser.Input.Keyboard.JustDown(k.e);
    if (near && pressed) {
      this.player.setVelocity(0, 0);
      this.player.anims.play(ANIM.idle(this.facing), true);
      devLog(`[TOWN] interact companyId=${near.companyId}`);
      const payload: InteractPayload = { companyId: near.companyId, tier: near.tier };
      EventBus.emit(TOWN_EVENTS.interact, payload);
    }
  }

  /** 지구 경계를 넘으면 배너용 이벤트 (대로 위에서는 직전 지구 유지) */
  private updateDistrict(): void {
    const d = findDistrictAt(this.player.x, this.player.y);
    if (!d || d.key === this.district) {
      return;
    }
    this.district = d.key;
    const title = districtTitle(d);
    devLog(`[TOWN] district enter name=${title}`);
    const payload: DistrictPayload = { key: d.key, title };
    EventBus.emit(TOWN_EVENTS.district, payload);
  }
}
