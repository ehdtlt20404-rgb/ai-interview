import { useId, useMemo, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import { toUserMessage } from '../api/errors';
import { interviewApi } from '../api/interviews';
import { COMPANY_TIERS, type CompanyTier } from '../api/types';
import { loadProfile } from '../game/profile/profileStorage';
import { parseTier } from '../lib/tier';
import { loadSetup, saveSetup, toCreateRequest, validateSetup, type SetupValues } from '../settings/setup';
import { ApplicantFields, type ApplicantChange } from './ApplicantFields';
import { WaitingDots } from './WaitingDots';
import styles from './SetupForm.module.css';

const TIER_CARD: Record<CompanyTier, { title: string; description: string }> = {
  STARTUP: { title: '스타트업', description: '빠른 실행력과 넓은 역할, 직접 만든 경험 위주' },
  SME: { title: '중소기업', description: '기본기와 실무 적응력 위주, 꼬리질문 적음' },
  SI: { title: 'SI/SM', description: '요구사항 이해·레거시 유지보수·협업 위주' },
  MID: { title: '중견기업', description: '기본기 + 설계 근거, 꼬리질문으로 깊이 확인' },
  LARGE: { title: '대기업', description: '원리·트레이드오프까지 깊게, 꼬리질문 많음' },
};

/** 처음 값: 저장된 빠른 모드 설정. 마을에서 들어왔으면 회사 규모 + (내 캐릭터가 있으면) 이력서 */
function initialValues(townTier: CompanyTier | null): SetupValues {
  const saved = loadSetup();
  if (!townTier) {
    return saved;
  }
  const profile = loadProfile();
  const applicant = profile.exists ? profile.profile.applicant : {};
  return { ...saved, ...applicant, companyTier: townTier };
}

export function SetupForm() {
  const navigate = useNavigate();
  const ids = useId();
  const [params] = useSearchParams();
  /** 마을에서 건물로 들어온 경우 (/?tier=SME). 회사 규모를 미리 고르되 바꿀 수 있다 */
  const [townTier] = useState(() => parseTier(params.get('tier')));
  const [values, setValues] = useState<SetupValues>(() => initialValues(townTier));
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const errors = useMemo(() => validateSetup(values), [values]);
  const valid = Object.keys(errors).length === 0;

  const set = <K extends keyof SetupValues>(key: K, value: SetupValues[K]) =>
    setValues((prev) => ({ ...prev, [key]: value }));
  const setApplicant: ApplicantChange = (key, value) => setValues((prev) => ({ ...prev, [key]: value }));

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

      <ApplicantFields
        values={values}
        errors={errors}
        onChange={setApplicant}
        roleSibling={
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
        }
      />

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
