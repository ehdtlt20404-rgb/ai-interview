import type { CompanyTier } from '../../api/types';
import type { TileRect } from './world';

/** 회사 규모별 표시 정보 (면접실 간판 색, 회사명을 모를 때의 이름) */
export interface TierInfo {
  tier: CompanyTier;
  label: string;
  /** 0xRRGGBB */
  color: number;
  /** 꼬리질문 강도 안내 */
  hint: string;
  /** 꼬리질문 정책 문구 (백엔드 interview.follow-up.policy와 같은 내용) */
  followUp: string;
}

export const TIER_INFO: Record<CompanyTier, TierInfo> = {
  STARTUP: { tier: 'STARTUP', label: '스타트업', color: 0xf59e0b, hint: '꼬리질문 보통', followUp: '꼬리질문 최대 2개 · 얕은 답변까지 한 번 더 확인' },
  SME: { tier: 'SME', label: '중소기업', color: 0x10b981, hint: '기초·포트폴리오 위주', followUp: '꼬리질문 최대 1개 · 기초가 부족한 답변만 확인' },
  SI: { tier: 'SI', label: 'SI/SM', color: 0x6366f1, hint: '프로세스·경험 위주', followUp: '꼬리질문 최대 1개 · 기초가 부족한 답변만 확인' },
  MID: { tier: 'MID', label: '중견기업', color: 0x3b82f6, hint: '꼬리질문 많음', followUp: '질문마다 꼬리질문 가능 · 대부분의 답변을 깊게 확인' },
  LARGE: { tier: 'LARGE', label: '대기업', color: 0xef4444, hint: '꼬리질문 매우 많음', followUp: '질문마다 꼬리질문 가능 · 원리와 트레이드오프까지 확인' },
};

export function tierInfo(tier: string | null | undefined): TierInfo | null {
  return tier && tier in TIER_INFO ? TIER_INFO[tier as CompanyTier] : null;
}

/** 간판·배지용 짧은 규모 이름 */
export const TIER_SHORT: Record<CompanyTier, string> = {
  STARTUP: '스타트업',
  SME: '중소',
  SI: 'SI',
  MID: '중견',
  LARGE: '대기업',
};

/** 규모 배지 색 토큰 (tokens.css) */
export const TIER_TOKEN: Record<CompanyTier, string> = {
  STARTUP: '--tier-startup',
  SME: '--tier-sme',
  SI: '--tier-si',
  MID: '--tier-mid',
  LARGE: '--tier-large',
};

/** 합격 기준 총점 (백엔드 interview.pass-score 기본값) */
export const PASS_SCORE = 70;

/** 건물 크기(타일): 규모가 클수록 크다 */
export const BUILDING_SIZE: Record<CompanyTier, { w: number; h: number }> = {
  STARTUP: { w: 4, h: 4 },
  SME: { w: 5, h: 4 },
  SI: { w: 5, h: 5 },
  MID: { w: 6, h: 6 },
  LARGE: { w: 9, h: 8 },
};

/** 마을 건물 1채: 위치(타일)와 회사 id만. 회사명·공고는 /api/companies에서 받는다 */
export interface BuildingConfig extends TileRect {
  companyId: string;
  tier: CompanyTier;
}
