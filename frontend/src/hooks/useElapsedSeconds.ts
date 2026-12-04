import { useEffect, useState } from 'react';

/** key가 바뀔 때마다 0초부터 다시 센다 (질문당 경과 시간 표시용, 저장하지 않음) */
export function useElapsedSeconds(key: string | null): number {
  const [elapsed, setElapsed] = useState<{ key: string | null; seconds: number }>({ key, seconds: 0 });

  useEffect(() => {
    if (key === null) {
      return undefined;
    }
    const start = Date.now();
    const timer = window.setInterval(() => {
      setElapsed({ key, seconds: Math.floor((Date.now() - start) / 1000) });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [key]);

  return elapsed.key === key ? elapsed.seconds : 0;
}

export function formatElapsed(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
