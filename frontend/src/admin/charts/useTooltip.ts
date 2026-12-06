import { useState } from 'react';

/** 차트 위 툴팁: x·y는 차트 상자 기준 % (viewBox 좌표 / 크기) */
export interface TooltipState {
  text: string;
  x: number;
  y: number;
}

export function useTooltip() {
  const [tip, setTip] = useState<TooltipState | null>(null);
  /** 마우스·키보드 포커스 둘 다 같은 툴팁을 띄운다 */
  const bind = (text: string, x: number, y: number) => ({
    tabIndex: 0,
    'aria-label': text,
    onMouseEnter: () => setTip({ text, x, y }),
    onMouseLeave: () => setTip(null),
    onFocus: () => setTip({ text, x, y }),
    onBlur: () => setTip(null),
  });
  return { tip, bind };
}
