import { useEffect, useState } from 'react';

import { companyApi } from '../api/interviews';
import type { Company } from '../api/types';

export type CompaniesState =
  | { status: 'loading'; companies: null }
  | { status: 'ready'; companies: Company[] }
  | { status: 'error'; companies: null };

/** 회사 카탈로그(GET /api/companies)를 한 번 불러온다 */
export function useCompanies(): CompaniesState {
  const [state, setState] = useState<CompaniesState>({ status: 'loading', companies: null });
  useEffect(() => {
    const controller = new AbortController();
    companyApi
      .list(controller.signal)
      .then((companies) => {
        if (!controller.signal.aborted) {
          setState({ status: 'ready', companies });
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setState({ status: 'error', companies: null });
        }
      });
    return () => controller.abort();
  }, []);
  return state;
}
