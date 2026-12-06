import { useId, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';

import { ApplicantFields, type ApplicantChange } from '../components/ApplicantFields';
import { CharacterPreview } from '../components/CharacterPreview';
import formStyles from '../components/SetupForm.module.css';
import { PartPicker } from '../components/PartPicker';
import { NAME_MAX, nameLength, validateName } from '../game/character/CharacterAppearance';
import { randomAppearanceV2, type CharacterAppearanceV2 } from '../game/character/limezu/appearanceV2';
import { validateApplicant, type ApplicantProfile } from '../game/profile/ApplicantProfile';
import { loadProfile, saveProfile } from '../game/profile/profileStorage';
import type { PreviewMode } from '../game/scenes/PreviewScene';
import styles from './CharacterPage.module.css';

type Tab = 'look' | 'resume';

/** 내 캐릭터: 외형 꾸미기 + 이력서(지원자 정보). 처음 저장하면 지역 선택(/world), 이후엔 마지막 지역 마을로 */
export default function CharacterPage() {
  const navigate = useNavigate();
  const ids = useId();
  const [initial] = useState(loadProfile);
  const [appearance, setAppearance] = useState<CharacterAppearanceV2>(initial.profile.appearance);
  const [applicant, setApplicant] = useState<ApplicantProfile>(initial.profile.applicant);
  const [tab, setTab] = useState<Tab>('look');
  const [mode, setMode] = useState<PreviewMode>('rotate');
  const [saveError, setSaveError] = useState<string | null>(null);

  const nameError = validateName(appearance.name);
  const applicantErrors = useMemo(() => validateApplicant(applicant), [applicant]);

  const setName = (name: string) => setAppearance((prev) => ({ ...prev, name }));
  const onApplicantChange: ApplicantChange = (key, value) => setApplicant((prev) => ({ ...prev, [key]: value }));

  const onSave = () => {
    const result = saveProfile({ appearance, applicant });
    if (result.ok) {
      // 처음 만들었거나 고른 지역이 없으면 지역 선택, 아니면 마지막 지역 마을로
      const last = result.profile.lastRegionId;
      navigate(initial.exists && last ? `/town/${encodeURIComponent(last)}` : '/world');
      return;
    }
    const e = result.errors;
    if (e.name || e.appearance) {
      setTab('look');
      setSaveError(e.name ?? e.appearance ?? null);
    } else {
      setTab('resume');
      setSaveError(Object.values(e.applicant)[0] ?? '이력서를 확인하세요');
    }
  };

  const tabButton = (value: Tab, label: string) => (
    <button
      type="button"
      role="tab"
      id={`${ids}-tab-${value}`}
      aria-selected={tab === value}
      aria-controls={`${ids}-panel-${value}`}
      className={`${styles.tab} ${tab === value ? styles.tabOn : ''}`}
      onClick={() => setTab(value)}
    >
      {label}
    </button>
  );

  return (
    <main className={styles.page}>
      <h1 className={styles.title}>내 캐릭터</h1>
      <div className={styles.tabs} role="tablist" aria-label="내 캐릭터">
        {tabButton('look', '외형')}
        {tabButton('resume', '이력서')}
      </div>

      <section
        id={`${ids}-panel-look`}
        role="tabpanel"
        aria-labelledby={`${ids}-tab-look`}
        hidden={tab !== 'look'}
        className={styles.look}
      >
        <div className={styles.previewColumn}>
          <CharacterPreview appearance={appearance} mode={mode} />
          <button
            type="button"
            aria-pressed={mode === 'walk'}
            className={`${styles.walkToggle} ${mode === 'walk' ? styles.walkOn : ''}`}
            onClick={() => setMode((m) => (m === 'walk' ? 'rotate' : 'walk'))}
          >
            {mode === 'walk' ? '🚶 걷는 중' : '🚶 걷기'}
          </button>
          <p className={styles.previewHint}>4방향으로 돌아가며 보여 줘요</p>
        </div>

        <div className={styles.options}>
          <div className={formStyles.field}>
            <label className={formStyles.label} htmlFor={`${ids}-name`}>
              이름{' '}
              <span className={formStyles.hint}>
                ({nameLength(appearance.name)}/{NAME_MAX})
              </span>
            </label>
            <input
              id={`${ids}-name`}
              className={formStyles.input}
              value={appearance.name}
              onChange={(e) => setName(e.target.value)}
              aria-invalid={nameError !== null}
            />
            {nameError && <p className={formStyles.error}>{nameError}</p>}
          </div>
          <PartPicker value={appearance} onChange={setAppearance} />
          <button
            type="button"
            className={styles.random}
            onClick={() => setAppearance((prev) => randomAppearanceV2(prev.name))}
          >
            🎲 랜덤
          </button>
        </div>
      </section>

      <section
        id={`${ids}-panel-resume`}
        role="tabpanel"
        aria-labelledby={`${ids}-tab-resume`}
        hidden={tab !== 'resume'}
        className={styles.resume}
      >
        <p className={styles.note}>회사 규모와 회사명은 마을에서 들어가는 건물이 정합니다.</p>
        <ApplicantFields values={applicant} errors={applicantErrors} onChange={onApplicantChange} />
      </section>

      {saveError && (
        <p className={formStyles.submitError} role="alert">
          {saveError}
        </p>
      )}
      <div className={styles.actions}>
        <button type="button" className={formStyles.submit} onClick={onSave}>
          저장
        </button>
      </div>
    </main>
  );
}
