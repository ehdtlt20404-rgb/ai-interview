import * as Phaser from 'phaser';

import type { CompanyTier } from '../../api/types';
import { devLog } from '../../lib/devLog';
import { EventBus, TOWN_EVENTS, type EnterBuildingPayload } from '../EventBus';
import { DEFAULT_APPEARANCE, isValidAppearance } from '../character/CharacterAppearance';
import {
  LABEL_OFFSET_Y,
  applyCharacterAnimations,
  buildCharacterTextures,
  createNameLabel,
} from '../character/buildCharacterTextures';
import { ANIM, FRAME } from '../character/frames';
import { BUILDINGS } from '../config/buildings';
import { REGISTRY_APPEARANCE, REGISTRY_SPAWN_FROM } from '../config/keys';
import { DOOR_RADIUS, MAP_HEIGHT, MAP_WIDTH, PLAYER_SPEED, TILE, TILE_SCALE } from '../config/world';
import { findNearbyDoor } from '../logic/doors';
import { buildingRect, doorOf, doorRect, type Door } from '../logic/geometry';
import { facingFrom, normalizeVelocity, type Facing } from '../logic/movement';
import { getSpawnPoint } from '../logic/spawn';
import { ABOVE_DEPTH, buildTownTilemap } from '../maps/buildTownTilemap';
import { TOWN_LAYOUT } from '../maps/townLayout';
import { PEOPLE } from '../maps/urbanTiles';
import { Npc } from '../town/Npc';

type Keys = Record<'up' | 'down' | 'left' | 'right' | 'w' | 'a' | 's' | 'd' | 'space' | 'e', Phaser.Input.Keyboard.Key>;

/** 간판·말풍선·이름표는 above(지붕·나무 윗부분)보다 위 */
const SIGN_DEPTH = ABOVE_DEPTH + 10;
const LABEL_DEPTH = ABOVE_DEPTH + 20;
const BUBBLE_DEPTH = ABOVE_DEPTH + 30;

export class TownScene extends Phaser.Scene {
  private player!: Phaser.Physics.Arcade.Sprite;
  private nameLabel!: Phaser.GameObjects.Text;
  private keys!: Keys;
  private doors: Door[] = [];
  private bubbles = new Map<CompanyTier, Phaser.GameObjects.Text>();
  private npcs: Npc[] = [];
  private facing: Facing = 'up';
  private nearTier: CompanyTier | null = null;
  /** 진입 이벤트는 한 번만 */
  private entered = false;

  constructor() {
    super('TownScene');
  }

