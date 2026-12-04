import type * as Phaser from 'phaser';

import { shade } from '../logic/color';
import { hexToNumber, type CharacterAppearance } from './CharacterAppearance';
import type { Direction } from './frames';

/** 한 프레임의 자세 */
export interface Pose {
  dir: Direction;
  /** 다리: 서기 / 걷기(step 0~3) / 숨김(앉기) */
  legs: { kind: 'stand' } | { kind: 'walk'; step: number } | { kind: 'hidden' };
  /** 몸 전체 y 이동 (걷기 bob, 앉기 +2) */
  bodyDy: number;
  /** 머리만 추가 y 이동 (끄덕임) */
  headDy: number;
  /** 머리 기울기(라디안, 목 기준) */
  headTilt: number;
}

interface Palette {
  skin: number;
  hair: number;
  outfit: number;
  outfitDark: number;
  pants: number;
  shoe: number;
  outline: number;
}

const HEAD_R = 12; // 머리 지름 24px
const CX = 16; // 프레임 가로 가운데
const HEAD_CY = 16; // 머리 중심 (머리 꼭대기 y=4)
const TORSO_Y = 26;
const LEG_TOP = 37;
const FEET_Y = 44; // 발바닥 (전체 높이 4..44 = 40px)
const TIE = 0xb91c1c;
const COLLAR = 0xffffff;

function paletteOf(a: CharacterAppearance): Palette {
  const outfit = hexToNumber(a.outfit);
  // 아주 밝은 옷(흰색)은 어두운 면이 너무 옅지 않게
  const outfitDark = shade(outfit, outfit > 0xe00000 && (outfit & 0xff) > 0xe0 ? 0.78 : 0.72);
  return {
    skin: hexToNumber(a.skin),
    hair: hexToNumber(a.hairColor),
    outfit,
    outfitDark,
    pants: a.outfit === '#1F2937' ? 0x111827 : 0x374151,
    shoe: 0x1f2937,
    outline: 0x1f2937,
  };
}

/** (ox, oy) 프레임 왼쪽 위에 캐릭터 1프레임을 그린다 */
export function drawCharacter(
  g: Phaser.GameObjects.Graphics,
  ox: number,
  oy: number,
  a: CharacterAppearance,
  pose: Pose,
): void {
  const p = paletteOf(a);
  const by = pose.bodyDy;

  // 그림자
  g.fillStyle(0x000000, 0.22).fillEllipse(ox + CX, oy + FEET_Y, 20, 5);

  drawLegs(g, ox, oy, p, pose);
  drawArmsBack(g, ox, oy + by, p, pose);
  drawTorso(g, ox, oy + by, a, p, pose.dir);
  drawArmsFront(g, ox, oy + by, p, pose);

  const neckX = ox + CX;
  const neckY = oy + TORSO_Y + by + 2;
  if (pose.headTilt !== 0) {
    g.save();
    g.translateCanvas(neckX, neckY);
    g.rotateCanvas(pose.headTilt);
    g.translateCanvas(-neckX, -neckY);
  }
  drawHead(g, ox + CX, oy + HEAD_CY + by + pose.headDy, a, p, pose.dir);
  if (pose.headTilt !== 0) {
    g.restore();
  }
}

function drawLegs(g: Phaser.GameObjects.Graphics, ox: number, oy: number, p: Palette, pose: Pose): void {
  if (pose.legs.kind === 'hidden') {
    return;
  }
  const step = pose.legs.kind === 'walk' ? pose.legs.step % 4 : -1;
  const leg = (x: number, lift: number) => {
    const top = oy + LEG_TOP;
    const bottom = oy + FEET_Y - lift;
    g.fillStyle(p.pants).fillRect(ox + x, top, 4, bottom - top);
    g.fillStyle(p.shoe).fillRect(ox + x - (lift > 0 ? 0 : 0), bottom - 2, 4, 2);
  };
  if (pose.dir === 'down' || pose.dir === 'up') {
    // 앞뒤 방향: 다리를 번갈아 든다 (교차)
    leg(11, step === 0 ? 2 : 0);
    leg(17, step === 2 ? 2 : 0);
    return;
  }
  // 옆 방향: 보폭으로 앞뒤 교차. 바라보는 쪽이 앞
  const forward = pose.dir === 'left' ? -1 : 1;
  const stride = step === 0 ? 3 : step === 2 ? -3 : 0;
  leg(14 - forward * stride, 0); // 뒷다리
  leg(14 + forward * stride, step === 1 || step === 3 ? 1 : 0); // 앞다리
}

