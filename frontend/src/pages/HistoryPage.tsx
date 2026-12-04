import styles from './Page.module.css';

/** 면접 기록 (다음 단계에서 GET /api/interviews로 구성) */
export function HistoryPage() {
  return (
    <main className={styles.page}>
      <h1 className={styles.title}>면접 기록</h1>
      <p className={styles.lead}>준비 중입니다.</p>
    </main>
  );
}
