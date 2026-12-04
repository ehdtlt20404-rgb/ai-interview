import { useId, useMemo, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import { toUserMessage } from '../api/errors';
import { interviewApi } from '../api/interviews';
import { CAREERS, COMPANY_TIERS, LEVELS, LIMITS, type Career, type CompanyTier, type Level } from '../api/types';
import {
  RECOMMENDED_SKILLS,
  loadSetup,
  saveSetup,
  toCreateRequest,
  validateSetup,
  validateSkill,
  type SetupValues,
} from '../settings/setup';
import { parseTier } from '../lib/tier';
import { WaitingDots } from './WaitingDots';
import styles from './SetupForm.module.css';

const TIER_CARD: Record<CompanyTier, { title: string; description: string }> = {
  STARTUP: { title: '스타트업', description: '빠른 실행력과 넓은 역할, 직접 만든 경험 위주' },
  SME: { title: '중소기업', description: '기본기와 실무 적응력 위주, 꼬리질문 적음' },
  SI: { title: 'SI/SM', description: '요구사항 이해·레거시 유지보수·협업 위주' },
  MID: { title: '중견기업', description: '기본기 + 설계 근거, 꼬리질문으로 깊이 확인' },
  LARGE: { title: '대기업', description: '원리·트레이드오프까지 깊게, 꼬리질문 많음' },
};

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

export function SetupForm() {
  const navigate = useNavigate();
  const ids = useId();
  const [params] = useSearchParams();
  /** 마을에서 건물로 들어온 경우 (/?tier=SME). 회사 규모를 미리 고르되 바꿀 수 있다 */
  const [townTier] = useState(() => parseTier(params.get('tier')));
  const [values, setValues] = useState<SetupValues>(() => {
    const saved = loadSetup();
    return townTier ? { ...saved, companyTier: townTier } : saved;
  });
  const [countText, setCountText] = useState(() => String(values.count));
  const [skillInput, setSkillInput] = useState('');
  const [skillError, setSkillError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const errors = useMemo(() => validateSetup(values), [values]);
  const valid = Object.keys(errors).length === 0;

  const set = <K extends keyof SetupValues>(key: K, value: SetupValues[K]) =>
    setValues((prev) => ({ ...prev, [key]: value }));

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

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!valid || submitting) {
      return;
    }
    saveSetup(values);
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await interviewApi.create(toCreateRequest(values));
      navigate(`/interview/${encodeURIComponent(res.interviewId)}`);
    } catch (err) {
      setSubmitError(toUserMessage(err));
      setSubmitting(false);
    }
  };

  const fieldError = (key: keyof SetupValues) =>
    errors[key] ? (
      <p className={styles.error} id={`${ids}-${key}-error`}>
        {errors[key]}
      </p>
    ) : null;

  return (
    <form className={styles.form} onSubmit={onSubmit} noValidate>
      <fieldset className={styles.field}>
        <legend className={styles.label}>
          회사 규모
          {townTier && values.companyTier === townTier && (
            <span className={styles.townBadge} data-testid="town-tier-badge">
              🔒 마을에서 선택됨 <span className={styles.hint}>(변경 가능)</span>
            </span>
          )}
        </legend>
        <div className={styles.cards} role="radiogroup" aria-label="회사 규모">
          {COMPANY_TIERS.map((tier) => (
            <button
              key={tier}
              type="button"
              role="radio"
              aria-checked={values.companyTier === tier}
              className={`${styles.card} ${values.companyTier === tier ? styles.selected : ''}`}
              onClick={() => set('companyTier', tier)}
            >
              <span className={styles.cardTitle}>{TIER_CARD[tier].title}</span>
              <span className={styles.cardDesc}>{TIER_CARD[tier].description}</span>
            </button>
          ))}
        </div>
        {fieldError('companyTier')}
      </fieldset>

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
        <div className={styles.field}>
          <label className={styles.label} htmlFor={`${ids}-company`}>
            회사명 <span className={styles.hint}>(선택)</span>
          </label>
          <input
            id={`${ids}-company`}
            className={styles.input}
            value={values.companyName}
            placeholder="예: 우리회사"
            onChange={(e) => set('companyName', e.target.value)}
            aria-invalid={Boolean(errors.companyName)}
          />
          {fieldError('companyName')}
        </div>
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

      {submitError && (
        <p className={styles.submitError} role="alert">
          {submitError}
        </p>
      )}

      <div className={styles.actions}>
        {submitting ? (
          <WaitingDots message="면접관이 질문을 준비하고 있습니다" />
        ) : (
          <button type="submit" className={styles.submit} disabled={!valid}>
            면접 시작
          </button>
        )}
      </div>
    </form>
  );
}
