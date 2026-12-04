import { buildRegionLayout } from '../game/maps/regionLayout';
import { composeTown, type TownLayout, type TownMap } from '../game/maps/townLayout';
import { REGIONS, companiesIn } from './companies';

/** 실제 카탈로그로 만든 7개 지역 마을 (테스트 공용, 한 번만 만든다) */
export const LAYOUTS: ReadonlyArray<{ id: string; layout: TownLayout; map: TownMap }> = REGIONS.map((r) => {
  const layout = buildRegionLayout(r, companiesIn(r.id), r.mapSeed);
  return { id: r.id, layout, map: composeTown(layout) };
});

export function layoutOf(id: string): TownLayout {
  const found = LAYOUTS.find((l) => l.id === id);
  if (!found) throw new Error(`no layout ${id}`);
  return found.layout;
}
