import { COMPANY_DOMAIN_LABEL, type CompanyDomain } from '../../../api/types';
import { TILE, type TileRect } from '../../config/world';
import type { LayoutLot, Neighborhood, TownLayout } from '../townLayout';

/** 같은 동네로 묶는 거리 (건물 가운데끼리, 칸) */
const LINK_DISTANCE = 20;
/** 회사 필지가 아닌 곳은 이 거리(칸) 안의 회사 필지로 동네를 정한다 */
const NEAR_LOT = 6;
const SUFFIXES = ['골목', '거리', '단지'] as const;

export interface ClusterInput {
  companyId: string;
  domain: CompanyDomain;
  rect: TileRect;
}

const centerOf = (r: TileRect) => [r.tileX + r.widthTiles / 2, r.tileY + r.heightTiles / 2] as const;

/**
 * 같은 분야 회사 건물을 가까운 것끼리 이어(단일 연결) 동네로 묶는다. 이름: "게임 골목", 같은 분야 두 번째 무리는 "게임 거리" …
 */
export function clusterNeighborhoods(buildings: readonly ClusterInput[]): Neighborhood[] {
  const byDomain = new Map<CompanyDomain, ClusterInput[]>();
  for (const b of buildings) byDomain.set(b.domain, [...(byDomain.get(b.domain) ?? []), b]);
  const out: Neighborhood[] = [];
  for (const [domain, list] of [...byDomain.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))) {
    const parent = list.map((_, i) => i);
    const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i]!)));
    list.forEach((a, i) => {
      list.forEach((b, j) => {
        if (j <= i) return;
        const [ax, ay] = centerOf(a.rect);
        const [bx, by] = centerOf(b.rect);
        if (Math.hypot(ax - bx, ay - by) <= LINK_DISTANCE) parent[find(j)] = find(i);
      });
    });
    const groups = new Map<number, ClusterInput[]>();
    list.forEach((b, i) => groups.set(find(i), [...(groups.get(find(i)) ?? []), b]));
    // 혼자인 회사는 가장 가까운 같은 분야 무리에 붙인다 (이름표가 너무 많아지지 않게)
    const all = [...groups.values()];
    const multi = all.filter((g) => g.length > 1);
    if (multi.length > 0) {
      for (const single of all.filter((g) => g.length === 1)) {
        const [sx, sy] = centerOf(single[0]!.rect);
        const near = (g: ClusterInput[]) => Math.min(...g.map((m) => Math.hypot(centerOf(m.rect)[0] - sx, centerOf(m.rect)[1] - sy)));
        multi.reduce((a, b) => (near(b) < near(a) ? b : a)).push(single[0]!);
      }
    }
    const ordered = (multi.length > 0 ? multi : all).sort((a, b) => b.length - a.length || a[0]!.companyId.localeCompare(b[0]!.companyId));
    ordered.forEach((group, k) => {
      const x0 = Math.min(...group.map((g) => g.rect.tileX));
      const y0 = Math.min(...group.map((g) => g.rect.tileY));
      const x1 = Math.max(...group.map((g) => g.rect.tileX + g.rect.widthTiles));
      const y1 = Math.max(...group.map((g) => g.rect.tileY + g.rect.heightTiles));
      const suffix = k < SUFFIXES.length ? SUFFIXES[k]! : `${k - SUFFIXES.length + 2}${SUFFIXES[SUFFIXES.length - 1]}`;
      out.push({
        id: `${domain.toLowerCase()}-${k + 1}`,
        label: `${COMPANY_DOMAIN_LABEL[domain]} ${suffix}`,
        domain,
        companyIds: group.map((g) => g.companyId),
        rect: { tileX: x0 - 2, tileY: y0 - 2, widthTiles: x1 - x0 + 4, heightTiles: y1 - y0 + 4 },
        center: [Math.round((x0 + x1) / 2), y0],
      });
    });
  }
  return out;
}

export type NeighborhoodHit = { kind: 'plaza'; label: string } | { kind: 'neighborhood'; neighborhood: Neighborhood };

const inRect = (x: number, y: number, r: TileRect) => x >= r.tileX && x < r.tileX + r.widthTiles && y >= r.tileY && y < r.tileY + r.heightTiles;
const gap = (x: number, y: number, r: TileRect) =>
  Math.max(r.tileX - x, 0, x - (r.tileX + r.widthTiles - 1)) + Math.max(r.tileY - y, 0, y - (r.tileY + r.heightTiles - 1));

export type NeighborhoodLayout = Pick<TownLayout, 'lots' | 'neighborhoods' | 'plaza'>;

export const PLAZA_LABEL = '중앙 광장';

/**
 * 월드 px가 속한 동네: 필지 → 회사(분야) → 무리. 회사 필지가 아니면 가까운 회사 필지(6칸 안)의 동네, 광장이면 광장, 없으면 null
 */
export function findNeighborhoodAt(layout: NeighborhoodLayout, px: number, py: number): NeighborhoodHit | null {
  const x = Math.floor(px / TILE);
  const y = Math.floor(py / TILE);
  if (inRect(x, y, layout.plaza)) return { kind: 'plaza', label: PLAZA_LABEL };
  const byCompany = (lot: LayoutLot | undefined) => {
    const n = lot?.companyId ? layout.neighborhoods.find((h) => h.companyIds.includes(lot.companyId!)) : undefined;
    return n ? ({ kind: 'neighborhood', neighborhood: n } as const) : null;
  };
  const own = layout.lots.find((l) => inRect(x, y, l.rect));
  if (own?.companyId) return byCompany(own);
  let best: LayoutLot | undefined;
  let bestGap = NEAR_LOT + 1;
  for (const l of layout.lots) {
    if (!l.companyId) continue;
    const d = gap(x, y, l.rect);
    if (d < bestGap) {
      bestGap = d;
      best = l;
    }
  }
  return byCompany(best);
}

/** 이름표·배너용 이름 */
export function hitLabel(hit: NeighborhoodHit): string {
  return hit.kind === 'plaza' ? hit.label : hit.neighborhood.label;
}

/** 동네 판정 키 (같은 곳에 머무는 동안 배너를 다시 띄우지 않게) */
export function hitKey(hit: NeighborhoodHit): string {
  return hit.kind === 'plaza' ? 'plaza' : hit.neighborhood.id;
}
