import { shade } from '../logic/color';
import { hexToNumber, type CharacterAppearance } from './CharacterAppearance';
import { FRAME_W, HEAD_TOP_Y, type Direction } from './frames';

/** 한 프레임의 자세 */
export interface Pose {
  dir: Direction;
  /** 다리: 서기 / 걷기(step 0~3) / 숨김(앉기) */
  legs: { kind: 'stand' } | { kind: 'walk'; step: number } | { kind: 'hidden' };
  /** 몸 전체 y 이동 (걷기 bob, 앉기 +1) */
  bodyDy: number;
  /** 머리만 추가 y 이동 (끄덕임) */
  headDy: number;
  /** 머리 기울기: 0이 아니면 그 방향(부호)으로 머리를 1px 옮긴다 (16px 해상도에서 회전 대신) */
  headTilt: number;
}

/** 픽셀 칠하기 (정수 좌표, 0xRRGGBB) */
export interface Painter {
  rect(x: number, y: number, w: number, h: number, color: number): void;
}

interface Palette {
  skin: number;
  hair: number;
  outfit: number;
  outfitDark: number;
  pants: number;
  shoe: number;
  line: number;
}

/**
 * 16×20 논리 픽셀 치비. 외곽선(1px)은 그린 뒤 outlinePixels로 따로 두른다.
 *   머리 1~9행(폭 10, x 3~12) · 몸통 10~14행 · 다리 15~17행 · 신발 18행 · 19행은 외곽선 자리
 */
const HEAD_X = 3;
const HEAD_W = 10;
const HEAD_H = 9;
const TORSO_Y = 10;
const LEG_TOP = 15;
const SHOE_Y = 18;
const TIE = 0xb91c1c;
const WHITE = 0xffffff;
const EYE = 0x1f2937;
/** 안경알 (밝은 유리, 눈이 비쳐 보이게) */
const LENS = 0xdbeafe;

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
    shoe: 0x111827,
    line: 0x1f2937,
  };
}

