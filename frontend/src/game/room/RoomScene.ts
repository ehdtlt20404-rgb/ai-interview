import * as Phaser from 'phaser';

import type { CompanyTier } from '../../api/types';
import { tierInfo } from '../config/buildings';
import { createNameLabel } from '../character/buildCharacterTextures';
import { attachRig, createCharacterRig, playReaction, type CharacterRig } from '../character/characterRig';
import { ANIM, SIT_DY } from '../character/frames';
import { layerIds, type CharacterAppearanceV2 } from '../character/limezu/appearanceV2';
import { queueLimezuParts } from '../character/limezu/loadLimezuParts';
import { ROLE_LABEL, type PanelMember } from '../character/interviewerPanels';
import { shade } from '../logic/color';
import { PLAYER_SPEAKER_ID, roomBus, type RoomEventMap } from './roomEvents';
import {
  BUBBLE_MAX_WIDTH,
  BUBBLE_TAIL_GAP,
  BUBBLE_TOP_MARGIN,
  CHARACTER_SCALE,
  DESK_HEIGHT,
  DESK_PER_PERSON,
  DESK_TOP,
  INTERVIEWER_Y,
  PLAYER_BUBBLE_MS,
  PLAYER_X,
  PLAYER_Y,
  ROOM_HEIGHT,
  ROOM_WIDTH,
  TYPING_MS_PER_CHAR,
  WALL_HEIGHT,
  bubbleX,
  clampLines,
  interviewerX,
  maxLinesFor,
} from './roomLayout';

export interface RoomSceneData {
  tier: CompanyTier;
  panel: readonly PanelMember[];
  appearance: CharacterAppearanceV2;
}

interface Seat {
  sprite: Phaser.GameObjects.Sprite;
  baseY: number;
  rig: CharacterRig;
}

const TAG_COLOR: Record<string, string> = {
  기술: '#2f5bea',
  인성: '#c0397a',
  경험: '#1f8a4c',
  상황: '#b25e09',
  AI활용: '#7c3aed',
  꼬리질문: '#5f6775',
};

const PAD = 12;
const FONT = 'sans-serif';
/** 축소 표시돼도 또렷하게 */
const TEXT_RESOLUTION = 2;
const TEXT_COLOR = '#1d2129';
const LINE_SPACING = 3;
const TAG_H = 22;
const MORE_H = 20;

/** 말풍선 1개 (배경·꼬리 Graphics + 태그 + 본문 + 전체 보기) */
class Bubble {
  readonly container: Phaser.GameObjects.Container;
  private readonly bg: Phaser.GameObjects.Graphics;
  private readonly tag: Phaser.GameObjects.Text;
  private readonly body: Phaser.GameObjects.Text;
  private readonly more: Phaser.GameObjects.Text;
  private full = '';
  private shown = 0;
  private typingTimer: Phaser.Time.TimerEvent | null = null;
  private onDone: (() => void) | null = null;

