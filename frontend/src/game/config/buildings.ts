import type { CompanyTier } from '../../api/types';

export interface BuildingConfig {
  tier: CompanyTier;
  /** 건물 표시명 (말풍선 {회사명}) */
  label: string;
  /** 왼쪽 위 타일 좌표 */
  tileX: number;
  tileY: number;
  widthTiles: number;
  heightTiles: number;
  /** 0xRRGGBB */
  color: number;
  /** 말풍선 부가설명 */
  hint: string;
}

/**
 * 건물 5개 (타일 좌표, 1타일 = 48px). 문은 맨 아랫줄 가운데(짝수 폭이면 가운데 오른쪽) 1타일, 문 앞은 인도.
 * 배치: 아래 STARTUP·SME·SI(가운데 블록) → 위 MID(왼쪽 위 블록) → 맨 위 가운데 LARGE(앞 광장) — 갈수록 큰 회사
 */
export const BUILDINGS: readonly BuildingConfig[] = [
  { tier: 'STARTUP', label: '스타트업', tileX: 3, tileY: 16, widthTiles: 4, heightTiles: 4, color: 0xf59e0b, hint: '꼬리질문 보통' },
  { tier: 'SME', label: '중소기업', tileX: 13, tileY: 16, widthTiles: 5, heightTiles: 4, color: 0x10b981, hint: '기초·포트폴리오 위주' },
  { tier: 'SI', label: 'SI/SM', tileX: 22, tileY: 15, widthTiles: 5, heightTiles: 5, color: 0x6366f1, hint: '프로세스·경험 위주' },
  { tier: 'MID', label: '중견기업', tileX: 2, tileY: 5, widthTiles: 6, heightTiles: 6, color: 0x3b82f6, hint: '꼬리질문 많음' },
  { tier: 'LARGE', label: '대기업', tileX: 16, tileY: 1, widthTiles: 8, heightTiles: 8, color: 0xef4444, hint: '꼬리질문 매우 많음' },
];

export function findBuilding(tier: string | null | undefined): BuildingConfig | null {
  return BUILDINGS.find((b) => b.tier === tier) ?? null;
}
