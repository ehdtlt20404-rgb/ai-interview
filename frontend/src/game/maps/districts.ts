import { COMPANY_DOMAIN_LABEL, type CompanyDomain } from '../../api/types';
import { DISTRICT_H, DISTRICT_W, TILE, districtOrigin, type TileRect } from '../config/world';

/** 지구: 7개 분야 + 스타트업·SI 거리 + 가운데 광장 */
export type DistrictKey = CompanyDomain | 'STARTUP_SI' | 'PLAZA';

/**
 * 지구 테마 (바닥·소품·건물 외벽)
 * - modern: 회색 타일 바닥, 가로등 많이 (데이터·AI, 인프라)
 * - cafe: 베이지 광장, 차양·벤치·화분 (프론트, 모바일)
 * - garden: 잔디, 꽃·주황 나무 (게임)
 * - factory: 아스팔트 마당, 공장형 외벽·라바콘·바리케이드 (임베디드)
 * - classic: 보도, 나무·벤치 (웹 백엔드)
 * - street: 상점가 (스타트업·SI)
 * - plaza: 스폰 광장
 */
export type DistrictTheme = 'modern' | 'cafe' | 'garden' | 'factory' | 'classic' | 'street' | 'plaza';

/** 지구 입구가 있는 쪽 (가운데 광장을 향한다) */
export type Side = 'top' | 'bottom' | 'left' | 'right';

export interface DistrictSpec {
  key: DistrictKey;
  /** 배너·입구 표지판 이름 */
  label: string;
  col: number;
  row: number;
  theme: DistrictTheme;
  /** 입구 방향 (광장은 null: 사방이 열려 있다) */
  entrance: Side | null;
  /** 미니맵 구역 색 0xRRGGBB */
  color: number;
}

export interface District extends DistrictSpec {
  /** 구역 사각형(타일) */
  rect: TileRect;
}

const SPECS: readonly DistrictSpec[] = [
  { key: 'WEB_BACKEND', label: COMPANY_DOMAIN_LABEL.WEB_BACKEND, col: 0, row: 0, theme: 'classic', entrance: 'bottom', color: 0x60a5fa },
  { key: 'DATA_AI', label: COMPANY_DOMAIN_LABEL.DATA_AI, col: 1, row: 0, theme: 'modern', entrance: 'bottom', color: 0xa78bfa },
  { key: 'INFRA', label: COMPANY_DOMAIN_LABEL.INFRA, col: 2, row: 0, theme: 'modern', entrance: 'bottom', color: 0x94a3b8 },
  { key: 'WEB_FRONTEND', label: COMPANY_DOMAIN_LABEL.WEB_FRONTEND, col: 0, row: 1, theme: 'cafe', entrance: 'right', color: 0xf472b6 },
  { key: 'PLAZA', label: '중앙 광장', col: 1, row: 1, theme: 'plaza', entrance: null, color: 0xfde68a },
  { key: 'EMBEDDED', label: COMPANY_DOMAIN_LABEL.EMBEDDED, col: 2, row: 1, theme: 'factory', entrance: 'left', color: 0xfb923c },
  { key: 'MOBILE', label: COMPANY_DOMAIN_LABEL.MOBILE, col: 0, row: 2, theme: 'cafe', entrance: 'top', color: 0x34d399 },
  { key: 'STARTUP_SI', label: '스타트업·SI 거리', col: 1, row: 2, theme: 'street', entrance: 'top', color: 0xfacc15 },
  { key: 'GAME', label: COMPANY_DOMAIN_LABEL.GAME, col: 2, row: 2, theme: 'garden', entrance: 'top', color: 0xf87171 },
];

export const DISTRICTS: readonly District[] = SPECS.map((s) => {
  const o = districtOrigin(s.col, s.row);
  return { ...s, rect: { tileX: o.x, tileY: o.y, widthTiles: DISTRICT_W, heightTiles: DISTRICT_H } };
});

export function districtByKey(key: DistrictKey): District {
  return DISTRICTS.find((d) => d.key === key)!;
}

/** 지구 이름 (배너용): 분야 지구는 "웹 백엔드 지구", 나머지는 이름 그대로 */
export function districtTitle(d: DistrictSpec): string {
  return d.key === 'PLAZA' || d.key === 'STARTUP_SI' ? d.label : `${d.label} 지구`;
}

/** 월드 좌표(px)가 속한 지구. 대로·맵 가장자리면 null */
export function findDistrictAt(x: number, y: number): District | null {
  const tx = Math.floor(x / TILE);
  const ty = Math.floor(y / TILE);
  return (
    DISTRICTS.find(
      (d) =>
        tx >= d.rect.tileX &&
        tx < d.rect.tileX + d.rect.widthTiles &&
        ty >= d.rect.tileY &&
        ty < d.rect.tileY + d.rect.heightTiles,
    ) ?? null
  );
}
