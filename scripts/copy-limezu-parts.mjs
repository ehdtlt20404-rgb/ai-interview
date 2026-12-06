#!/usr/bin/env node
/**
 * LimeZu Modern Interiors 캐릭터 부품 선별 복사 (6-B). 결과(PNG·manifest.json)를 커밋하고, 원본(assets-src/)은 커밋하지 않는다.
 *
 *   node scripts/copy-limezu-parts.mjs
 *
 * 입력: assets-src/limezu-interiors/2_Characters/Character_Generator/{Bodies,Eyes,Hairstyles,Outfits,Accessories}/16x16/
 * 출력: frontend/public/assets/limezu/characters/{body,eyes,hair,outfit,accessory}/*.png
 *       frontend/src/game/character/limezu/manifest.json (번들에 포함: 외형 id 검증·마이그레이션이 동기로 쓴다. file은 위 폴더 기준 경로)
 *
 * - 시트에서 행 0~2(정지·idle·walk), 열 0~23만 잘라 384×96으로 저장 (docs/assets-limezu.md "프레임 격자")
 * - 선별 목록은 아래 표가 기준. 같은 입력이면 항상 같은 결과 (PNG는 필터 0 + zlib 기본 압축)
 * - 총 용량 5MB 이하를 확인하고, 넘으면 실패한다
 * - 외부 의존성 없이 node 내장 zlib으로 PNG를 읽고 쓴다
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'assets-src/limezu-interiors/2_Characters/Character_Generator');
const OUT = path.join(ROOT, 'frontend/public/assets/limezu/characters');
const MANIFEST = path.join(ROOT, 'frontend/src/game/character/limezu/manifest.json');
const MAX_BYTES = 5 * 1024 * 1024;

/** 잘라 쓰는 범위: 16×32 프레임 24열 × 3행 */
const FRAME_W = 16;
const FRAME_H = 32;
const COLS = 24;
const ROWS = 3;

const HAIR_COLOR = { '01': '주황 갈색', '02': '밝은 갈색', '03': '갈색', '04': '진한 갈색', '05': '회색', '06': '애쉬', '07': '남색' };

// ===== 선별 표 =====
const BODIES = [
  ['01', '갈색 피부', ['realistic']],
  ['02', '밝은 피부', ['realistic']],
  ['03', '살구빛 피부', ['realistic']],
  ['04', '구릿빛 피부', ['realistic']],
  ['05', '올리브 피부', ['fantasy']],
  ['06', '회백 피부', ['fantasy']],
  ['07', '주황빛 피부', ['realistic']],
  ['08', '분홍 피부', ['fantasy']],
  ['09', '하늘색 피부', ['fantasy']],
];

const EYES = ['01', '02', '03', '04', '05', '06'];

/** [스타일, 색, 이름, 태그] */
const HAIRS = [
  ['01', '04', '짧은 머리', ['short']],
  ['02', '03', '옆으로 넘긴 짧은 머리', ['short']],
  ['03', '04', '뾰족 머리', ['short']],
  ['04', '04', '단발', ['long']],
  ['04', '02', '단발', ['long']],
  ['05', '03', '곱슬 머리', ['short']],
  ['08', '04', '부스스한 중간 머리', ['short']],
  ['09', '04', '옆가르마 긴 머리', ['long']],
  ['09', '01', '옆가르마 긴 머리', ['long']],
  ['10', '03', '바가지 머리', ['short']],
  ['11', '04', '올림 머리', ['tied']],
  ['11', '02', '올림 머리', ['tied']],
  ['12', '07', '단정한 짧은 머리', ['short']],
  ['15', '04', '긴 머리', ['long']],
  ['15', '03', '긴 머리', ['long']],
  ['17', '04', '앞머리 올린 머리', ['short']],
  ['18', '04', '보브 단발', ['long']],
  ['19', '03', '헝클어진 짧은 머리', ['short']],
  ['20', '04', '까까 머리', ['crop', 'short']],
  ['20', '05', '까까 머리', ['crop', 'short']],
  ['21', '04', '양갈래 묶음', ['tied']],
  ['23', '02', '가르마 단발', ['long']],
  ['25', '04', '옆가르마 짧은 머리', ['short']],
  ['26', '06', '포마드 머리', ['short']],
];

