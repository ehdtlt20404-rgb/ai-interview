import * as Phaser from 'phaser';

import { createNameLabel } from '../character/buildCharacterTextures';
import { attachRig, createCharacterRig, type CharacterRig } from '../character/characterRig';
import { ANIM, type Direction } from '../character/frames';
import { DEFAULT_APPEARANCE_V2, isValidAppearanceV2, type CharacterAppearanceV2 } from '../character/limezu/appearanceV2';
import { queueLimezuParts } from '../character/limezu/loadLimezuParts';
import { LZ_MANIFEST } from '../character/limezu/manifest';
import { REGISTRY_APPEARANCE, REGISTRY_PREVIEW_MODE } from '../config/keys';

/** rotate: 4방향으로 돌며 서 있기, walk: 4방향으로 돌며 걷기 */
export const PREVIEW_MODES = ['rotate', 'walk'] as const;
export type PreviewMode = (typeof PREVIEW_MODES)[number];

export const PREVIEW_WIDTH = 200;
export const PREVIEW_HEIGHT = 240;
/** 배율 (LimeZu 16×32 → 112×224, 캐릭터 그림은 아래 22px) */
const SCALE = 7;
const CX = PREVIEW_WIDTH / 2;
/** 앵커 y (발 아래끝에서 10 논리px 위) */
const CY = 136;
/** 회전 순서 (시계 방향으로 보이게) */
const TURN: readonly Direction[] = ['down', 'left', 'up', 'right'];
const TURN_MS = 1200;

function modeOf(value: unknown): PreviewMode {
  return (PREVIEW_MODES as readonly unknown[]).includes(value) ? (value as PreviewMode) : 'rotate';
}

/** 캐릭터 꾸미기 미리보기: 마을과 같은 텍스처 빌더(LimeZu 합성, 실패하면 코드 생성)·애니메이션을 크게 보여 준다 */
export class PreviewScene extends Phaser.Scene {
  private sprite!: Phaser.GameObjects.Sprite;
  private label!: Phaser.GameObjects.Text;
  private rig: CharacterRig | null = null;
  private turn = 0;

  constructor() {
    super('PreviewScene');
  }

  /** 부품을 바꿀 때마다 기다리지 않게 manifest 전체(약 200KB)를 처음에 불러온다 */
  preload(): void {
    queueLimezuParts(
      this,
      LZ_MANIFEST.parts.map((p) => p.id),
    );
  }

  create(): void {
    // 바닥 그림자 (발 아래)
    this.add.ellipse(CX, CY + 72, 120, 22, 0x000000, 0.3);
    this.sprite = this.add.sprite(CX, CY, '__DEFAULT').setScale(SCALE);
    this.label = createNameLabel(this, '').setScale(1.3);

    this.applyAppearance(this.registry.get(REGISTRY_APPEARANCE));

    const onAppearance = (_parent: unknown, value: unknown) => this.applyAppearance(value);
    const onMode = () => this.refresh();
    this.registry.events.on(`changedata-${REGISTRY_APPEARANCE}`, onAppearance);
    this.registry.events.on(`changedata-${REGISTRY_PREVIEW_MODE}`, onMode);
    // game.destroy(true)는 SHUTDOWN 없이 DESTROY만 보내므로 둘 다에서 해제
    const unsubscribe = () => {
      this.registry.events.off(`changedata-${REGISTRY_APPEARANCE}`, onAppearance);
      this.registry.events.off(`changedata-${REGISTRY_PREVIEW_MODE}`, onMode);
    };
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, unsubscribe);
    this.events.once(Phaser.Scenes.Events.DESTROY, unsubscribe);

    this.time.addEvent({
      delay: TURN_MS,
      loop: true,
      callback: () => {
        this.turn = (this.turn + 1) % TURN.length;
        this.refresh();
      },
    });
  }

  private applyAppearance(value: unknown): void {
    const appearance: CharacterAppearanceV2 = isValidAppearanceV2(value) ? value : DEFAULT_APPEARANCE_V2;
    this.label.setText(appearance.name);
    const rig = createCharacterRig(this, appearance);
    if (rig.key !== this.rig?.key) {
      this.rig = rig;
      attachRig(this.sprite, rig);
    }
    this.refresh();
  }

  private refresh(): void {
    if (!this.rig) {
      return;
    }
    const mode = modeOf(this.registry.get(REGISTRY_PREVIEW_MODE));
    const dir = TURN[this.turn] ?? 'down';
    this.sprite.anims.play(mode === 'walk' ? ANIM.walk(dir) : ANIM.idle(dir), true);
    this.label.setPosition(CX, Math.round(CY - this.rig.labelOffsetY * SCALE));
  }
}
