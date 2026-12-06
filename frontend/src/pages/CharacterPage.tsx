import { useId, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';

import { ApplicantFields, type ApplicantChange } from '../components/ApplicantFields';
import { CharacterPreview } from '../components/CharacterPreview';
import formStyles from '../components/SetupForm.module.css';
import {
  ACCESSORIES,
  ACCESSORY_LABEL,
  HAIR_COLORS,
  HAIR_STYLES,
  HAIR_STYLE_LABEL,
  NAME_MAX,
  OUTFIT_COLORS,
  SKIN_TONES,
  nameLength,
  randomAppearance,
  validateName,
  type CharacterAppearance,
} from '../game/character/CharacterAppearance';
import { validateApplicant, type ApplicantProfile } from '../game/profile/ApplicantProfile';
import { migrateV1ToV2 } from '../game/character/limezu/appearanceV2';
import { toProceduralLook } from '../game/character/limezu/proceduralLook';
import { loadProfile, saveProfile } from '../game/profile/profileStorage';
import { PREVIEW_MODES, type PreviewMode } from '../game/scenes/PreviewScene';
import styles from './CharacterPage.module.css';

type Tab = 'look' | 'resume';

const PREVIEW_MODE_LABEL: Record<PreviewMode, string> = {
  rotate: '회전',
  walk: '걷기',
  'sit-front': '앉기(앞)',
  'sit-back': '앉기(뒤)',
};

interface SwatchProps<T extends string> {
  label: string;
  options: readonly T[];
  value: T;
  onChange: (value: T) => void;
}

function Swatches<T extends string>({ label, options, value, onChange }: SwatchProps<T>) {
  return (
    <fieldset className={formStyles.field}>
      <legend className={formStyles.label}>{label}</legend>
      <div className={styles.swatches} role="radiogroup" aria-label={label}>
        {options.map((color, i) => (
          <button
            key={color}
            type="button"
            role="radio"
            aria-checked={value === color}
            aria-label={`${label} ${i + 1}`}
            className={`${styles.swatch} ${value === color ? styles.swatchOn : ''}`}
            style={{ backgroundColor: color }}
            onClick={() => onChange(color)}
          />
        ))}
      </div>
    </fieldset>
  );
}

interface SegmentProps<T extends string> {
  label: string;
  options: readonly T[];
  labels: Record<T, string>;
  value: T;
  onChange: (value: T) => void;
}

function Segment<T extends string>({ label, options, labels, value, onChange }: SegmentProps<T>) {
  return (
    <fieldset className={formStyles.field}>
      <legend className={formStyles.label}>{label}</legend>
      <div className={formStyles.segment} role="radiogroup" aria-label={label}>
        {options.map((option) => (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={value === option}
            className={value === option ? formStyles.selected : ''}
            onClick={() => onChange(option)}
          >
            {labels[option]}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/** 내 캐릭터: 외형 꾸미기 + 이력서(지원자 정보). 처음 저장하면 지역 선택(/world), 이후엔 마지막 지역 마을로 */
export default function CharacterPage() {
  const navigate = useNavigate();
  const ids = useId();
  const [initial] = useState(loadProfile);
  // 6-B(4) 임시: 편집 화면은 아직 v1 색 팔레트 (6에서 LimeZu 부품 화면으로). 저장할 때 v2로 바꾼다
  const [appearance, setAppearance] = useState<CharacterAppearance>(() => toProceduralLook(initial.profile.appearance));
  const [applicant, setApplicant] = useState<ApplicantProfile>(initial.profile.applicant);
  const [tab, setTab] = useState<Tab>('look');
  const [mode, setMode] = useState<PreviewMode>('rotate');
  const [saveError, setSaveError] = useState<string | null>(null);

  const nameError = validateName(appearance.name);
  const applicantErrors = useMemo(() => validateApplicant(applicant), [applicant]);

  const setLook = <K extends keyof CharacterAppearance>(key: K, value: CharacterAppearance[K]) =>
    setAppearance((prev) => ({ ...prev, [key]: value }));
  const onApplicantChange: ApplicantChange = (key, value) => setApplicant((prev) => ({ ...prev, [key]: value }));

  const onSave = () => {
    const result = saveProfile({ appearance: migrateV1ToV2(appearance), applicant });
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
          <div className={formStyles.segment} role="radiogroup" aria-label="미리보기">
            {PREVIEW_MODES.map((m) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={mode === m}
                className={mode === m ? formStyles.selected : ''}
                onClick={() => setMode(m)}
              >
                {PREVIEW_MODE_LABEL[m]}
              </button>
            ))}
          </div>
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
              onChange={(e) => setLook('name', e.target.value)}
              aria-invalid={nameError !== null}
            />
            {nameError && <p className={formStyles.error}>{nameError}</p>}
          </div>
          <Swatches label="피부색" options={SKIN_TONES} value={appearance.skin} onChange={(v) => setLook('skin', v)} />
          <Segment
            label="헤어"
            options={HAIR_STYLES}
            labels={HAIR_STYLE_LABEL}
            value={appearance.hairStyle}
            onChange={(v) => setLook('hairStyle', v)}
          />
          <Swatches label="헤어색" options={HAIR_COLORS} value={appearance.hairColor} onChange={(v) => setLook('hairColor', v)} />
          <Swatches label="옷색" options={OUTFIT_COLORS} value={appearance.outfit} onChange={(v) => setLook('outfit', v)} />
          <Segment
            label="소품"
            options={ACCESSORIES}
            labels={ACCESSORY_LABEL}
            value={appearance.accessory}
            onChange={(v) => setLook('accessory', v)}
          />
          <button
            type="button"
            className={styles.random}
            onClick={() => setAppearance((prev) => randomAppearance(prev.name))}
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
