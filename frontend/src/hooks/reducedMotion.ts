/** OS의 "동작 줄이기" 설정. matchMedia가 없는 환경에서는 false */
export function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