  constructor(private readonly scene: Phaser.Scene) {
    this.bg = scene.add.graphics();
    this.tag = scene.add.text(0, 0, '', { resolution: TEXT_RESOLUTION, fontFamily: FONT, fontSize: '12px', fontStyle: 'bold', color: '#ffffff', padding: { x: 6, y: 2 } });
    this.body = scene.add.text(0, 0, '', {
      resolution: TEXT_RESOLUTION,
      fontFamily: FONT,
      fontSize: '15px',
      color: TEXT_COLOR,
      lineSpacing: LINE_SPACING,
      wordWrap: { width: BUBBLE_MAX_WIDTH - PAD * 2, useAdvancedWrap: true },
    });
    this.more = scene.add
      .text(0, 0, '[전체 보기]', { resolution: TEXT_RESOLUTION, fontFamily: FONT, fontSize: '13px', fontStyle: 'bold', color: '#2f5bea' })
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => roomBus.emit('room:open-history', {}));
    this.container = scene.add.container(0, 0, [this.bg, this.tag, this.body, this.more]).setDepth(20).setVisible(false);
  }

  /** 줄 간격 포함 한 줄 높이 (2줄 높이 - 1줄 높이) */
  private lineHeight(): number {
    const one = this.body.setText('가').height;
    const two = this.body.setText('가\n가').height;
    return Math.max(1, two - one);
  }

  get typing(): boolean {
    return this.typingTimer !== null;
  }

  /**
   * 화자(x, 머리 꼭대기 y) 위에 띄운다. typing이면 30ms/글자로 보여 주고 끝나면 onDone.
   */
  show(text: string, tag: string | null, speakerX: number, headTop: number, typing: boolean, onDone?: () => void): void {
    this.stopTyping();
    // 줄 수 계산은 최종 텍스트로 (8줄 또는 머리 위 공간을 넘으면 … + 전체 보기)
    const wrapped = this.body.getWrappedText(text);
    const maxLines = maxLinesFor(headTop, PAD * 2 + (tag ? TAG_H : 0) + MORE_H, this.lineHeight());
    const { lines, truncated } = clampLines(wrapped, maxLines);
    this.full = lines.join('\n');
    this.body.setText(this.full);
    const textW = Math.min(BUBBLE_MAX_WIDTH - PAD * 2, Math.max(this.body.width, tag ? 80 : 40));
    const tagH = tag ? TAG_H : 0;
    const moreH = truncated ? MORE_H : 0;
    const width = Math.ceil(textW + PAD * 2);
    const height = Math.ceil(PAD + tagH + this.body.height + moreH + PAD);

    const x = bubbleX(speakerX, width);
    const y = Math.max(BUBBLE_TOP_MARGIN, headTop - BUBBLE_TAIL_GAP - height);
    this.container.setPosition(x, y);

    this.bg.clear();
    this.bg.fillStyle(0x000000, 0.12).fillRoundedRect(2, 3, width, height, 12);
    this.bg.fillStyle(0xffffff, 1).fillRoundedRect(0, 0, width, height, 12);
    this.bg.lineStyle(1.5, 0xd9dde3, 1).strokeRoundedRect(0, 0, width, height, 12);
    // 꼬리: 화자 쪽을 가리킨다 (말풍선 안쪽 범위로 제한)
    const tailX = Math.min(Math.max(speakerX - x, 18), width - 18);
    this.bg.fillStyle(0xffffff, 1).fillTriangle(tailX - 9, height - 1, tailX + 9, height - 1, tailX, height + 11);
    this.bg.lineStyle(1.5, 0xd9dde3, 1).lineBetween(tailX - 9, height, tailX, height + 11).lineBetween(tailX + 9, height, tailX, height + 11);

    this.tag.setVisible(Boolean(tag)).setText(tag ?? '').setPosition(PAD, PAD - 2);
    this.tag.setBackgroundColor(tag ? (TAG_COLOR[tag] ?? '#5f6775') : '#00000000');
    this.body.setPosition(PAD, PAD + tagH);
    this.more.setVisible(truncated).setPosition(width - PAD - this.more.width, height - PAD - 16);
    this.container.setVisible(true);

    this.onDone = onDone ?? null;
    if (!typing) {
      this.complete();
      return;
    }
    this.shown = 0;
    this.body.setText('');
    const chars = Array.from(this.full);
    this.typingTimer = this.scene.time.addEvent({
      delay: TYPING_MS_PER_CHAR,
      loop: true,
      callback: () => {
        this.shown += 1;
        this.body.setText(chars.slice(0, this.shown).join(''));
        if (this.shown >= chars.length) {
          this.complete();
        }
      },
    });
  }

  /** 타이핑 즉시 완성 */
  complete(): void {
    this.stopTyping();
    this.body.setText(this.full);
    const done = this.onDone;
    this.onDone = null;
    done?.();
  }

  hide(): void {
    this.stopTyping();
    this.onDone = null;
    this.container.setVisible(false);
  }

  private stopTyping(): void {
    this.typingTimer?.remove(false);
    this.typingTimer = null;
  }
}

