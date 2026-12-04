/**
 * 디자인 토큰(tokens.css의 :root 변수)을 읽는다. Phaser처럼 CSS를 못 쓰는 곳에서 같은 색을 쓰기 위함.
 * 값이 없으면(테스트·토큰 미로딩) fallback
 */
export function cssVar(name: string, fallback: string): string {
  if (typeof document === 'undefined') return fallback;
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
}

/** 0xRRGGBB → '#rrggbb' */
export function hexColor(color: number): string {
  return `#${color.toString(16).padStart(6, '0')}`;
}
