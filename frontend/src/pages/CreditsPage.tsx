import styles from './CreditsPage.module.css';

interface Credit {
  what: string;
  title: string;
  author: string;
  url: string;
  license: string;
}

const CREDITS: readonly Credit[] = [
  {
    what: '캐릭터',
    title: 'Modern Interiors',
    author: 'LimeZu',
    url: 'https://limezu.itch.io/moderninteriors',
    license: '유료 에셋 라이선스 (상업적 사용 가능, 크레딧 표기, 에셋 재배포 금지)',
  },
  {
    what: '마을 타일',
    title: 'RPG Urban Pack',
    author: 'Kenney',
    url: 'https://kenney.nl/assets/rpg-urban-pack',
    license: 'CC0 (퍼블릭 도메인)',
  },
];

/** 사용한 그림 에셋의 출처 (LimeZu 라이선스는 크레딧 표기를 요구한다) */
export default function CreditsPage() {
  return (
    <main className={styles.page}>
      <h1 className={styles.title}>Credits</h1>
      <p className={styles.lead}>이 게임에 쓴 그림 에셋과 만든 사람들이에요.</p>
      <ul className={styles.list} aria-label="에셋 출처">
        {CREDITS.map((c) => (
          <li key={c.title} className={styles.item}>
            <span className={styles.what}>{c.what}</span>
            <strong className={styles.name}>
              {c.title} by {c.author}
            </strong>
            <a href={c.url} target="_blank" rel="noreferrer noopener" className={styles.link}>
              {new URL(c.url).host}
            </a>
            <span className={styles.license}>{c.license}</span>
          </li>
        ))}
      </ul>
    </main>
  );
}