/** 면접실: 벽·간판·책상·면접관 N명·플레이어. React가 보내는 이벤트를 그리기만 한다 (API 호출 없음) */
export class RoomScene extends Phaser.Scene {
  private room!: RoomSceneData;
  private seats = new Map<string, Seat>();
  private bubble!: Bubble;
  private playerBubble!: Bubble;
  private think!: Phaser.GameObjects.Text;
  private thinkTimer: Phaser.Time.TimerEvent | null = null;
  private playerHideTimer: Phaser.Time.TimerEvent | null = null;
  private speakerId: string | null = null;
  private readonly unsubscribers: Array<() => void> = [];

  constructor() {
    super('RoomScene');
  }

  init(data: RoomSceneData): void {
    this.room = data;
    this.seats = new Map();
    this.speakerId = null;
  }

  /** 면접관·플레이어 LimeZu 부품 (실패하면 그 사람만 코드 생성 캐릭터로) */
  preload(): void {
    const looks = [...this.room.panel.map((m) => m.appearance), this.room.appearance];
    queueLimezuParts(this, looks.flatMap((a) => layerIds(a)));
  }

  create(): void {
    this.drawRoom();
    this.placeInterviewers();
    this.placePlayer();

    this.bubble = new Bubble(this);
    this.playerBubble = new Bubble(this);
    this.think = this.add
      .text(0, 0, '', { resolution: TEXT_RESOLUTION, fontFamily: FONT, fontSize: '14px', color: TEXT_COLOR, backgroundColor: '#ffffffee', padding: { x: 8, y: 4 } })
      .setOrigin(0.5, 1)
      .setDepth(21)
      .setVisible(false);

    // 캔버스 클릭 → 타이핑 즉시 완성
    this.input.on('pointerdown', () => this.skipTyping());

    this.listen('room:say', (p) => this.say(p));
    this.listen('room:think', (p) => this.showThink(p));
    this.listen('room:react', (p) => this.react(p));
    this.listen('room:player-say', (p) => this.playerSay(p.text));
    this.listen('room:skip-typing', () => this.skipTyping());
    // game.destroy(true)는 씬에 SHUTDOWN 없이 DESTROY만 보낸다. 둘 다에서 해제해야 파괴된 씬에 이벤트가 가지 않는다
    const unsubscribe = () => this.unsubscribers.splice(0).forEach((off) => off());
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, unsubscribe);
    this.events.once(Phaser.Scenes.Events.DESTROY, unsubscribe);