/** [스타일, 색, 이름, 태그] — 캐주얼 15 / 정장·셔츠·넥타이 10 / 후드 5 */
const OUTFITS = [
  ['01', '01', '티셔츠', ['casual']],
  ['01', '03', '티셔츠', ['casual']],
  ['02', '01', '오픈 재킷', ['casual']],
  ['03', '01', '캐주얼 재킷', ['casual']],
  ['04', '01', '티셔츠', ['casual']],
  ['07', '01', '재킷과 티셔츠', ['casual']],
  ['10', '01', '무지 티셔츠', ['casual']],
  ['11', '01', '파스텔 티셔츠', ['casual']],
  ['13', '01', '멜빵 바지', ['casual']],
  ['14', '01', '니트', ['casual']],
  ['19', '01', '저지', ['casual']],
  ['24', '01', '꽃무늬 셔츠', ['casual']],
  ['29', '01', '벨트 셔츠', ['casual']],
  ['32', '01', '줄무늬 티셔츠', ['casual']],
  ['33', '01', '원피스', ['casual']],
  ['05', '01', '정장', ['formal', 'suit']],
  ['05', '02', '정장', ['formal', 'suit']],
  ['06', '01', '정장과 넥타이', ['formal', 'suit', 'tie']],
  ['06', '02', '정장과 넥타이', ['formal', 'suit', 'tie']],
  ['12', '01', '흰 셔츠', ['formal', 'shirt']],
  ['17', '01', '카라 셔츠', ['formal', 'shirt']],
  ['18', '01', '블레이저', ['formal', 'suit']],
  ['22', '01', '조끼와 넥타이', ['formal', 'tie']],
  ['27', '01', '검정 정장', ['formal', 'suit']],
  ['28', '01', '셔츠와 넥타이', ['formal', 'shirt', 'tie']],
  ['20', '01', '집업 후드', ['casual', 'hoodie']],
  ['20', '02', '집업 후드', ['casual', 'hoodie']],
  ['21', '01', '후드 티', ['casual', 'hoodie']],
  ['21', '02', '후드 티', ['casual', 'hoodie']],
  ['25', '01', '트랙 후드', ['casual', 'hoodie']],
];

/** [파일 이름(번호_이름_색), id, 이름, 태그] */
const ACCESSORIES = [
  ['15_Glasses_01', 'glasses-01', '안경', ['glasses', 'face']],
  ['15_Glasses_02', 'glasses-02', '안경', ['glasses', 'face']],
  ['15_Glasses_03', 'glasses-03', '안경', ['glasses', 'face']],
  ['04_Snapback_01', 'snapback-01', '스냅백', ['hat']],
  ['04_Snapback_02', 'snapback-02', '스냅백', ['hat']],
  ['11_Beanie_01', 'beanie-01', '비니', ['hat']],
  ['11_Beanie_02', 'beanie-02', '비니', ['hat']],
  ['12_Mustache_01', 'mustache-01', '콧수염', ['face']],
  ['13_Beard_01', 'beard-01', '턱수염', ['face']],
  ['17_Medical_Mask_01', 'mask-01', '마스크', ['face']],
  ['03_Backpack_01', 'backpack-01', '백팩', ['back']],
  ['03_Backpack_02', 'backpack-02', '백팩', ['back']],
];

