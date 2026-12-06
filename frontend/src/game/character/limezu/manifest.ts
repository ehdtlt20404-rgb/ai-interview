import raw from './manifest.json';

/**
 * LimeZu 캐릭터 부품 목록 (scripts/copy-limezu-parts.mjs가 만든다). 이미지는 public/assets/limezu/characters/{file}.
 * 시트: 16×32 프레임, 24열 × 3행 (0행 정지, 1행 idle, 2행 walk — docs/assets-limezu.md)
 */
export const LZ_PARTS = ['body', 'eyes', 'outfit', 'hair', 'accessory'] as const;
export type LzPart = (typeof LZ_PARTS)[number];

export interface LzPartEntry {
  part: LzPart;
  id: string;
  /** characters 폴더 기준 경로 (예: body/body-01.png) */
  file: string;
  label: string;
  tags: string[];
  /** 앞모습 대표색 (#RRGGBB, 의상은 상의). v1 변환·폴백에서 가까운 색을 찾을 때 */
  color: string | null;
}

export const LZ_MANIFEST = raw as { source: string; frame: { width: number; height: number; columns: number; rows: number }; parts: LzPartEntry[] };

export const LZ_BASE_URL = '/assets/limezu/characters/';

const byPart = (part: LzPart) => LZ_MANIFEST.parts.filter((p) => p.part === part);

export const LZ_BODIES = byPart('body');
export const LZ_EYES = byPart('eyes');
export const LZ_HAIRS = byPart('hair');
export const LZ_OUTFITS = byPart('outfit');
export const LZ_ACCESSORIES = byPart('accessory');

const byId = new Map(LZ_MANIFEST.parts.map((p) => [p.id, p]));

export function lzPart(id: string): LzPartEntry | undefined {
  return byId.get(id);
}

/** 그 부위의 manifest id인지 */
export function isLzId(part: LzPart, id: unknown): id is string {
  return typeof id === 'string' && byId.get(id)?.part === part;
}

export function lzUrl(entry: LzPartEntry): string {
  return LZ_BASE_URL + entry.file;
}

/** Phaser 텍스처 키 (부품 이미지 1장) */
export function lzPartTextureKey(id: string): string {
  return `lz-part-${id}`;
}
