import * as Phaser from 'phaser';

import type { CompanyTier } from '../../api/types';
import { EventBus, TOWN_EVENTS, type EnterBuildingPayload } from '../EventBus';
import { BUILDINGS } from '../config/buildings';
import { devLog } from '../../lib/devLog';
import { DEFAULT_APPEARANCE, isValidAppearance } from '../character/CharacterAppearance';
import {
  LABEL_OFFSET_Y,
  applyCharacterAnimations,
  buildCharacterTextures,
  createNameLabel,
} from '../character/buildCharacterTextures';
import { ANIM, FRAME } from '../character/frames';
import { REGISTRY_APPEARANCE, REGISTRY_SPAWN_FROM, TEXTURES } from '../config/keys';
import { DOOR_RADIUS, MAP_HEIGHT, MAP_WIDTH, PLAYER_SPEED, ROADS, TILE } from '../config/world';
import { findNearbyDoor } from '../logic/doors';
import { buildingRect, collisionRects, doorOf, type Door } from '../logic/geometry';
import { facingFrom, normalizeVelocity, type Facing } from '../logic/movement';
import { getSpawnPoint } from '../logic/spawn';

type Keys = Record<'up' | 'down' | 'left' | 'right' | 'w' | 'a' | 's' | 'd' | 'space' | 'e', Phaser.Input.Keyboard.Key>;

export class TownScene extends Phaser.Scene {
  private player!: Phaser.Physics.Arcade.Sprite;
  private nameLabel!: Phaser.GameObjects.Text;
  private keys!: Keys;
  private doors: Door[] = [];
  private bubbles = new Map<CompanyTier, Phaser.GameObjects.Text>();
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
    this.physics.world.setBounds(0, 0, MAP_WIDTH, MAP_HEIGHT);

    // 바닥: 잔디 + 길
    this.add.tileSprite(0, 0, MAP_WIDTH, MAP_HEIGHT, TEXTURES.grass).setOrigin(0);
    for (const r of ROADS) {
      this.add
        .tileSprite(r.tileX * TILE, r.tileY * TILE, r.widthTiles * TILE, r.heightTiles * TILE, TEXTURES.road)
        .setOrigin(0);
    }

    // 건물: 이미지 + 문 칸을 뺀 정적 충돌체 + 간판 + 말풍선
    const walls = this.physics.add.staticGroup();
    this.doors = BUILDINGS.map(doorOf);
    for (const b of BUILDINGS) {
      const rect = buildingRect(b);
      this.add.image(rect.x, rect.y, TEXTURES.building(b.tier)).setOrigin(0);
      for (const c of collisionRects(b)) {
        const zone = this.add.zone(c.x + c.width / 2, c.y + c.height / 2, c.width, c.height);
        walls.add(zone);
      }
      this.add
        .text(rect.x + rect.width / 2, rect.y + 6, b.label, {
          fontFamily: 'sans-serif',
          fontSize: '13px',
          fontStyle: 'bold',
          color: '#ffffff',
          stroke: '#00000088',
          strokeThickness: 3,
        })
        .setOrigin(0.5, 0);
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
        .setDepth(10)
        .setVisible(false);
      this.bubbles.set(b.tier, bubble);
    }
    walls.refresh();

    // 플레이어
    const spawn = getSpawnPoint(this.registry.get(REGISTRY_SPAWN_FROM) as string | null);
    const stored: unknown = this.registry.get(REGISTRY_APPEARANCE);
    const appearance = isValidAppearance(stored) ? stored : DEFAULT_APPEARANCE;
    const textureKey = buildCharacterTextures(this, appearance);
    this.player = this.physics.add.sprite(spawn.x, spawn.y, textureKey, FRAME.idle(this.facing)).setDepth(5);
    applyCharacterAnimations(this.player, textureKey);
    this.player.anims.play(ANIM.idle(this.facing));
    // 충돌은 발밑만 (머리는 건물 앞에 겹쳐 보여도 된다)
    this.player.body!.setSize(16, 8).setOffset(8, 37);
    this.player.setCollideWorldBounds(true);
    this.physics.add.collider(this.player, walls);
    this.nameLabel = createNameLabel(this, appearance.name).setDepth(6);
    this.events.on(Phaser.Scenes.Events.POST_UPDATE, this.followLabel, this);
    devLog(`[TOWN] spawn from=${spawn.from ?? 'default'} x=${spawn.x} y=${spawn.y}`);

    // 카메라: 플레이어 추적, 맵 경계에서 멈춤
    this.cameras.main.setBounds(0, 0, MAP_WIDTH, MAP_HEIGHT);
    this.cameras.main.startFollow(this.player, true, 0.15, 0.15);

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

  /** 물리 이동이 끝난 뒤 이름표를 머리 위로 */
  private followLabel(): void {
    this.nameLabel.setPosition(Math.round(this.player.x), Math.round(this.player.y - LABEL_OFFSET_Y));
  }

  update(): void {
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