function armSwing(pose: Pose): number {
  if (pose.legs.kind !== 'walk') {
    return 0;
  }
  const step = pose.legs.step % 4;
  return step === 0 ? 1 : step === 2 ? -1 : 0;
}

/** 옆 방향의 뒤쪽 팔 (몸통 뒤) */
function drawArmsBack(g: Phaser.GameObjects.Graphics, ox: number, oy: number, p: Palette, pose: Pose): void {
  if (pose.dir !== 'left' && pose.dir !== 'right') {
    return;
  }
  const swing = armSwing(pose) * 2;
  const forward = pose.dir === 'left' ? -1 : 1;
  const x = ox + 14 - forward * swing;
  g.fillStyle(shade(p.outfitDark, 0.85)).fillRoundedRect(x, oy + TORSO_Y + 2, 4, 8, 2);
}

function drawTorso(
  g: Phaser.GameObjects.Graphics,
  ox: number,
  oy: number,
  a: CharacterAppearance,
  p: Palette,
  dir: Direction,
): void {
  const top = oy + TORSO_Y;
  g.fillStyle(p.outfit).fillRoundedRect(ox + 9, top, 14, 12, 4);
  g.fillStyle(p.outfitDark).fillRect(ox + 9, top + 10, 14, 2);

  if (a.accessory === 'tie') {
    if (dir === 'down') {
      g.fillStyle(COLLAR).fillTriangle(ox + 12, top, ox + 16, top, ox + 15, top + 3);
      g.fillStyle(COLLAR).fillTriangle(ox + 16, top, ox + 20, top, ox + 17, top + 3);
      g.fillStyle(TIE).fillRect(ox + 15, top + 1, 2, 2);
      g.fillStyle(TIE).fillTriangle(ox + 14.5, top + 3, ox + 17.5, top + 3, ox + 16, top + 10);
    } else if (dir === 'left') {
      g.fillStyle(COLLAR).fillRect(ox + 10, top, 3, 2);
      g.fillStyle(TIE).fillRect(ox + 10, top + 2, 2, 7);
    } else if (dir === 'right') {
      g.fillStyle(COLLAR).fillRect(ox + 19, top, 3, 2);
      g.fillStyle(TIE).fillRect(ox + 20, top + 2, 2, 7);
    }
  }
  if (a.accessory === 'hood' && dir === 'down') {
    // 후드 끈
    g.fillStyle(0xffffff).fillRect(ox + 13, top + 2, 1, 5).fillRect(ox + 18, top + 2, 1, 5);
  }
  if (a.accessory === 'hood' && dir === 'up') {
    // 등 뒤로 내린 후드
    g.fillStyle(p.outfitDark).fillRoundedRect(ox + 10, top - 1, 12, 6, 3);
  }
}

/** 앞뒤 방향의 양팔, 옆 방향의 앞쪽 팔 */
function drawArmsFront(g: Phaser.GameObjects.Graphics, ox: number, oy: number, p: Palette, pose: Pose): void {
  const top = oy + TORSO_Y + 1;
  const swing = armSwing(pose);
  if (pose.dir === 'down' || pose.dir === 'up') {
    g.fillStyle(p.outfitDark).fillRoundedRect(ox + 6, top + swing, 4, 8, 2);
    g.fillStyle(p.outfitDark).fillRoundedRect(ox + 22, top - swing, 4, 8, 2);
    g.fillStyle(p.skin).fillCircle(ox + 8, top + 9 + swing, 2).fillCircle(ox + 24, top + 9 - swing, 2);
    return;
  }
  const forward = pose.dir === 'left' ? -1 : 1;
  const x = ox + 14 + forward * swing * 2;
  g.fillStyle(p.outfitDark).fillRoundedRect(x, top + 1, 4, 8, 2);
  g.fillStyle(p.skin).fillCircle(x + 2, top + 10, 2);
}

