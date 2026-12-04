import { useId, useState, type KeyboardEvent, type ReactNode } from 'react';

import { CAREERS, LEVELS, LIMITS, type Career, type Level } from '../api/types';
import { validateSkill, type ApplicantErrors, type ApplicantProfile } from '../game/profile/ApplicantProfile';
import { RECOMMENDED_SKILLS } from '../settings/setup';
import styles from './SetupForm.module.css';

const CAREER_SHORT: Record<Career, string> = {
  NEW: '신입',
  Y1_3: '1~3년',
  Y3_5: '3~5년',
  Y5_10: '5~10년',
  Y10_PLUS: '10년+',
};

const LEVEL_SHORT: Record<Level, string> = {
  NORMAL: '보통',
  STRICT: '깐깐함',
  PRESSURE: '압박',
};

export type ApplicantChange = <K extends keyof ApplicantProfile>(key: K, value: ApplicantProfile[K]) => void;

interface Props {
  values: ApplicantProfile;
  errors: ApplicantErrors;
  onChange: ApplicantChange;
  /** 직무 칸 옆에 둘 칸 (빠른 모드의 회사명) */
  roleSibling?: ReactNode;
}

/**
 * 지원자 정보 입력 칸: 경력·기술 스택·직무·면접관 말투·질문 수·AI 활용 질문·이력 요약.
 * 빠른 모드(SetupForm)와 내 캐릭터의 이력서 탭이 같이 쓴다. 회사 규모·회사명은 여기 없다.
 */