/** 두 색을 t(0~1) 비율로 섞는다 (까까머리: 머리색이 피부에 비치게) */
function mix(a: number, b: number, t: number): number {
  const ch = (shift: number) => Math.round(((a >> shift) & 0xff) * t + ((b >> shift) & 0xff) * (1 - t));
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

/** 오른쪽을 보는 프레임은 왼쪽 그림을 좌우로 뒤집어 그린다 */
function mirrored(p: Painter, ox: number): Painter {
  return { rect: (x, y, w, h, c) => p.rect(ox + (FRAME_W - (x - ox) - w), y, w, h, c) };
}

/** (ox, oy) 프레임 왼쪽 위에 캐릭터 1프레임을 그린다 */
export function drawCharacter(painter: Painter, ox: number, oy: number, a: CharacterAppearance, pose: Pose): void {
  const p = paletteOf(a);
  const g = pose.dir === 'right' ? mirrored(painter, ox) : painter;
  // 오른쪽은 왼쪽 그림을 뒤집으므로 그릴 때는 왼쪽 기준
  const dir: Direction = pose.dir === 'right' ? 'left' : pose.dir;
  const tilt = Math.sign(pose.headTilt) * (pose.dir === 'right' ? -1 : 1);
  const by = pose.bodyDy;

  const hx = ox + HEAD_X + tilt;
  const hy = oy + HEAD_TOP_Y + by + pose.headDy;
  drawLegs(g, ox, oy, p, pose.legs, dir);
  // 긴머리 뒤층은 몸통보다 먼저 (어깨 양옆으로만 보이게)
  if (a.hairStyle === 'long' && dir === 'down') {
    g.rect(hx - 1, hy + 2, HEAD_W + 2, 10, p.hair);
  }
  if (a.hairStyle === 'long' && dir === 'left') {
    g.rect(hx + 6, hy + 2, 5, 10, p.hair);
  }
  drawTorso(g, ox, oy + by, a, p, dir, pose);
  drawHead(g, hx, hy, a, p, dir);
}

function walkStep(legs: Pose['legs']): number {
  return legs.kind === 'walk' ? legs.step % 4 : -1;
}

function drawLegs(g: Painter, ox: number, oy: number, p: Palette, legs: Pose['legs'], dir: Direction): void {
  if (legs.kind === 'hidden') {
    return;
  }
  const step = walkStep(legs);
  const leg = (x: number, lift: number) => {
    g.rect(ox + x, oy + LEG_TOP, 2, SHOE_Y - LEG_TOP - lift, p.pants);
    g.rect(ox + x, oy + SHOE_Y - lift, 2, 1, p.shoe);
  };
  if (dir === 'down' || dir === 'up') {
    // 앞뒤: 다리를 번갈아 든다
    leg(5, step === 0 ? 1 : 0);
    leg(9, step === 2 ? 1 : 0);
    return;
  }
  // 옆(왼쪽 기준): 걸음 0·2는 벌리고 1·3은 모은다
  if (step === 0 || step === 2) {
    leg(step === 0 ? 5 : 6, 0);
    leg(step === 0 ? 9 : 8, 1);
  } else {
    leg(7, 0);
  }
}

function drawTorso(g: Painter, ox: number, oy: number, a: CharacterAppearance, p: Palette, dir: Direction, pose: Pose): void {
  const top = oy + TORSO_Y;
  const step = walkStep(pose.legs);
  const swing = step === 0 ? 1 : step === 2 ? -1 : 0;

  if (dir === 'left') {
    g.rect(ox + 5, top, 6, 4, p.outfit);
    g.rect(ox + 5, top + 4, 6, 1, p.outfitDark);
    // 앞팔 (흔들림은 앞뒤로 1px)
    g.rect(ox + 7 - swing, top + 1, 2, 3, p.outfitDark);
    g.rect(ox + 7 - swing, top + 4, 2, 1, p.skin);
    if (a.accessory === 'tie') {
      g.rect(ox + 5, top, 2, 1, WHITE);
      g.rect(ox + 5, top + 1, 1, 3, TIE);
    }
    return;
  }

  g.rect(ox + 4, top, 8, 4, p.outfit);
  g.rect(ox + 4, top + 4, 8, 1, p.outfitDark);
  // 양팔 + 손 (걸을 때 엇갈려 흔든다)
  g.rect(ox + 3, top + Math.max(0, swing), 1, 4, p.outfitDark);
  g.rect(ox + 12, top + Math.max(0, -swing), 1, 4, p.outfitDark);
  g.rect(ox + 3, top + 4 + Math.max(0, swing), 1, 1, p.skin);
  g.rect(ox + 12, top + 4 + Math.max(0, -swing), 1, 1, p.skin);

  if (dir === 'down') {
    if (a.accessory === 'tie') {
      g.rect(ox + 6, top, 1, 1, WHITE);
      g.rect(ox + 9, top, 1, 1, WHITE);
      g.rect(ox + 7, top, 2, 4, TIE);
    } else if (a.accessory === 'hood') {
      // 후드 끈
      g.rect(ox + 6, top + 1, 1, 2, WHITE);
      g.rect(ox + 9, top + 1, 1, 2, WHITE);
    }
  } else if (a.accessory === 'hood') {
    // 등 뒤로 내린 후드
    g.rect(ox + 5, top - 1, 6, 2, p.outfitDark);
  }
}

/** 머리 (hx, hy) = 머리 사각형 왼쪽 위 */
function drawHead(g: Painter, hx: number, hy: number, a: CharacterAppearance, p: Palette, dir: Direction): void {
  const hood = a.accessory === 'hood' && dir !== 'up';
  const hair = a.hairStyle === 'buzz' ? mix(p.hair, p.skin, 0.55) : p.hair;

  // 머리 모양 (모서리 1px 깎음)
  const headShape = (color: number, fromRow = 0, toRow = HEAD_H - 1) => {
    for (let r = fromRow; r <= toRow; r++) {
      const edge = r === 0 || r === HEAD_H - 1 ? 1 : 0;
      g.rect(hx + edge, hy + r, HEAD_W - edge * 2, 1, color);
    }
  };

  if (hood) {
    // 머리 둘레 후드
    g.rect(hx - 1, hy + 1, HEAD_W + 2, HEAD_H - 1, p.outfitDark);
    g.rect(hx, hy, HEAD_W, 1, p.outfitDark);
  }
  headShape(p.skin);

  if (dir === 'up') {
    // 뒤통수는 거의 머리카락
    const rows = a.hairStyle === 'buzz' ? HEAD_H - 2 : HEAD_H - 1;
    headShape(hair, 0, rows - 1);
    if (a.hairStyle === 'bob') g.rect(hx, hy + HEAD_H - 1, HEAD_W, 2, p.hair);
    if (a.hairStyle === 'long') g.rect(hx, hy + HEAD_H - 1, HEAD_W, 4, p.hair);
    if (a.accessory === 'glasses') {
      g.rect(hx - 1, hy + 5, 1, 1, p.line);
      g.rect(hx + HEAD_W, hy + 5, 1, 1, p.line);
    }
    return;
  }

  if (dir === 'down') {
    const top = a.hairStyle === 'buzz' ? 2 : 3;
    headShape(hair, 0, top - 1);
    if (a.hairStyle !== 'buzz') {
      // 앞머리
      g.rect(hx, hy + 3, 2, 1, hair);
      g.rect(hx + 4, hy + 3, 2, 1, hair);
      g.rect(hx + 8, hy + 3, 2, 1, hair);
    }
    if (a.hairStyle === 'bob') {
      g.rect(hx, hy + 3, 1, 6, p.hair);
      g.rect(hx + HEAD_W - 1, hy + 3, 1, 6, p.hair);
    }
    if (a.hairStyle === 'long') {
      g.rect(hx, hy + 3, 1, 5, p.hair);
      g.rect(hx + HEAD_W - 1, hy + 3, 1, 5, p.hair);
    }
    if (a.accessory === 'glasses') {
      // 테(윗선) + 밝은 알 + 가운데 다리, 눈은 알 위에
      for (const ex of [hx + 2, hx + 7]) {
        g.rect(ex - 1, hy + 4, 3, 1, p.line);
        g.rect(ex - 1, hy + 5, 3, 2, LENS);
      }
      g.rect(hx + 4, hy + 5, 2, 1, p.line);
    }
    // 눈
    g.rect(hx + 2, hy + 5, 1, 2, EYE);
    g.rect(hx + 7, hy + 5, 1, 2, EYE);
  } else {
    // 왼쪽을 본다: 얼굴은 왼쪽, 뒤통수(오른쪽)는 머리카락
    const top = a.hairStyle === 'buzz' ? 2 : 3;
    headShape(hair, 0, top - 1);
    const backTo = a.hairStyle === 'bob' ? HEAD_H : a.hairStyle === 'long' ? HEAD_H : HEAD_H - 2;
    g.rect(hx + 5, hy + top, 5, backTo - top, hair);
    if (a.hairStyle !== 'buzz') {
      g.rect(hx, hy + 3, 2, 1, hair);
    }
    if (a.accessory === 'glasses') {
      // 옆모습: 테 윗선 + 알 + 귀로 가는 다리
      g.rect(hx, hy + 4, 3, 1, p.line);
      g.rect(hx, hy + 5, 2, 2, LENS);
      g.rect(hx + 2, hy + 5, 3, 1, p.line);
    }
    g.rect(hx + 1, hy + 5, 1, 2, EYE);
  }

  if (hood) {
    // 이마 위 후드 테
    g.rect(hx, hy, HEAD_W, 1, p.outfitDark);
  }
}

/**
 * RGBA 픽셀 배열에 1px 외곽선: 투명한 칸 중 상하좌우에 불투명 칸이 있으면 color로 채운다.
 * (x, y, w, h) 영역만 처리하고 영역 밖은 보지 않는다 (프레임끼리 번지지 않게).
 */
export function outlinePixels(
  data: Uint8ClampedArray,
  stride: number,
  area: { x: number; y: number; w: number; h: number },
  color: number,
): void {
  const alphaAt = (x: number, y: number) =>
    x < area.x || y < area.y || x >= area.x + area.w || y >= area.y + area.h ? 0 : data[(y * stride + x) * 4 + 3]!;
  const targets: number[] = [];
  for (let y = area.y; y < area.y + area.h; y++) {
    for (let x = area.x; x < area.x + area.w; x++) {
      if (alphaAt(x, y) !== 0) continue;
      if (alphaAt(x - 1, y) || alphaAt(x + 1, y) || alphaAt(x, y - 1) || alphaAt(x, y + 1)) {
        targets.push((y * stride + x) * 4);
      }
    }
  }
  for (const i of targets) {
    data[i] = (color >> 16) & 0xff;
    data[i + 1] = (color >> 8) & 0xff;
    data[i + 2] = color & 0xff;
    data[i + 3] = 255;
  }
}
