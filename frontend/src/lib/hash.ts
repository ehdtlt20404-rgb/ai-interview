/** FNV-1a 32bit. 같은 문자열이면 항상 같은 값 (새로고침해도 같은 결과가 필요한 곳에 쓴다) */
export function fnv1a(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}