function drawHead(
  g: Phaser.GameObjects.Graphics,
  hx: number,
  hy: number,
  a: CharacterAppearance,
  p: Palette,
  dir: Direction,
): void {
  const R = HEAD_R;
  const PI = Math.PI;

  // 후드: 머리 뒤에 둘러진 모자 (앞·옆)
  if (a.accessory === 'hood' && dir !== 'up') {
    g.fillStyle(p.outfitDark).fillCircle(hx, hy, R + 2);
  }

  // 머리카락 뒤쪽 층 (머리 뒤로 내려오는 부분)
  g.fillStyle(p.hair);
  if (a.hairStyle === 'long' && dir === 'down') {
    g.fillRoundedRect(hx - R, hy - 2, R * 2, 15, 4);
  }

  // 얼굴
  g.fillStyle(p.skin).fillCircle(hx, hy, R);

  // 머리카락 위쪽 층
  const hairAlpha = a.hairStyle === 'buzz' ? 0.55 : 1;
  g.fillStyle(p.hair, hairAlpha);
  if (dir === 'up') {
    g.fillCircle(hx, hy, R + 0.5);
  } else if (dir === 'down') {
    g.slice(hx, hy + 1, R + 0.5, PI, 2 * PI).fillPath();
    if (a.hairStyle !== 'buzz') {
      // 앞머리
      g.fillTriangle(hx - 6, hy, hx - 1, hy, hx - 4, hy + 3);
      g.fillTriangle(hx + 1, hy, hx + 6, hy, hx + 4, hy + 3);
    }
  } else if (dir === 'left') {
    // 왼쪽을 볼 때 얼굴은 왼쪽 아래, 나머지는 머리카락
    g.slice(hx, hy + 1, R + 0.5, PI, 2.5 * PI).fillPath();
  } else {
    g.slice(hx, hy + 1, R + 0.5, 0.5 * PI, 2 * PI).fillPath();
  }

  // 옆머리 / 뒷머리 길이
  // 긴머리는 어깨까지 (더 길면 뒷모습에서 몸통을 다 덮는다)
  const sideLen = a.hairStyle === 'bob' ? 8 : a.hairStyle === 'long' ? 13 : 0;
  if (sideLen > 0) {
    g.fillStyle(p.hair);
    if (dir === 'down') {
      g.fillRect(hx - R, hy, 4, sideLen).fillRect(hx + R - 4, hy, 4, sideLen);
    } else if (dir === 'up') {
      g.fillRoundedRect(hx - R, hy, R * 2, sideLen, 3);
    } else if (dir === 'left') {
      g.fillRoundedRect(hx + 2, hy, R - 2, sideLen, 3);
    } else {
      g.fillRoundedRect(hx - R, hy, R - 2, sideLen, 3);
    }
  }

  // 눈 (뒷모습은 없음)
  g.fillStyle(0x111111);
  const eyeY = hy + 4;
  if (dir === 'down') {
    g.fillEllipse(hx - 4.5, eyeY, 3, 4).fillEllipse(hx + 4.5, eyeY, 3, 4);
  } else if (dir === 'left') {
    g.fillEllipse(hx - 7, eyeY, 3, 4);
  } else if (dir === 'right') {
    g.fillEllipse(hx + 7, eyeY, 3, 4);
  }

  // 안경
  if (a.accessory === 'glasses') {
    g.lineStyle(1.5, p.outline, 1);
    if (dir === 'down') {
      g.strokeCircle(hx - 4.5, eyeY, 3.5).strokeCircle(hx + 4.5, eyeY, 3.5);
      g.lineBetween(hx - 1, eyeY, hx + 1, eyeY);
    } else if (dir === 'left') {
      g.strokeCircle(hx - 7, eyeY, 3.5);
      g.lineBetween(hx - 3.5, eyeY - 1, hx + 6, eyeY - 2);
    } else if (dir === 'right') {
      g.strokeCircle(hx + 7, eyeY, 3.5);
      g.lineBetween(hx + 3.5, eyeY - 1, hx - 6, eyeY - 2);
    } else {
      g.lineBetween(hx - R - 1, eyeY - 2, hx - R + 3, eyeY - 2);
      g.lineBetween(hx + R + 1, eyeY - 2, hx + R - 3, eyeY - 2);
    }
  }
}
