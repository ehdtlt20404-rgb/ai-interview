import { useId, useState } from 'react';

import type { CharacterAppearanceV2 } from '../game/character/limezu/appearanceV2';
import { thumbnailStyle } from '../game/character/limezu/thumbnail';
import {
  LZ_ACCESSORIES,
  LZ_BODIES,
  LZ_EYES,
  LZ_HAIRS,
  LZ_OUTFITS,
  type LzPartEntry,
} from '../game/character/limezu/manifest';
import styles from './PartPicker.module.css';

type PartTab = 'body' | 'eyes' | 'hair' | 'outfit' | 'accessory';
const TABS: ReadonlyArray<{ id: PartTab; label: string }> = [
  { id: 'body', label: '몸' },
  { id: 'eyes', label: '눈' },
  { id: 'hair', label: '헤어' },
  { id: 'outfit', label: '의상' },
  { id: 'accessory', label: '액세서리' },
];

type OutfitFilter = 'all' | 'casual' | 'formal';
const OUTFIT_FILTERS: ReadonlyArray<{ id: OutfitFilter; label: string }> = [
  { id: 'all', label: '전체' },
  { id: 'casual', label: '캐주얼' },
  { id: 'formal', label: '정장' },
];

const OPTIONS: Record<PartTab, readonly LzPartEntry[]> = {
  body: LZ_BODIES,
  eyes: LZ_EYES,
  hair: LZ_HAIRS,
  outfit: LZ_OUTFITS,
  accessory: LZ_ACCESSORIES,
};

function filterOutfits(filter: OutfitFilter): readonly LzPartEntry[] {
  if (filter === 'formal') return LZ_OUTFITS.filter((o) => o.tags.includes('formal'));
  if (filter === 'casual') return LZ_OUTFITS.filter((o) => !o.tags.includes('formal'));
  return LZ_OUTFITS;
}

interface Props {
  value: CharacterAppearanceV2;
  onChange: (next: CharacterAppearanceV2) => void;
}

/** 부품 고르기: 탭(몸·눈·헤어·의상·액세서리) + 썸네일 그리드 (지금 외형에 그 부품만 바꾼 모습, idle-down 첫 프레임) */
export function PartPicker({ value, onChange }: Props) {
  const ids = useId();
  const [tab, setTab] = useState<PartTab>('body');
  const [outfitFilter, setOutfitFilter] = useState<OutfitFilter>('all');
  const options = tab === 'outfit' ? filterOutfits(outfitFilter) : OPTIONS[tab];
  const current = tab === 'accessory' ? value.accessory : value[tab];
  const tabLabel = TABS.find((t) => t.id === tab)!.label;

  const choose = (id: string | null) => onChange({ ...value, [tab]: id });
  const thumb = (id: string | null, label: string) => {
    const selected = current === id;
    return (
      <button
        key={id ?? 'none'}
        type="button"
        role="radio"
        aria-checked={selected}
        aria-label={label}
        title={label}
        className={`${styles.thumb} ${selected ? styles.selected : ''}`}
        onClick={() => choose(id)}
      >
        <span className={styles.sprite} style={thumbnailStyle({ ...value, [tab]: id })} aria-hidden="true" />
        <span className={styles.caption}>{label}</span>
      </button>
    );
  };

  return (
    <div className={styles.picker}>
      <div className={styles.tabs} role="tablist" aria-label="부품">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`${ids}-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`${ids}-grid`}
            className={`${styles.tab} ${tab === t.id ? styles.tabOn : ''}`}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'outfit' && (
        <div className={styles.filters} role="radiogroup" aria-label="의상 분류">
          {OUTFIT_FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              role="radio"
              aria-checked={outfitFilter === f.id}
              className={`${styles.filter} ${outfitFilter === f.id ? styles.filterOn : ''}`}
              onClick={() => setOutfitFilter(f.id)}
            >
              {f.label}
            </button>
          ))}
        </div>
      )}
      <div
        id={`${ids}-grid`}
        role="radiogroup"
        aria-label={tabLabel}
        aria-labelledby={`${ids}-${tab}`}
        className={styles.grid}
        data-testid="part-grid"
      >
        {tab === 'accessory' && thumb(null, '없음')}
        {options.map((o) => thumb(o.id, o.label))}
      </div>
    </div>
  );
}