// ===== PNG 읽기·쓰기 (8bit, 비인터레이스) =====
function decodePng(file) {
  const b = fs.readFileSync(file);
  let p = 8;
  let w = 0, h = 0, depth = 0, ctype = 0, pal = null, trns = null;
  const idat = [];
  while (p < b.length) {
    const len = b.readUInt32BE(p);
    const type = b.toString('ascii', p + 4, p + 8);
    const d = b.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') {
      w = d.readUInt32BE(0); h = d.readUInt32BE(4); depth = d[8]; ctype = d[9];
      if (d[12]) throw new Error(`${file}: interlaced PNG not supported`);
    } else if (type === 'PLTE') pal = d;
    else if (type === 'tRNS') trns = d;
    else if (type === 'IDAT') idat.push(d);
    p += 12 + len;
  }
  const ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[ctype];
  if (!ch) throw new Error(`${file}: color type ${ctype}`);
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const bpp = Math.max(1, (ch * depth) / 8);
  const stride = Math.ceil((w * ch * depth) / 8);
  const out = Buffer.alloc(w * h * 4);
  let prev = Buffer.alloc(stride);
  let q = 0;
  for (let y = 0; y < h; y++) {
    const filter = raw[q++];
    const line = Buffer.from(raw.subarray(q, q + stride));
    q += stride;
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? line[i - bpp] : 0, up = prev[i], c = i >= bpp ? prev[i - bpp] : 0;
      let v = line[i];
      if (filter === 1) v += a;
      else if (filter === 2) v += up;
      else if (filter === 3) v += (a + up) >> 1;
      else if (filter === 4) {
        const pp = a + up - c, pa = Math.abs(pp - a), pb = Math.abs(pp - up), pc = Math.abs(pp - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? up : c;
      }
      line[i] = v & 255;
    }
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      let r, g, bl, al = 255;
      if (ctype === 6) { r = line[x * 4]; g = line[x * 4 + 1]; bl = line[x * 4 + 2]; al = line[x * 4 + 3]; }
      else if (ctype === 2) { r = line[x * 3]; g = line[x * 3 + 1]; bl = line[x * 3 + 2]; }
      else if (ctype === 3) {
        let idx;
        if (depth === 8) idx = line[x];
        else { const per = 8 / depth; idx = (line[Math.floor(x / per)] >> (8 - depth * ((x % per) + 1))) & ((1 << depth) - 1); }
        r = pal[idx * 3]; g = pal[idx * 3 + 1]; bl = pal[idx * 3 + 2]; al = trns && idx < trns.length ? trns[idx] : 255;
      } else if (ctype === 0) { r = g = bl = line[x]; }
      else { r = g = bl = line[x * 2]; al = line[x * 2 + 1]; }
      out[o] = r; out[o + 1] = g; out[o + 2] = bl; out[o + 3] = al;
    }
    prev = line;
  }
  return { w, h, data: out };
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = ~0;
  for (const x of buf) c = CRC_TABLE[(c ^ x) & 255] ^ (c >>> 8);
  return ~c >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function encodePng({ w, h, data }) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) data.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/**
 * 부품 대표색: 앞모습 정지 프레임(0행 3열)의 불투명 픽셀 중 가장 많은 색 (어두운 외곽선 제외).
 * v1 외형(피부·헤어·옷 색) → v2 변환과 코드 생성 폴백이 가까운 색을 찾을 때 쓴다
 */
function dominantColor(img, part) {
  const counts = new Map();
  // 의상은 상의(몸통 y 20~25)만 본다: 바지 색이 대표색이 되지 않게
  const [y0, y1] = part === 'outfit' ? [20, 26] : [0, FRAME_H];
  for (let y = y0; y < y1; y++) {
    for (let x = 3 * FRAME_W; x < 4 * FRAME_W; x++) {
      const o = (y * img.w + x) * 4;
      if (img.data[o + 3] < 200) continue;
      const [r, g, b] = [img.data[o], img.data[o + 1], img.data[o + 2]];
      if (0.299 * r + 0.587 * g + 0.114 * b < 45) continue;
      const hex = '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();
      counts.set(hex, (counts.get(hex) ?? 0) + 1);
    }
  }
  let best = null;
  for (const [hex, n] of counts) if (!best || n > best[1] || (n === best[1] && hex < best[0])) best = [hex, n];
  return best ? best[0] : null;
}

