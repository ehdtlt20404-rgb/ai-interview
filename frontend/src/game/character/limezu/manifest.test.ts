import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { LZ_ACCESSORIES, LZ_BODIES, LZ_EYES, LZ_HAIRS, LZ_MANIFEST, LZ_OUTFITS, isLzId } from './manifest';

const DIR = path.resolve(__dirname, '../../../../public/assets/limezu/characters');
const MAX_BYTES = 5 * 1024 * 1024;

function pngSize(file: string): { w: number; h: number } {
  const b = fs.readFileSync(file);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
}

function filesUnder(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? filesUnder(path.join(dir, e.name)) : [path.join(dir, e.name)]));
}

describe('LimeZu manifest', () => {
  it('manifestFilesAllExist', () => {
    expect(LZ_MANIFEST.parts.length).toBeGreaterThan(0);
    for (const p of LZ_MANIFEST.parts) {
      const file = path.join(DIR, p.file);
      expect(fs.existsSync(file), p.file).toBe(true);
      // 잘라낸 시트: 16×32 프레임 24열 × 3행
      expect(pngSize(file), p.file).toEqual({ w: 16 * 24, h: 32 * 3 });
      expect(p.file.startsWith(`${p.part}/`), p.file).toBe(true);
      expect(p.label.length, p.id).toBeGreaterThan(0);
    }
    // 폴더에 manifest에 없는 파일이 없다
    const listed = new Set(LZ_MANIFEST.parts.map((p) => path.join(DIR, p.file)));
    expect(filesUnder(DIR).filter((f) => !listed.has(f))).toEqual([]);
    // id 중복 없음
    expect(new Set(LZ_MANIFEST.parts.map((p) => p.id)).size).toBe(LZ_MANIFEST.parts.length);
  });

  it('copiedAssetsUnderFiveMegabytes', () => {
    const bytes = filesUnder(DIR).reduce((sum, f) => sum + fs.statSync(f).size, 0);
    expect(bytes).toBeGreaterThan(0);
    expect(bytes).toBeLessThanOrEqual(MAX_BYTES);
  });

  it('selectionCountsMatchSpec', () => {
    expect(LZ_BODIES).toHaveLength(9);
    expect(LZ_EYES).toHaveLength(6);
    expect(LZ_HAIRS).toHaveLength(24);
    expect(LZ_OUTFITS).toHaveLength(30);
    expect(LZ_ACCESSORIES).toHaveLength(12);
    const tagged = (tag: string) => LZ_OUTFITS.filter((o) => o.tags.includes(tag)).length;
    expect(tagged('hoodie')).toBe(5);
    expect(tagged('formal')).toBe(10);
    expect(LZ_OUTFITS.filter((o) => !o.tags.includes('formal') && !o.tags.includes('hoodie'))).toHaveLength(15);
    expect(LZ_ACCESSORIES.some((a) => a.tags.includes('glasses'))).toBe(true);
    expect(isLzId('body', 'body-01')).toBe(true);
    expect(isLzId('hair', 'body-01')).toBe(false);
    expect(isLzId('body', 42)).toBe(false);
  });
});
