import * as Phaser from 'phaser';

import { DEFAULT_APPEARANCE, isValidAppearance, type CharacterAppearance } from '../character/CharacterAppearance';
import {
  LABEL_OFFSET_Y,
  applyCharacterAnimations,
  buildCharacterTextures,
  createNameLabel,
} from '../character/buildCharacterTextures';
import { ANIM, FRAME, type Direction } from '../character/frames';
import { REGISTRY_APPEARANCE, REGISTRY_PREVIEW_MODE } from '../config/keys';

export const PREVIEW_MODES = ['rotate', 'walk', 'sit-front', 'sit-back'] as const;
export type PreviewMode = (typeof PREVIEW_MODES)[number];

export const PREVIEW_WIDTH = 200;
export const PREVIEW_HEIGHT = 240;
/** 16×20 캐릭터 → 112×140 */
const SCALE = 7;
const CX = PREVIEW_WIDTH / 2;
const CY = 136;
/** 회전 순서 (시계 방향으로 보이게) */
const TURN: readonly Direction[] = ['down', 'left', 'up', 'right'];
const TURN_MS = 1200;

function modeOf(value: unknown): PreviewMode {
  return (PREVIEW_MODES as readonly unknown[]).includes(value) ? (value as PreviewMode) : 'rotate';
}

/** 캐릭터 꾸미기 미리보기: 마을과 같은 텍스처 빌더·애니메이션을 크게 보여 준다 */
export class PreviewScene extends Phaser.Scene {
  private sprite!: Phaser.GameObjects.Sprite;
  private label!: Phaser.GameObjects.Text;
  private desk!: Phaser.GameObjects.Graphics;
  private chair!: Phaser.GameObjects.Graphics;
  private textureKey = '';
  private turn = 0;

  constructor() {
    super('PreviewScene');
  }

  create(): void {
    // 바닥
    this.add.ellipse(CX, CY + 72, 150, 26, 0x000000, 0.06);
    this.chair = this.add.graphics();
    this.chair.fillStyle(0x6b4f3a).fillRoundedRect(CX - 36, CY + 52, 72, 12, 3);
    this.chair.fillStyle(0x4a3628).fillRect(CX - 32, CY + 64, 6, 14).fillRect(CX + 26, CY + 64, 6, 14);

    this.sprite = this.add.sprite(CX, CY, '__DEFAULT').setScale(SCALE);
    this.label = createNameLabel(this, '').setScale(1.3);

    // 앉은 정면 모습 앞의 책상 (다리가 안 보이는 이유)
    this.desk = this.add.graphics();
    this.desk.fillStyle(0x8b5e3c).fillRect(CX - 70, CY + 50, 140, 30);
    this.desk.fillStyle(0xa47148).fillRect(CX - 74, CY + 44, 148, 8);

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
    const appearance: CharacterAppearance = isValidAppearance(value) ? value : DEFAULT_APPEARANCE;
    this.label.setText(appearance.name);
    const key = buildCharacterTextures(this, appearance);
    if (key !== this.textureKey) {
      this.textureKey = key;
      this.sprite.setTexture(key, FRAME.idle('down'));
      applyCharacterAnimations(this.sprite, key);
    }
    this.refresh();
  }

  private refresh(): void {
    if (!this.textureKey) {
      return;
    }
    const mode = modeOf(this.registry.get(REGISTRY_PREVIEW_MODE));
    const dir = TURN[this.turn] ?? 'down';
    const sitting = mode === 'sit-front' || mode === 'sit-back';
    const anim =
      mode === 'walk' ? ANIM.walk(dir) : mode === 'sit-front' ? ANIM.sitFront : mode === 'sit-back' ? ANIM.sitBack : ANIM.idle(dir);
    this.sprite.anims.play(anim, true);
    this.desk.setVisible(mode === 'sit-front');
    this.chair.setVisible(sitting);
    this.label.setPosition(CX, Math.round(CY - LABEL_OFFSET_Y * SCALE + (sitting ? 6 : 0)));
  }
}
