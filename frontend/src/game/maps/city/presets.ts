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
  blockH: [16, 18],
  merge: 0.12,
  fill: { filler: 0.86, park: 0.07, parking: 0.07 },
};

/** 지역 id → 프리셋 (없는 지역은 기본) */
export function presetFor(regionId: string): RegionPreset {
  return REGION_PRESETS[regionId] ?? DEFAULT_PRESET;
}

const FILL_DENSE = { filler: 0.92, park: 0.04, parking: 0.04 } as const;

/**
 * 지역별 지형·도로 성격 (5-1h)
 * - 여의도: 사방이 강인 섬 / 부산 센텀: 남·동 해안 + 해변 / 판교: 가운데 하천 + 다리 2개
 * - 대덕: 북쪽 깊은 숲 + 언덕 / 기흥·동탄: 큰 공장 필지 + 저수지 / 강남·역삼: 큰 간선 1개 + 촘촘한 블록 / 구로·가산: 작고 빽빽한 필지
 */
export const REGION_PRESETS: Readonly<Record<string, RegionPreset>> = {
  yeouido: {
    label: '강으로 둘러싸인 섬',
    sides: {
      top: { kind: 'water', min: 4, max: 9 },
      bottom: { kind: 'water', min: 4, max: 9 },
      left: { kind: 'water', min: 5, max: 12 },
      right: { kind: 'water', min: 5, max: 12 },
    },
    arterials: [{ axis: 'vertical', at: 0.36 }],
    blockW: [12, 16],
    blockH: [16, 18],
    merge: 0.1,
    fill: DEFAULT_PRESET.fill,
  },
  busan: {
    label: '남·동 해안 + 해변',
    sides: {
      top: { kind: 'hill', min: 2, max: 6 },
      bottom: { kind: 'water', min: 4, max: 8, beach: 3 },
      left: { kind: 'forest', min: 2, max: 5 },
      right: { kind: 'water', min: 5, max: 10, beach: 3 },
    },
    arterials: [{ axis: 'vertical', at: 0.32 }],
    blockW: [12, 16],
    blockH: [16, 18],
    merge: 0.12,
    fill: DEFAULT_PRESET.fill,
  },
  pangyo: {
    label: '가운데 하천 + 다리 2개',
    sides: DEFAULT_PRESET.sides,
    river: { at: 0.5, width: 4, meander: 2, bridges: 2 },
    arterials: [{ axis: 'vertical', at: 0.34 }],
    blockW: [12, 15],
    blockH: [16, 18],
    merge: 0.1,
    fill: DEFAULT_PRESET.fill,
  },
  daedeok: {
    label: '북쪽 숲 + 언덕',
    sides: {
      top: { kind: 'forest', min: 8, max: 14 },
      bottom: { kind: 'hill', min: 2, max: 5 },
      left: { kind: 'forest', min: 3, max: 7 },
      right: { kind: 'hill', min: 3, max: 7 },
    },
    blobs: [
      { kind: 'hill', cx: 0.82, cy: 0.62, rx: 5, ry: 4 },
      { kind: 'forest', cx: 0.12, cy: 0.7, rx: 4, ry: 5 },
    ],
    arterials: [{ axis: 'vertical', at: 0.36 }],
    blockW: [12, 16],
    blockH: [16, 18],
    merge: 0.15,
    fill: { filler: 0.8, park: 0.14, parking: 0.06 },
  },
  giheung: {
    label: '큰 공장 필지 + 저수지',
    sides: {
      top: { kind: 'hill', min: 2, max: 5 },
      bottom: { kind: 'forest', min: 2, max: 5 },
      left: { kind: 'hill', min: 2, max: 6 },
      right: { kind: 'forest', min: 2, max: 5 },
    },
    blobs: [{ kind: 'water', cx: 0.8, cy: 0.28, rx: 9, ry: 6 }],
    arterials: [{ axis: 'vertical', at: 0.3 }],
    blockW: [14, 18],
    blockH: [14, 18],
    merge: 0.2,
    fill: { filler: 0.82, park: 0.04, parking: 0.14 },
    industrial: true,
  },
  gangnam: {
    label: '큰 간선 1개 + 촘촘한 블록',
    sides: {
      top: { kind: 'hill', min: 2, max: 4 },
      bottom: { kind: 'hill', min: 2, max: 5 },
      left: { kind: 'forest', min: 2, max: 4 },
      right: { kind: 'forest', min: 2, max: 4 },
    },
    arterials: [{ axis: 'vertical', at: 0.62 }],
    blockW: [11, 14],
    blockH: [16, 18],
    merge: 0.05,
    fill: FILL_DENSE,
  },
  guro: {
    label: '작고 빽빽한 필지',
    sides: {
      top: { kind: 'forest', min: 2, max: 5 },
      bottom: { kind: 'hill', min: 2, max: 4 },
      left: { kind: 'hill', min: 2, max: 5 },
      right: { kind: 'forest', min: 2, max: 4 },
    },
    arterials: [{ axis: 'vertical', at: 0.3 }],
    blockW: [10, 12],
    blockH: [16, 18],
    merge: 0.04,
    fill: FILL_DENSE,
  },
};