/** 행 0~2, 열 0~23만 잘라낸다 */
function cropFrames(img) {
  const w = COLS * FRAME_W, h = ROWS * FRAME_H;
  if (img.w < w || img.h < h) throw new Error(`sheet too small ${img.w}x${img.h}`);
  const data = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) img.data.copy(data, y * w * 4, y * img.w * 4, y * img.w * 4 + w * 4);
  return { w, h, data };
}

// ===== 실행 =====
const entries = [];
const add = (part, id, srcRel, label, tags) => entries.push({ part, id, src: path.join(SRC, srcRel), file: `${part}/${id}.png`, label, tags });

for (const [n, label, tags] of BODIES) add('body', `body-${n}`, `Bodies/16x16/Body_${n}.png`, label, tags);
EYES.forEach((n, i) => add('eyes', `eyes-${n}`, `Eyes/16x16/Eyes_${n}.png`, `눈 ${i + 1}`, []));
for (const [s, c, name, tags] of HAIRS) add('hair', `hair-${s}-${c}`, `Hairstyles/16x16/Hairstyle_${s}_${c}.png`, `${name} (${HAIR_COLOR[c]})`, tags);
const outfitCount = {};
for (const [s, c, name, tags] of OUTFITS) {
  outfitCount[name] = (outfitCount[name] ?? 0) + 1;
  const same = OUTFITS.filter((o) => o[2] === name).length;
  add('outfit', `outfit-${s}-${c}`, `Outfits/16x16/Outfit_${s}_${c}.png`, same > 1 ? `${name} ${outfitCount[name]}` : name, tags);
}
const accCount = {};
for (const [srcName, id, name, tags] of ACCESSORIES) {
  accCount[name] = (accCount[name] ?? 0) + 1;
  const same = ACCESSORIES.filter((a) => a[2] === name).length;
  add('accessory', id, `Accessories/16x16/Accessory_${srcName}.png`, same > 1 ? `${name} ${accCount[name]}` : name, tags);
}

const ids = new Set();
for (const e of entries) {
  if (ids.has(e.id)) throw new Error(`duplicate id ${e.id}`);
  ids.add(e.id);
  if (!fs.existsSync(e.src)) throw new Error(`missing source ${path.relative(ROOT, e.src)}`);
}

// 이전 결과 정리 (출력 폴더 자체는 두고 부품 폴더·예전 manifest만 지운다: Windows에서 열려 있는 폴더 삭제 실패 방지)
for (const part of ['body', 'eyes', 'hair', 'outfit', 'accessory']) fs.rmSync(path.join(OUT, part), { recursive: true, force: true });
fs.rmSync(path.join(OUT, 'manifest.json'), { force: true });
let bytes = 0;
for (const e of entries) {
  const cropped = cropFrames(decodePng(e.src));
  e.color = dominantColor(cropped, e.part);
  const png = encodePng(cropped);
  const dest = path.join(OUT, e.file);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, png);
  bytes += png.length;
}

const manifest = {
  source: 'Modern Interiors by LimeZu (limezu.itch.io) — 재배포 금지, 크레딧 필수',
  frame: { width: FRAME_W, height: FRAME_H, columns: COLS, rows: ROWS },
  parts: entries.map(({ part, id, file, label, tags, color }) => ({ part, id, file, label, tags, color })),
};
const manifestText = JSON.stringify(manifest, null, 2) + '\n';
fs.mkdirSync(path.dirname(MANIFEST), { recursive: true });
fs.writeFileSync(MANIFEST, manifestText);
bytes += Buffer.byteLength(manifestText);

if (bytes > MAX_BYTES) throw new Error(`total ${bytes} bytes > 5MB`);
const counts = Object.entries(entries.reduce((m, e) => ({ ...m, [e.part]: (m[e.part] ?? 0) + 1 }), {}))
  .map(([k, v]) => `${k}:${v}`)
  .join(' ');
console.log(`[ASSET] limezu parts=${entries.length} bytes=${bytes} (${counts})`);
