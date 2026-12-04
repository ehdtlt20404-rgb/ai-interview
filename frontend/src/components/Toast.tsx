import styles from './Toast.module.css';

interface Props {
  message: string;
  onRetry?: () => void;
  onClose: () => void;
}

export function Toast({ message, onRetry, onClose }: Props) {
  return (
    <div className={styles.toast} role="alert">
      <span className={styles.message}>{message}</span>
      {onRetry && (
        <button type="button" className={styles.retry} onClick={onRetry}>
          다시 시도
        </button>
      )}
      <button type="button" className={styles.close} onClick={onClose} aria-label="알림 닫기">
        ×
      </button>
    </div>
  );
}
