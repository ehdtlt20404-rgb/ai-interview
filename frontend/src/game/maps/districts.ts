import type { CompanyDomain } from '../../api/types';
import { TILE, type TileRect } from '../config/world';

/** 지구 id (지역 마을 안에서 유일): plaza, park, 회사 블록은 b0, b1 … */
export type DistrictKey = string;

/** 지구 종류: 중앙 광장(스폰·버스 정류장) / 공원(회사 없음, 호수·벤치) / 회사 블록 */
export type DistrictKind = 'plaza' | 'park' | 'company';

/**
 * 지구 테마 (바닥·소품·건물 외벽)
 * - modern: 회색 타일 바닥, 가로등 많이 (데이터·AI, 인프라)
 * - cafe: 베이지 광장, 차양·벤치·화분 (프론트, 모바일)
 * - garden: 잔디, 꽃·주황 나무 (게임)
 * - factory: 아스팔트 마당, 공장형 외벽·라바콘·바리케이드·주차장 (임베디드)
 * - classic: 보도, 나무·벤치 (웹 백엔드)
 * - plaza: 스폰 광장 / park: 잔디 공원 (호수)
 */
export type DistrictTheme = 'modern' | 'cafe' | 'garden' | 'factory' | 'classic' | 'plaza' | 'park';

/** 지구 입구가 있는 쪽 (가운데 광장을 향한다) */
export type Side = 'top' | 'bottom' | 'left' | 'right';

export interface DistrictSpec {
  key: DistrictKey;
  kind: DistrictKind;
  /** 회사 블록의 분야 (광장·공원은 null) */
  domain: CompanyDomain | null;
  /** 배너·입구 간판 이름 (예: "게임 1지구", "중앙 광장") */
  label: string;
  col: number;
  row: number;
  theme: DistrictTheme;
  /** 입구 방향 (광장·공원은 null: 사방이 열려 있다) */
  entrance: Side | null;
  /** 미니맵 구역 색 0xRRGGBB */
  color: number;
}

export interface District extends DistrictSpec {
  /** 구역 사각형(타일) */
  rect: TileRect;
}

/** 분야별 지구 테마·미니맵 색 */
export const DOMAIN_THEME: Record<CompanyDomain, { theme: DistrictTheme; color: number }> = {
  WEB_BACKEND: { theme: 'classic', color: 0x60a5fa },
  WEB_FRONTEND: { theme: 'cafe', color: 0xf472b6 },
  DATA_AI: { theme: 'modern', color: 0xa78bfa },
  EMBEDDED: { theme: 'factory', color: 0xfb923c },
  GAME: { theme: 'garden', color: 0xf87171 },
  MOBILE: { theme: 'cafe', color: 0x34d399 },
  INFRA: { theme: 'modern', color: 0x94a3b8 },
};
export const PLAZA_COLOR = 0xfde68a;
export const PARK_COLOR = 0x4ade80;

/** 지구 이름 (배너용) */
export function districtTitle(d: Pick<DistrictSpec, 'label'>): string {
  return d.label;
}

/** 월드 좌표(px)가 속한 지구. 대로·맵 가장자리면 null */
export function findDistrictAt(districts: readonly District[], x: number, y: number): District | null {
  const tx = Math.floor(x / TILE);
  const ty = Math.floor(y / TILE);
  return (
    districts.find(
      (d) =>
        tx >= d.rect.tileX &&
        tx < d.rect.tileX + d.rect.widthTiles &&
        ty >= d.rect.tileY &&
        ty < d.rect.tileY + d.rect.heightTiles,
    ) ?? null
  );
}
