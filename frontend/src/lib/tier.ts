import { COMPANY_TIERS, type CompanyTier } from '../api/types';

/** 쿼리스트링 등에서 받은 값을 CompanyTier로. 아니면 null */
export function parseTier(value: string | null | undefined): CompanyTier | null {
  return value && (COMPANY_TIERS as readonly string[]).includes(value) ? (value as CompanyTier) : null;
}
