import { describe, expect, it } from 'vitest';

import { COMPANY_TIERS } from '../../api/types';
import {
  ACCESSORIES,
  DEFAULT_APPEARANCE,
  HAIR_COLORS,
  HAIR_STYLES,
  OUTFIT_COLORS,
  SKIN_TONES,
  isValidAppearance,
  randomAppearance,
  validateName,
  type CharacterAppearance,
} from './CharacterAppearance';
import { ANIM, DIRECTIONS, FRAME, FRAME_COUNT, SHEET_H, SHEET_W, frameOrigin, textureKeyOf } from './frames';
import { INTERVIEWER_PRESETS } from './interviewerPresets';

describe('CharacterAppearance', () => {
  it('randomAppearanceUsesOnlyAllowedOptions', () => {
    // rng 경계값(0, 1에 가까운 값, 정확히 1)도 허용 목록 밖으로 나가지 않는다
    for (const r of [0, 0.5, 0.999999, 1]) {
      const a = randomAppearance('동이', () => r);
      expect(isValidAppearance(a)).toBe(true);
      expect(a.name).toBe('동이');
    }
    const seen = { skin: new Set<string>(), hair: new Set<string>(), acc: new Set<string>() };
    for (let i = 0; i < 300; i++) {
      const a = randomAppearance();
      expect(SKIN_TONES).toContain(a.skin);
      expect(HAIR_STYLES).toContain(a.hairStyle);
      expect(HAIR_COLORS).toContain(a.hairColor);
      expect(OUTFIT_COLORS).toContain(a.outfit);
      expect(ACCESSORIES).toContain(a.accessory);
      seen.skin.add(a.skin);
      seen.hair.add(a.hairStyle);
      seen.acc.add(a.accessory);
    }
    // 고르게 섞인다 (300번이면 모든 값이 한 번은 나온다)
    expect(seen.skin.size).toBe(SKIN_TONES.length);
    expect(seen.hair.size).toBe(HAIR_STYLES.length);
    expect(seen.acc.size).toBe(ACCESSORIES.length);
  });

  it('optionCountsMatchSpec', () => {
    expect([SKIN_TONES.length, HAIR_STYLES.length, HAIR_COLORS.length, OUTFIT_COLORS.length, ACCESSORIES.length]).toEqual([
      4, 4, 6, 8, 4,
    ]);
  });

  it('rejectsNameLongerThanTen', () => {
    expect(validateName('가'.repeat(10))).toBeNull();
    expect(validateName('a')).toBeNull();
    expect(validateName('가'.repeat(11))).toBe('이름은 10자 이하로 입력하세요');
    expect(validateName('')).toBe('이름을 입력하세요');
    expect(validateName('   ')).toBe('이름을 입력하세요');
    // 앞뒤 공백은 세지 않고, 이모지는 1자
    expect(validateName(`  ${'가'.repeat(10)}  `)).toBeNull();
    expect(validateName('😀'.repeat(10))).toBeNull();
    expect(isValidAppearance({ ...DEFAULT_APPEARANCE, name: '가'.repeat(11) })).toBe(false);
  });

  it('rejectsOptionsOutsideAllowedList', () => {
    expect(isValidAppearance(DEFAULT_APPEARANCE)).toBe(true);
    expect(isValidAppearance({ ...DEFAULT_APPEARANCE, hairStyle: 'mohawk' })).toBe(false);
    expect(isValidAppearance({ ...DEFAULT_APPEARANCE, outfit: '#123456' })).toBe(false);
    expect(isValidAppearance({ ...DEFAULT_APPEARANCE, accessory: '<img>' })).toBe(false);
    expect(isValidAppearance(null)).toBe(false);
  });
});

describe('frames', () => {
  it('sameAppearanceProducesSameTextureKey', () => {
    const a: CharacterAppearance = { ...DEFAULT_APPEARANCE };
    const copy: CharacterAppearance = JSON.parse(JSON.stringify(a));
    expect(textureKeyOf(copy)).toBe(textureKeyOf(a));
    expect(textureKeyOf(a)).toMatch(/^char-[0-9a-f]{8}$/);
    // 이름은 텍스처에 안 그리므로 키도 같다
    expect(textureKeyOf({ ...a, name: '다른이름' })).toBe(textureKeyOf(a));
    // 외형이 하나라도 다르면 키가 다르다
    const keys = new Set([
      textureKeyOf(a),
      textureKeyOf({ ...a, skin: '#8A5A36' }),
      textureKeyOf({ ...a, hairStyle: 'buzz' }),
      textureKeyOf({ ...a, hairColor: '#8C8C8C' }),
      textureKeyOf({ ...a, outfit: '#EF4444' }),
      textureKeyOf({ ...a, accessory: 'tie' }),
    ]);
    expect(keys.size).toBe(6);
  });

  it('sheetHasAllFramesOnceInsideBounds', () => {
    // 4방향 × (idle 1 + walk 4) + sit-front + sit-back + nod + tilt
    expect(FRAME_COUNT).toBe(24);
    const indices = [
      ...DIRECTIONS.flatMap((d) => [FRAME.idle(d), ...[0, 1, 2, 3].map((s) => FRAME.walk(d, s))]),
      FRAME.sitFront,
      FRAME.sitBack,
      FRAME.nod,
      FRAME.tilt,
    ];
    expect(new Set(indices).size).toBe(FRAME_COUNT);
    for (const i of indices) {
      const o = frameOrigin(i);
      expect(o.x + 32).toBeLessThanOrEqual(SHEET_W);
      expect(o.y + 48).toBeLessThanOrEqual(SHEET_H);
    }
    expect([ANIM.walk('left'), ANIM.idle('up'), ANIM.sitFront, ANIM.sitBack, ANIM.nod, ANIM.tilt]).toEqual([
      'walk-left',
      'idle-up',
      'sit-front',
      'sit-back',
      'react-nod',
      'react-tilt',
    ]);
  });
});

describe('interviewerPresets', () => {
  it('everyTierHasInterviewerPreset', () => {
    for (const tier of COMPANY_TIERS) {
      const preset = INTERVIEWER_PRESETS[tier];
      expect(preset, tier).toBeDefined();
      expect(preset.tier).toBe(tier);
      expect(isValidAppearance(preset.appearance), tier).toBe(true);
    }
    const look = (tier: (typeof COMPANY_TIERS)[number]) => {
      const a = INTERVIEWER_PRESETS[tier].appearance;
      return [a.name, a.accessory, a.hairStyle];
    };
    expect(look('STARTUP')).toEqual(['박대표', 'hood', 'short']);
    expect(look('SME')).toEqual(['김팀장', 'none', 'bob']);
    expect(look('SI')).toEqual(['이부장', 'tie', 'buzz']);
    expect(look('MID')).toEqual(['최실장', 'glasses', 'short']);
    expect(look('LARGE')).toEqual(['정상무', 'tie', 'long']);
    expect(INTERVIEWER_PRESETS.LARGE.appearance.outfit).toBe('#1F2937');
    // 면접관끼리 외형이 겹치지 않는다
    expect(new Set(COMPANY_TIERS.map((t) => textureKeyOf(INTERVIEWER_PRESETS[t].appearance))).size).toBe(5);
  });
});
