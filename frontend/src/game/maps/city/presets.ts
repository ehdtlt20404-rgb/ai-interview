/**
 * 지역 프리셋: 지형(외곽·강·호수·언덕)과 도로·필지 성격. 같은 프리셋 + 같은 시드 → 같은 마을
 */

/** 막히는 지형 (맵 밖) */
export type BlockingTerrain = 'water' | 'forest' | 'hill';

/** 맵 한 변에서 들어오는 지형 띠: 깊이 min~max칸(노이즈), 물이면 안쪽에 해변 beach칸 */
export interface TerrainSide {
  kind: BlockingTerrain;
  min: number;
  max: number;
  beach?: number;
}

/** 맵을 가로지르는 하천: 세로 위치(0~1)·폭·굽이 진폭. 다리는 세로 도로 bridges개만 건넌다 */
export interface RiverSpec {
  at: number;
  width: number;
  meander: number;
  bridges: number;
}

/** 지형 덩어리 (호수·언덕·숲): 가운데(0~1)와 반지름(칸), 노이즈로 울퉁불퉁 */
export interface BlobSpec {
  kind: BlockingTerrain;
  cx: number;
  cy: number;
  rx: number;
  ry: number;
}

/** 대로(4차선): 축과 위치(0~1, 가운데 0.42~0.58은 피한다) */
export interface ArterialSpec {
  axis: 'vertical' | 'horizontal';
  at: number;
}

export type LotFill = 'filler' | 'park' | 'parking';

export interface RegionPreset {
  /** 설명 (테스트·로그) */
  label: string;
  sides: { top: TerrainSide; bottom: TerrainSide; left: TerrainSide; right: TerrainSide };
  river?: RiverSpec;
  blobs?: readonly BlobSpec[];
  arterials: readonly ArterialSpec[];
  /** 블록 폭(세로 도로 사이)·높이(가로 도로 사이) 범위, 칸 */
  blockW: readonly [number, number];
  blockH: readonly [number, number];
  /** 보조도로 한 구간을 없애 이웃 블록을 합칠 확률 */
  merge: number;
  /** 남은 필지 채우기 비율 */
  fill: Readonly<Record<LotFill, number>>;
  /** 공장형 대형 필지 (일반 건물 크게, 주차장 많이) */
  industrial?: boolean;
}

/** 기본: 사방 숲·언덕이 얕게, 대로 가로·세로 1개씩 */
export const DEFAULT_PRESET: RegionPreset = {
  label: '기본',
  sides: {
    top: { kind: 'forest', min: 2, max: 6 },
    bottom: { kind: 'hill', min: 2, max: 5 },
    left: { kind: 'forest', min: 2, max: 6 },
    right: { kind: 'hill', min: 2, max: 5 },
  },
  arterials: [{ axis: 'vertical', at: 0.34 }],
  blockW: [12, 16],
  blockH: [13, 18],
  merge: 0.12,
  fill: { filler: 0.86, park: 0.07, parking: 0.07 },
};

/** 지역 id → 프리셋 (없는 지역은 기본) */
export function presetFor(regionId: string): RegionPreset {
  return REGION_PRESETS[regionId] ?? DEFAULT_PRESET;
}

export const REGION_PRESETS: Readonly<Record<string, RegionPreset>> = {};
