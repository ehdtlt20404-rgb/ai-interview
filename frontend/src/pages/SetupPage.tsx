import { SetupForm } from '../components/SetupForm';
import styles from './Page.module.css';

export function SetupPage() {
  return (
    <main className={styles.page}>
      <h1 className={styles.title}>모의면접 설정</h1>
      <p className={styles.lead}>지원할 회사와 경력에 맞춰 면접관이 질문 수준과 꼬리질문 깊이를 조절합니다.</p>
      <SetupForm />
    </main>
  );
}
