import styles from './admin.module.css';

/** 기간 고르기 (최근 N일) */
export function DaysSelect({
  value,
  options,
  onChange,
}: {
  value: number;
  options: readonly number[];
  onChange: (days: number) => void;
}) {
  return (
    <label className={styles.inlineField}>
      기간
      <select value={value} onChange={(e) => onChange(Number(e.target.value))}>
        {options.map((d) => (
          <option key={d} value={d}>
            최근 {d}일
          </option>
        ))}
      </select>
    </label>
  );
}