export function ApplicantFields({ values, errors, onChange: set, roleSibling }: Props) {
  const ids = useId();
  const [countText, setCountText] = useState(() => String(values.count));
  const [skillInput, setSkillInput] = useState('');
  const [skillError, setSkillError] = useState<string | null>(null);

  const addSkill = (raw: string) => {
    const reason = validateSkill(raw, values.skills);
    if (reason) {
      setSkillError(reason);
      return false;
    }
    set('skills', [...values.skills, raw.trim()]);
    setSkillError(null);
    return true;
  };

  const onSkillKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    // 한글 조합 중 Enter는 조합 확정용이므로 무시
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) {
      return;
    }
    e.preventDefault();
    if (addSkill(skillInput)) {
      setSkillInput('');
    }
  };

  const removeSkill = (skill: string) => {
    set(
      'skills',
      values.skills.filter((s) => s !== skill),
    );
    setSkillError(null);
  };

  const fieldError = (key: keyof ApplicantProfile) =>
    errors[key] ? (
      <p className={styles.error} id={`${ids}-${key}-error`}>
        {errors[key]}
      </p>
    ) : null;

  return (
    <div className={styles.applicant} data-testid="applicant-fields">
        <fieldset className={styles.field}>
          <legend className={styles.label}>경력</legend>
          <div className={styles.segment} role="radiogroup" aria-label="경력">
            {CAREERS.map((career) => (
              <button
                key={career}
                type="button"
                role="radio"
                aria-checked={values.career === career}
                className={values.career === career ? styles.selected : ''}
                onClick={() => set('career', career)}
              >
                {CAREER_SHORT[career]}
              </button>
            ))}
          </div>
        </fieldset>

        <div className={styles.field}>
          <label className={styles.label} htmlFor={`${ids}-skill`}>
            기술 스택{' '}
            <span className={styles.hint}>
              ({values.skills.length}/{LIMITS.skillsMax}, Enter로 추가)
            </span>
          </label>
          <div className={styles.tags}>
            {values.skills.map((skill) => (
              <span key={skill} className={styles.tag}>
                {skill}
                <button type="button" aria-label={`${skill} 삭제`} onClick={() => removeSkill(skill)}>
                  ×
                </button>
              </span>
            ))}
            <input
              id={`${ids}-skill`}
              className={styles.tagInput}
              value={skillInput}
              placeholder="예: Spring Boot"
              onChange={(e) => {
                setSkillInput(e.target.value);
                setSkillError(null);
              }}
              onKeyDown={onSkillKeyDown}
              aria-invalid={skillError !== null}
              aria-describedby={skillError ? `${ids}-skill-input-error` : undefined}
            />
          </div>
          {skillError && (
            <p className={styles.error} id={`${ids}-skill-input-error`}>
              {skillError}
            </p>
          )}
          {fieldError('skills')}
          <div className={styles.chips} aria-label="추천 기술">
            {RECOMMENDED_SKILLS.filter((s) => !values.skills.includes(s)).map((skill) => (
              <button
                key={skill}
                type="button"
                className={styles.chip}
                disabled={values.skills.length >= LIMITS.skillsMax}
                onClick={() => addSkill(skill)}
              >
                + {skill}
              </button>
            ))}
          </div>
        </div>

        <div className={styles.row}>
          <div className={styles.field}>
            <label className={styles.label} htmlFor={`${ids}-role`}>
              직무
            </label>
            <input
              id={`${ids}-role`}
              className={styles.input}
              value={values.role}
              onChange={(e) => set('role', e.target.value)}
              aria-invalid={Boolean(errors.role)}
            />
            {fieldError('role')}
          </div>
          {roleSibling}
        </div>

        <fieldset className={styles.field}>
          <legend className={styles.label}>면접관 말투</legend>
          <div className={styles.segment} role="radiogroup" aria-label="면접관 말투">
            {LEVELS.map((level) => (
              <button
                key={level}
                type="button"
                role="radio"
                aria-checked={values.level === level}
                className={values.level === level ? styles.selected : ''}
                onClick={() => set('level', level)}
              >
                {LEVEL_SHORT[level]}
              </button>
            ))}
          </div>
        </fieldset>

        <div className={styles.row}>
          <div className={styles.field}>
            <label className={styles.label} htmlFor={`${ids}-count`}>
              질문 수{' '}
              <span className={styles.hint}>
                ({LIMITS.countMin}~{LIMITS.countMax})
              </span>
            </label>
            <input
              id={`${ids}-count`}
              className={`${styles.input} ${styles.count}`}
              type="number"
              inputMode="numeric"
              min={LIMITS.countMin}
              max={LIMITS.countMax}
              value={countText}
              onChange={(e) => {
                setCountText(e.target.value);
                set('count', e.target.value === '' ? Number.NaN : Number(e.target.value));
              }}
              aria-invalid={Boolean(errors.count)}
            />
            {fieldError('count')}
          </div>
          <div className={styles.field}>
            <span className={styles.label} id={`${ids}-ai-label`}>
              AI 활용 질문 포함
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={values.includeAiQuestion}
              aria-labelledby={`${ids}-ai-label`}
              className={`${styles.toggle} ${values.includeAiQuestion ? styles.on : ''}`}
              onClick={() => set('includeAiQuestion', !values.includeAiQuestion)}
            >
              <span className={styles.knob} />
              <span className={styles.toggleText}>{values.includeAiQuestion ? '포함' : '제외'}</span>
            </button>
          </div>
        </div>

        <div className={styles.field}>
          <label className={styles.label} htmlFor={`${ids}-resume`}>
            이력 요약 <span className={styles.hint}>(선택)</span>
          </label>
          <textarea
            id={`${ids}-resume`}
            className={styles.textarea}
            rows={5}
            value={values.resume}
            placeholder="주요 프로젝트, 사용 기술, 맡은 역할을 간단히 적으면 질문에 반영됩니다"
            onChange={(e) => set('resume', e.target.value)}
            aria-invalid={Boolean(errors.resume)}
          />
          <p className={`${styles.counter} ${errors.resume ? styles.over : ''}`} data-testid="resume-counter">
            {values.resume.length} / {LIMITS.resumeMax}
          </p>
          {fieldError('resume')}
        </div>

    </div>
  );
}