    this.scheduleIdleMemos();
    this.cameras.main.fadeIn(500, 0, 0, 0, (_camera: unknown, progress: number) => {
      if (progress >= 1) {
        roomBus.emit('room:ready', {});
      }
    });
  }

  private listen<K extends keyof RoomEventMap>(event: K, handler: (payload: RoomEventMap[K]) => void): void {
    roomBus.on(event, handler);
    this.unsubscribers.push(() => roomBus.off(event, handler));
  }

  // ===== 배치 =====

  private drawRoom(): void {
    const g = this.add.graphics();
    // 벽
    g.fillStyle(0xede6da).fillRect(0, 0, ROOM_WIDTH, WALL_HEIGHT);
    g.fillStyle(0xc9bba5).fillRect(0, WALL_HEIGHT - 6, ROOM_WIDTH, 6);
    // 바닥 (나무 판)
    g.fillStyle(0xc8a47e).fillRect(0, WALL_HEIGHT, ROOM_WIDTH, ROOM_HEIGHT - WALL_HEIGHT);
    g.lineStyle(1, 0xb38f69, 1);
    for (let y = WALL_HEIGHT + 36; y < ROOM_HEIGHT; y += 36) {
      g.lineBetween(0, y, ROOM_WIDTH, y);
    }
    // 창문 2개
    for (const wx of [70, ROOM_WIDTH - 70 - 140]) {
      g.fillStyle(0xffffff).fillRect(wx - 6, 44, 152, 112);
      g.fillStyle(0xbfe3f5).fillRect(wx, 50, 140, 100);
      g.fillStyle(0xffffff).fillRect(wx + 68, 50, 4, 100).fillRect(wx, 98, 140, 4);
    }
    // 회사 간판 (건물 색 + 표시명)
    const building = tierInfo(this.room.tier);
    const color = building?.color ?? 0x5f6775;
    g.fillStyle(shade(color, 0.7)).fillRoundedRect(ROOM_WIDTH / 2 - 132, 22, 264, 50, 10);
    g.fillStyle(color).fillRoundedRect(ROOM_WIDTH / 2 - 128, 18, 256, 50, 10);
    this.add
      .text(ROOM_WIDTH / 2, 43, building?.label ?? this.room.tier, { resolution: TEXT_RESOLUTION, fontFamily: FONT, fontSize: '22px', fontStyle: 'bold', color: '#ffffff' })
      .setOrigin(0.5);
  }

  private placeInterviewers(): void {
    const { panel } = this.room;
    const deskWidth = panel.length * DESK_PER_PERSON;
    const deskLeft = ROOM_WIDTH / 2 - deskWidth / 2;

    panel.forEach((member, i) => {
      const rig = createCharacterRig(this, member.appearance);
      const x = interviewerX(i, panel.length);
      const sprite = this.add.sprite(x, INTERVIEWER_Y, rig.key).setScale(CHARACTER_SCALE).setDepth(2);
      attachRig(sprite, rig, rig.sitFrontFrame);
      sprite.anims.play(ANIM.sitFront);
      this.seats.set(member.id, { sprite, baseY: INTERVIEWER_Y, rig });
    });

    // 책상 (면접관 하체를 가린다)
    const desk = this.add.graphics().setDepth(3);
    desk.fillStyle(0x000000, 0.15).fillRoundedRect(deskLeft + 6, DESK_TOP + DESK_HEIGHT - 2, deskWidth - 12, 10, 4);
    desk.fillStyle(0x7a5032).fillRect(deskLeft, DESK_TOP + 10, deskWidth, DESK_HEIGHT - 10);
    desk.fillStyle(0x9b6a43).fillRect(deskLeft - 6, DESK_TOP, deskWidth + 12, 12);

    // 명패: 이름 · 역할
    panel.forEach((member, i) => {
      this.add
        .text(interviewerX(i, panel.length), DESK_TOP + 36, `${member.appearance.name} · ${ROLE_LABEL[member.role]}`, {
          resolution: TEXT_RESOLUTION,
          fontFamily: FONT,
          fontSize: '15px',
          fontStyle: 'bold',
          color: '#1d2129',
          backgroundColor: '#f5ecd7',
          padding: { x: 8, y: 3 },
        })
        .setOrigin(0.5)
        .setDepth(4);
    });
  }

  private placePlayer(): void {
    const { appearance } = this.room;
    // 의자
    const chair = this.add.graphics().setDepth(5);
    chair.fillStyle(0x4b5563).fillRoundedRect(PLAYER_X - 40, PLAYER_Y + 20, 80, 16, 4);
    chair.fillStyle(0x374151).fillRect(PLAYER_X - 34, PLAYER_Y + 36, 6, 26).fillRect(PLAYER_X + 28, PLAYER_Y + 36, 6, 26);

    const rig = createCharacterRig(this, appearance);
    const sprite = this.add.sprite(PLAYER_X, PLAYER_Y, rig.key).setScale(CHARACTER_SCALE).setDepth(6);
    attachRig(sprite, rig, rig.sitBackFrame);
    sprite.anims.play(ANIM.sitBack);
    this.seats.set(PLAYER_SPEAKER_ID, { sprite, baseY: PLAYER_Y, rig });
    createNameLabel(this, appearance.name)
      .setScale(1.2)
      .setPosition(PLAYER_X, PLAYER_Y - rig.labelOffsetY * CHARACTER_SCALE - 2)
      .setDepth(7);
  }

  /** 머리 꼭대기 y (앉은 자세 기준; 코드 생성 캐릭터는 앉으면 1px 내려간다) */
  private headTop(seat: Seat): number {
    const sitDy = seat.rig.kind === 'procedural' ? SIT_DY : 0;
    return seat.baseY - (seat.rig.labelOffsetY - 1 - sitDy) * CHARACTER_SCALE;
  }

  // ===== 이벤트 =====

  private say({ speakerId, text, tag }: RoomEventMap['room:say']): void {
    const seat = this.seats.get(speakerId);
    if (!seat) {
      return;
    }
    this.hideThink();
    // 말하는 사람만 앞으로 2px
    if (this.speakerId && this.speakerId !== speakerId) {
      const prev = this.seats.get(this.speakerId);
      prev?.sprite.setY(prev.baseY);
    }
    this.speakerId = speakerId;
    seat.sprite.setY(seat.baseY + 2);
    this.bubble.show(text, tag, seat.sprite.x, this.headTop(seat), true, () =>
      roomBus.emit('room:typing-done', { speakerId }),
    );
  }

  private skipTyping(): void {
    if (this.bubble.typing) {
      this.bubble.complete();
    }
  }

  private showThink({ speakerId, label }: RoomEventMap['room:think']): void {
    const seat = this.seats.get(speakerId);
    if (!seat) {
      return;
    }
    this.hideThink();
    if (speakerId !== PLAYER_SPEAKER_ID) {
      this.bubble.hide();
    }
    const prefix = label ? `${label} ` : '';
    let dots = 1;
    this.think.setText(`${prefix}●`).setPosition(seat.sprite.x, this.headTop(seat) - 8).setVisible(true);
    this.thinkTimer = this.time.addEvent({
      delay: 350,
      loop: true,
      callback: () => {
        dots = (dots % 3) + 1;
        this.think.setText(`${prefix}${'●'.repeat(dots)}`);
      },
    });
  }

  private hideThink(): void {
    this.thinkTimer?.remove(false);
    this.thinkTimer = null;
    this.think.setVisible(false);
  }

  private react({ speakerId, kind }: RoomEventMap['room:react']): void {
    const seat = this.seats.get(speakerId);
    if (!seat) {
      return;
    }
    if (kind !== 'memo') {
      this.hideThink();
    }
    if (kind === 'nod' || kind === 'tilt') {
      playReaction(this, seat.sprite, seat.rig, kind, CHARACTER_SCALE);
      seat.sprite.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => seat.sprite.anims.play(ANIM.sitFront));
    } else if (kind === 'memo') {
      this.memo(seat);
    }
  }

  /** 메모 모션: 몸 1px bob 2회 */
  private memo(seat: Seat): void {
    const y = seat.sprite.y;
    this.tweens.add({ targets: seat.sprite, y: y + 1, duration: 140, yoyo: true, repeat: 1, onComplete: () => seat.sprite.setY(y) });
  }

  /** 질문자가 아닌 면접관은 4~7초 간격으로 메모 */
  private scheduleIdleMemos(): void {
    for (const member of this.room.panel) {
      const tick = () => {
        const seat = this.seats.get(member.id);
        if (seat && member.id !== this.speakerId) {
          this.memo(seat);
        }
        this.time.delayedCall(Phaser.Math.Between(4000, 7000), tick);
      };
      this.time.delayedCall(Phaser.Math.Between(4000, 7000), tick);
    }
  }

  private playerSay(text: string): void {
    const seat = this.seats.get(PLAYER_SPEAKER_ID);
    if (!seat) {
      return;
    }
    this.playerHideTimer?.remove(false);
    this.playerBubble.show(text, null, seat.sprite.x, this.headTop(seat), false);
    this.playerHideTimer = this.time.delayedCall(PLAYER_BUBBLE_MS, () => this.playerBubble.hide());
  }
}
