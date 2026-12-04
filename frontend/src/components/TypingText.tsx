import { useEffect, useState } from 'react';

import { prefersReducedMotion } from '../hooks/reducedMotion';
import styles from './TypingText.module.css';

export const TYPING_INTERVAL_MS = 20;

interface Props {
  text: string;
  /** false면 처음부터 전체 표시 (지난 질문 등) */
  animate: boolean;
}

/**
 * 면접관 말풍선 타이핑 효과. 20ms/글자, 클릭하면 즉시 전체 표시.
 * prefers-reduced-motion이면 효과 없이 전체 표시. 스크린리더에는 처음부터 전체 문장을 읽힌다.
 */
export function TypingText({ text, animate }: Props) {
  const [reduced] = useState(prefersReducedMotion);
  const [shown, setShown] = useState(0);
  const [skipped, setSkipped] = useState(false);
  const typing = animate && !reduced && !skipped && shown < text.length;

  useEffect(() => {
    if (!animate || reduced || skipped) {
      return undefined;
    }
    let count = 0;
    const timer = window.setInterval(() => {
      count += 1;
      setShown(count);
      if (count >= text.length) {
        window.clearInterval(timer);
      }
    }, TYPING_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [animate, reduced, skipped, text]);

  if (!typing) {
    return <span>{text}</span>;
  }
  return (
    <span className={styles.typing} onClick={() => setSkipped(true)} title="클릭하면 전체 표시">
      <span className="visually-hidden">{text}</span>
      <span aria-hidden="true">
        {text.slice(0, shown)}
        <span className={styles.caret} />
      </span>
    </span>
  );
}
