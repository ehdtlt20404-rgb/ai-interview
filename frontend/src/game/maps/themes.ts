import type { CompanyDomain } from '../../api/types';

/**
 * 건물 테마 (외벽·지붕·창). 분야마다 하나씩, 동네(같은 분야 회사 무리)가 한눈에 구분되게
 * - modern: 회색 지붕·회색 창 (데이터·AI, 인프라, 보안)
 * - cafe: 차양·크림 창 (프론트, 모바일, QA)
 * - garden: 황토 지붕 (게임)
 * - factory: 공장형 외벽 (임베디드, 데이터 엔지니어링 — 파이프라인 "공장")
 * - classic: 규모별 기본 (웹 백엔드)
 * 같은 테마를 쓰는 분야는 미니맵 색으로 구분한다
 */
export type BuildingTheme = 'modern' | 'cafe' | 'garden' | 'factory' | 'classic';

/** 분야별 건물 테마·미니맵 색 */
export const DOMAIN_THEME: Record<CompanyDomain, { theme: BuildingTheme; color: number }> = {
  WEB_BACKEND: { theme: 'classic', color: 0x60a5fa },
  WEB_FRONTEND: { theme: 'cafe', color: 0xf472b6 },
  DATA_AI: { theme: 'modern', color: 0xa78bfa },
  EMBEDDED: { theme: 'factory', color: 0xfb923c },
  GAME: { theme: 'garden', color: 0xf87171 },
  MOBILE: { theme: 'cafe', color: 0x34d399 },
  INFRA: { theme: 'modern', color: 0x94a3b8 },
  SECURITY: { theme: 'modern', color: 0x22d3ee },
  QA: { theme: 'cafe', color: 0xfacc15 },
  DATA_ENG: { theme: 'factory', color: 0x2dd4bf },
};
