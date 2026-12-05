import { Delaunay } from 'd3-delaunay';
import { geoMercator, geoPath, type GeoProjection } from 'd3-geo';
import type { Feature, Geometry } from 'geojson';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';

/** [경도, 위도] */
export type LonLat = readonly [number, number];

/** world-atlas 나라 id (ISO 3166-1 숫자): 대한민국 */
export const KOREA_ISO = '410';

/** 월드맵 SVG 크기: 왼쪽은 한반도 남쪽, 오른쪽 위는 수도권 확대 */
export const WORLD_W = 640;
export const WORLD_H = 540;
const MAIN_EXTENT: [[number, number], [number, number]] = [
  [16, 16],
  [420, 524],
];
export const INSET = { x: 436, y: 16, width: 190, height: 210 } as const;

/** 수도권 확대 지도에 들어가는 지역 (서→동, 북→남) */
export const CAPITAL_REGION_IDS: readonly string[] = ['yeouido', 'guro', 'gangnam', 'pangyo', 'giheung'];

/** 수도권 영역 (서울·성남·용인·화성 일대를 단순화) */
export const CAPITAL_POLYGON: readonly LonLat[] = [
  [126.6, 37.74],
  [126.86, 37.7],
  [127.08, 37.7],
  [127.3, 37.64],
  [127.38, 37.45],
  [127.3, 37.18],
  [127.12, 37.08],
  [126.92, 37.1],
  [126.76, 37.24],
  [126.64, 37.42],
];

/** 한강 (팔당 → 김포, 단순화) */
export const HAN_RIVER: readonly LonLat[] = [
  [127.36, 37.53],
  [127.22, 37.55],
  [127.12, 37.555],
  [127.08, 37.522],
  [127.0, 37.513],
  [126.95, 37.522],
  [126.9, 37.545],
  [126.82, 37.595],
  [126.72, 37.66],
  [126.6, 37.73],
];

/** 아직 열리지 않은 지역 (회색 + 자물쇠 + 준비 중) */
export interface LockedArea {
  id: string;
  name: string;
  center: LonLat;
  /** 반지름 (위도 도) */
  radiusDeg: number;
}

export const LOCKED_AREAS: readonly LockedArea[] = [
  { id: 'gangwon', name: '강원', center: [128.35, 37.62], radiusDeg: 0.42 },
  { id: 'honam', name: '광주·호남', center: [126.95, 35.25], radiusDeg: 0.45 },
  { id: 'daegu', name: '대구·경북', center: [128.62, 36.08], radiusDeg: 0.36 },
  { id: 'jeju', name: '제주', center: [126.55, 33.38], radiusDeg: 0.2 },
];

/** 수도권 밖 지역 원 반지름 (위도 도) */
const REGION_RADIUS_DEG = 0.3;

/** 지역 색 (테두리는 밝은 2px) */
export const REGION_COLORS: Readonly<Record<string, string>> = {
  pangyo: '#4f9dff',
  gangnam: '#ff6f91',
  guro: '#ffb547',
  yeouido: '#45d6a8',
  giheung: '#a07cff',
  daedeok: '#3fc7e8',
  busan: '#ff8a4c',
};
const FALLBACK_COLORS = ['#7cc4ff', '#ffd166', '#06d6a0', '#ef476f'];

export function regionColor(id: string, index = 0): string {
  return REGION_COLORS[id] ?? FALLBACK_COLORS[index % FALLBACK_COLORS.length]!;
}

export interface GeoRegion {
  id: string;
  center: { lon: number; lat: number };
}

export interface CircleShape {
  id: string;
  cx: number;
  cy: number;
  r: number;
}

export interface CellShape {
  id: string;
  path: string;
  /** 이름표 자리 */
  labelX: number;
  labelY: number;
}

export interface WorldGeometry {
  koreaPath: string;
  /** 본 지도의 수도권 묶음 */
  capital: { path: string; labelX: number; labelY: number };
  /** 본 지도의 지역 원 (대덕·부산) */
  regions: CircleShape[];
  locked: Array<CircleShape & { name: string }>;
  inset: { koreaPath: string; capitalPath: string; riverPath: string; cells: CellShape[] };
}

let koreaPromise: Promise<Feature<Geometry>> | null = null;

/** world-atlas countries-50m에서 대한민국 윤곽 (따로 나눈 청크, 한 번만 읽는다) */
export function loadKorea(): Promise<Feature<Geometry>> {
  koreaPromise ??= import('world-atlas/countries-50m.json').then((m) => {
    const topo = (m.default ?? m) as unknown as Topology<{ countries: GeometryCollection<{ name: string }> }>;
    const korea = topo.objects.countries.geometries.find((g) => String(g.id) === KOREA_ISO);
    if (!korea) throw new Error('korea not found in world-atlas');
    return feature(topo, korea) as Feature<Geometry>;
  });
  return koreaPromise;
}

