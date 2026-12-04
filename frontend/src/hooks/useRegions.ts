import { useCallback, useEffect, useState } from 'react';

import { companyApi, regionApi } from '../api/interviews';
import type { Company, Region } from '../api/types';

export type RegionsState =
  | { status: 'loading'; regions: null }
  | { status: 'ready'; regions: Region[] }
  | { status: 'error'; regions: null };

/** 지역 목록(GET /api/regions)을 한 번 불러온다 */
export function useRegions(): RegionsState & { retry: () => void } {
  const [state, setState] = useState<RegionsState>({ status: 'loading', regions: null });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    regionApi
      .list(controller.signal)
      .then((regions) => {
        if (!controller.signal.aborted) setState({ status: 'ready', regions });
      })
      .catch(() => {
        if (!controller.signal.aborted) setState({ status: 'error', regions: null });
      });
    return () => controller.abort();
  }, [attempt]);
  const retry = useCallback(() => {
    setState({ status: 'loading', regions: null });
    setAttempt((n) => n + 1);
  }, []);
  return { ...state, retry };
}

export type RegionTownState =
  | { status: 'loading' }
  | { status: 'error' }
  /** 없는 지역 id */
  | { status: 'missing' }
  | { status: 'ready'; region: Region; companies: Company[] };

/** 지역 마을에 필요한 것: 지역 정보(이름·시드) + 그 지역 회사 (GET /api/regions + /api/companies?region=) */
export function useRegionTown(regionId: string): RegionTownState & { retry: () => void } {
  const [state, setState] = useState<RegionTownState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    // regionId가 바뀌면 TownPage가 key로 새로 마운트한다 → 처음 상태는 loading
    const controller = new AbortController();
    regionApi
      .list(controller.signal)
      .then(async (regions) => {
        const region = regions.find((r) => r.id === regionId);
        if (!region) {
          if (!controller.signal.aborted) setState({ status: 'missing' });
          return;
        }
        const companies = await companyApi.listByRegion(regionId, controller.signal);
        if (!controller.signal.aborted) setState({ status: 'ready', region, companies });
      })
      .catch(() => {
        if (!controller.signal.aborted) setState({ status: 'error' });
      });
    return () => controller.abort();
  }, [regionId, attempt]);
  const retry = useCallback(() => {
    setState({ status: 'loading' });
    setAttempt((n) => n + 1);
  }, []);
  return { ...state, retry };
}
