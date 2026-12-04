import { useEffect } from 'react';

/** enabled인 동안 새로고침·탭 닫기 시 브라우저 기본 이탈 확인창을 띄운다 */
export function useBeforeUnload(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) {
      return undefined;
    }
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      // 구형 브라우저 호환
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [enabled]);
}