const fmt = (n: number) => Math.round(n * 10) / 10;

function project(p: GeoProjection, ll: LonLat): [number, number] {
  const xy = p([ll[0], ll[1]])!;
  return [fmt(xy[0]), fmt(xy[1])];
}

function line(p: GeoProjection, pts: readonly LonLat[], closed: boolean): string {
  return 'M' + pts.map((ll) => project(p, ll).join(',')).join('L') + (closed ? 'Z' : '');
}

function circle(p: GeoProjection, id: string, ll: LonLat, radiusDeg: number): CircleShape {
  const [cx, cy] = project(p, ll);
  const top = project(p, [ll[0], ll[1] + radiusDeg]);
  return { id, cx, cy, r: fmt(Math.abs(cy - top[1])) };
}

/** 다각형 무게중심 (넓이 0이면 꼭짓점 평균) */
function centroid(poly: ReadonlyArray<readonly [number, number]>): [number, number] {
  let a = 0;
  let x = 0;
  let y = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x0, y0] = poly[i]!;
    const [x1, y1] = poly[(i + 1) % poly.length]!;
    const k = x0 * y1 - x1 * y0;
    a += k;
    x += (x0 + x1) * k;
    y += (y0 + y1) * k;
  }
  if (Math.abs(a) < 1e-9) return [poly.reduce((s, q) => s + q[0], 0) / poly.length, poly.reduce((s, q) => s + q[1], 0) / poly.length];
  return [x / (3 * a), y / (3 * a)];
}

/**
 * 월드맵 도형: 본 지도(메르카토르 fitExtent)에 대한민국·수도권 묶음·지역 원·잠긴 지역,
 * 확대 지도에 수도권 5개 지역 보로노이 칸 (수도권 다각형으로 잘라 그린다: clipPath)
 */
export function buildWorldGeometry(korea: Feature<Geometry>, regions: readonly GeoRegion[]): WorldGeometry {
  const main = geoMercator().fitExtent(MAIN_EXTENT, korea);
  const capitalRegions = CAPITAL_REGION_IDS.map((id) => regions.find((r) => r.id === id)).filter((r): r is GeoRegion => r !== undefined);
  const others = regions.filter((r) => !CAPITAL_REGION_IDS.includes(r.id));

  const capitalPts = CAPITAL_POLYGON.map((ll) => project(main, ll));
  const [capX, capY] = centroid(capitalPts);

  const inset = geoMercator().fitExtent(
    [
      [8, 24],
      [INSET.width - 8, INSET.height - 8],
    ],
    { type: 'MultiPoint', coordinates: CAPITAL_POLYGON.map((ll) => [ll[0], ll[1]]) },
  );
  const insetCapital = CAPITAL_POLYGON.map((ll) => project(inset, ll));
  const xs = insetCapital.map((q) => q[0]);
  const ys = insetCapital.map((q) => q[1]);
  const bounds: [number, number, number, number] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  const points = capitalRegions.map((r) => project(inset, [r.center.lon, r.center.lat]));
  const voronoi = Delaunay.from(points).voronoi(bounds);
  const cells = capitalRegions.map((r, i) => {
    const poly = (voronoi.cellPolygon(i) ?? [points[i]!]) as Array<[number, number]>;
    const [cx, cy] = centroid(poly);
    // 이름표는 칸 가운데와 실제 위치 사이 (좁은 칸에서도 겹치지 않게)
    return { id: r.id, path: voronoi.renderCell(i), labelX: fmt((cx + points[i]![0]) / 2), labelY: fmt((cy + points[i]![1]) / 2) };
  });

  return {
    koreaPath: geoPath(main)(korea) ?? '',
    capital: { path: line(main, CAPITAL_POLYGON, true), labelX: fmt(capX), labelY: fmt(capY) },
    regions: others.map((r) => circle(main, r.id, [r.center.lon, r.center.lat], REGION_RADIUS_DEG)),
    locked: LOCKED_AREAS.map((a) => ({ ...circle(main, a.id, a.center, a.radiusDeg), name: a.name })),
    inset: {
      koreaPath: geoPath(inset)(korea) ?? '',
      capitalPath: line(inset, CAPITAL_POLYGON, true),
      riverPath: line(inset, HAN_RIVER, false),
      cells,
    },
  };
}