  create(): void {
    this.entered = false;
    this.nearTier = null;
    this.npcs = [];
    this.physics.world.setBounds(0, 0, MAP_WIDTH, MAP_HEIGHT);

    const town = buildTownTilemap(this, TOWN_LAYOUT);

    // 건물: 입구 위 간판(회사명) + 진입 말풍선. 충돌은 타일맵(문 칸 제외)
    this.doors = BUILDINGS.map(doorOf);
    for (const b of BUILDINGS) {
      const door = doorRect(b);
      this.add
        .text(door.x + door.width / 2, door.y - 2, b.label, {
          fontFamily: 'sans-serif',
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
        .text(rect.x + rect.width / 2, rect.y - 6, `[E] 들어가기 · ${b.label}\n${b.hint}`, {
          fontFamily: 'sans-serif',
          fontSize: '13px',
          color: '#1d2129',
          backgroundColor: '#ffffffee',
          padding: { x: 8, y: 5 },
          align: 'center',
        })
        .setOrigin(0.5, 1)
        .setDepth(BUBBLE_DEPTH)
        .setVisible(false);
      // 맨 위 건물은 말풍선이 화면 밖으로 나가지 않게 문 위에
      if (rect.y < TILE * 2) {
        bubble.setPosition(door.x + door.width / 2, door.y - 26);
      }
      this.bubbles.set(b.tier, bubble);
    }

    // 광장 표지판
    const sign = TOWN_LAYOUT.townSign;
    this.add
      .text((sign.x + 0.5) * TILE, sign.y * TILE + 4, sign.text, {
        fontFamily: 'sans-serif',
        fontSize: '13px',
        fontStyle: 'bold',
        color: '#ffffff',
        backgroundColor: '#14532dcc',
        padding: { x: 6, y: 3 },
      })
      .setOrigin(0.5, 1)
      .setDepth(SIGN_DEPTH);

    // 플레이어 (16×20 도트 × 3)
    const spawn = getSpawnPoint(this.registry.get(REGISTRY_SPAWN_FROM) as string | null);
    const stored: unknown = this.registry.get(REGISTRY_APPEARANCE);
    const appearance = isValidAppearance(stored) ? stored : DEFAULT_APPEARANCE;
    const textureKey = buildCharacterTextures(this, appearance);
    this.player = this.physics.add.sprite(spawn.x, spawn.y, textureKey, FRAME.idle(this.facing)).setScale(TILE_SCALE);
    applyCharacterAnimations(this.player, textureKey);
    this.player.anims.play(ANIM.idle(this.facing));
    // 충돌은 발밑만 (프레임 기준 8×3 → 화면 24×9)
    this.player.body!.setSize(8, 3).setOffset(4, 16);
    this.player.setCollideWorldBounds(true);
    this.physics.add.collider(this.player, town.collision);
    this.nameLabel = createNameLabel(this, appearance.name).setDepth(LABEL_DEPTH);
    this.events.on(Phaser.Scenes.Events.POST_UPDATE, this.afterPhysics, this);
    devLog(`[TOWN] spawn from=${spawn.from ?? 'default'} x=${spawn.x} y=${spawn.y}`);

    // 인도를 걷는 사람들 (경로마다 1명)
    TOWN_LAYOUT.npcRoutes.forEach((route, i) => {
      const person = PEOPLE[i % PEOPLE.length]!;
      this.npcs.push(new Npc(this, person, route, i % route.points.length));
    });
    devLog(`[TOWN] npc spawned=${this.npcs.map((_, i) => PEOPLE[i % PEOPLE.length]).join(',')} count=${this.npcs.length}`);

    // 카메라: 플레이어 추적(lerp 0.1), 맵 경계에서 멈춤
    this.cameras.main.setBounds(0, 0, MAP_WIDTH, MAP_HEIGHT);
    this.cameras.main.startFollow(this.player, true, 0.1, 0.1);

    // 입력: 방향키 + WASD, 진입은 Space / E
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
  }

  /** 물리 이동이 끝난 뒤: 깊이 = y, 이름표를 머리 위로 */
  private afterPhysics(): void {
    this.player.setDepth(this.player.y);
    this.nameLabel.setPosition(Math.round(this.player.x), Math.round(this.player.y - LABEL_OFFSET_Y * TILE_SCALE));
  }

  update(_time: number, delta: number): void {
    for (const npc of this.npcs) {
      npc.update(delta);
    }
    if (this.entered) {
      return;
    }
    const k = this.keys;
    const dx = (k.right.isDown || k.d.isDown ? 1 : 0) - (k.left.isDown || k.a.isDown ? 1 : 0);
    const dy = (k.down.isDown || k.s.isDown ? 1 : 0) - (k.up.isDown || k.w.isDown ? 1 : 0);
    const { vx, vy } = normalizeVelocity(dx, dy, PLAYER_SPEED);
    this.player.setVelocity(vx, vy);

    this.facing = facingFrom(dx, dy, this.facing);
    const moving = vx !== 0 || vy !== 0;
    this.player.anims.play(moving ? ANIM.walk(this.facing) : ANIM.idle(this.facing), true);

    const near = findNearbyDoor({ x: this.player.x, y: this.player.y }, this.doors, DOOR_RADIUS);
    const nearTier = near?.tier ?? null;
    if (nearTier !== this.nearTier) {
      if (this.nearTier) {
        this.bubbles.get(this.nearTier)?.setVisible(false);
      }
      if (near) {
        this.bubbles.get(near.tier)?.setVisible(true);
        devLog(`[TOWN] near tier=${near.tier} dist=${Math.round(near.distance)}`);
      }
      this.nearTier = nearTier;
    }

    // JustDown: 누르고 있어도 한 번만
    const pressed = Phaser.Input.Keyboard.JustDown(k.space) || Phaser.Input.Keyboard.JustDown(k.e);
    if (near && pressed) {
      this.entered = true;
      this.player.setVelocity(0, 0);
      this.player.anims.play(ANIM.idle(this.facing), true);
      devLog(`[TOWN] enter tier=${near.tier}`);
      const payload: EnterBuildingPayload = { tier: near.tier };
      EventBus.emit(TOWN_EVENTS.enterBuilding, payload);
    }
  }
}
