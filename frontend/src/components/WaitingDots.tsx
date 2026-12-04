import styles from './WaitingDots.module.css';

/** "면접관이 답변을 보고 있습니다…" 같은 대기 연출 */
export function WaitingDots({ message }: { message: string }) {
  return (
    <div className={styles.waiting} role="status" aria-live="polite">
      <span>{message}</span>
      <span className={styles.dots} aria-hidden="true">
        <span />
        <span />
        <span />
      </span>
    </div>
  );
}
