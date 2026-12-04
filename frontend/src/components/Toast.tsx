import styles from './Toast.module.css';

interface Props {
  message: string;
  onRetry?: () => void;
  onClose: () => void;
  /** 기본은 화면 아래(채팅 입력창 위). 면접실은 위 */
  placement?: 'bottom' | 'top';
}

export function Toast({ message, onRetry, onClose, placement = 'bottom' }: Props) {
  return (
    <div className={`${styles.toast} ${placement === 'top' ? styles.top : ''}`} role="alert">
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
