/** ?days= 값 해석: 허용 목록에 없으면 기본값 */
export function parseDays(v: string | null, options: readonly number[], fallback: number): number {
  const n = Number(v);
  return options.includes(n) ? n : fallback;
}
