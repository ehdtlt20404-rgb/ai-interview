import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AppRoutes } from '../App';
import { SetupForm } from '../components/SetupForm';
import { REGISTRY_APPEARANCE, REGISTRY_PREVIEW_MODE } from '../game/config/keys';
import { migrateV1ToV2 } from '../game/character/limezu/appearanceV2';
import { mockGames, previewGames, townGames } from '../test/phaserMock';
import { companyHandlers } from '../test/companies';
import { SAMPLE_PROFILE, readStoredProfile, storeProfile } from '../test/profile';
import { server } from '../test/server';

vi.mock('phaser', async () => (await import('../test/phaserMock')).phaserModule);

function LocationDisplay() {
  const loc = useLocation();
  return <p data-testid="location">{loc.pathname + loc.search}</p>;
}

function renderApp(path = '/character') {
  mockGames.length = 0;
  const user = userEvent.setup();
  render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
      <LocationDisplay />
    </MemoryRouter>,
  );
  return { user };
}

const location = () => screen.getByTestId('location').textContent;

/** 지원자 칸 안의 라벨 목록 (순서대로) */
function applicantLabels(root: HTMLElement): string[] {
  const fields = within(root).getByTestId('applicant-fields');
  return [...fields.querySelectorAll('label, legend, [id$="-ai-label"]')].map((el) => el.textContent?.replace(/\(.*\)/, '').trim() ?? '');
}

describe('CharacterPage', () => {
  beforeEach(() => {
    server.use(...companyHandlers);
  });

  it('firstCharacterSaveGoesToWorld', async () => {
    const { user } = renderApp();
    expect(await screen.findByRole('heading', { name: '내 캐릭터' })).toBeInTheDocument();

    // 외형
    const name = screen.getByLabelText(/이름/);
    await user.clear(name);
    await user.type(name, '동이');
    await user.click(screen.getByRole('radio', { name: '단발' }));
    await user.click(screen.getByRole('radio', { name: '안경' }));
    await user.click(screen.getByRole('radio', { name: '옷색 3' }));
    await user.click(screen.getByRole('radio', { name: '앉기(앞)' }));
    // 미리보기에 바로 반영 (React가 직접 그리지 않고 Phaser registry로 전달)
    const preview = previewGames()[0]!;
    expect(preview.registry.get(REGISTRY_APPEARANCE)).toMatchObject({ name: '동이', hairStyle: 'bob', accessory: 'glasses' });
    expect(preview.registry.get(REGISTRY_PREVIEW_MODE)).toBe('sit-front');

    // 이력서
    await user.click(screen.getByRole('tab', { name: '이력서' }));
    await user.click(screen.getByRole('button', { name: '+ Java' }));
    await user.click(screen.getByRole('radio', { name: '3~5년' }));

    await user.click(screen.getByRole('button', { name: '저장' }));

    // 처음 만든 캐릭터는 지역 선택(월드맵)으로
    await waitFor(() => expect(location()).toBe('/world'), { timeout: 4000 });
    expect(readStoredProfile()).toEqual({
      // 6-B(4) 임시: 편집은 v1 색 팔레트, 저장은 v2
      appearance: migrateV1ToV2({ name: '동이', skin: '#FAD9B8', hairStyle: 'bob', hairColor: '#2B2118', outfit: '#10B981', accessory: 'glasses' }),
      applicant: {
        career: 'Y3_5',
        skills: ['Java'],
        role: '백엔드 개발자',
        level: 'NORMAL',
        count: 5,
        includeAiQuestion: true,
        resume: '',
      },
      lastRegionId: null,
    });
    // 월드맵이 뜨고, 미리보기 게임은 정리된다 (마을 게임은 아직 없다)
    expect(await screen.findByTestId('world-map')).toBeInTheDocument();
    expect(townGames()).toHaveLength(0);
    expect(preview.destroy).toHaveBeenCalledWith(true);
  });

  it('resaveReturnsToLastRegionTown', async () => {
    storeProfile({ ...SAMPLE_PROFILE, lastRegionId: 'busan' });
    const { user } = renderApp();
    await screen.findByRole('heading', { name: '내 캐릭터' });
    await user.click(screen.getByRole('button', { name: '저장' }));
    // 이미 캐릭터가 있고 고른 지역이 있으면 그 마을로
    await waitFor(() => expect(location()).toBe('/town/busan'), { timeout: 4000 });
    expect(await screen.findByTestId('town-game')).toBeInTheDocument();
    await waitFor(() => expect(townGames()[0]!.registry.get(REGISTRY_APPEARANCE)).toMatchObject({ name: '동이' }));
  });

  it('blocksSaveWithInvalidValuesAndShowsTab', async () => {
    const { user } = renderApp();
    await screen.findByRole('heading', { name: '내 캐릭터' });

    // 이력서가 비어 있으면(스택 0개) 이력서 탭으로 안내
    await user.click(screen.getByRole('button', { name: '저장' }));
    expect(screen.getByRole('alert')).toHaveTextContent('기술 스택을 1개 이상 추가하세요');
    expect(screen.getByRole('tab', { name: '이력서' })).toHaveAttribute('aria-selected', 'true');

    // 이름 11자면 외형 탭으로 안내
    await user.click(screen.getByRole('button', { name: '+ Java' }));
    await user.click(screen.getByRole('tab', { name: '외형' }));
    const name = screen.getByLabelText(/이름/);
    await user.clear(name);
    await user.type(name, '가'.repeat(11));
    await user.click(screen.getByRole('tab', { name: '이력서' }));
    await user.click(screen.getByRole('button', { name: '저장' }));

    expect(screen.getByRole('alert')).toHaveTextContent('이름은 10자 이하로 입력하세요');
    expect(screen.getByRole('tab', { name: '외형' })).toHaveAttribute('aria-selected', 'true');
    expect(location()).toBe('/character');
    expect(readStoredProfile()).toBeNull();
  });

  it('loadsSavedProfileAndRandomKeepsName', async () => {
    storeProfile();
    const { user } = renderApp();
    await screen.findByRole('heading', { name: '내 캐릭터' });

    expect(screen.getByLabelText(/이름/)).toHaveValue('동이');
    expect(screen.getByRole('radio', { name: '단발' })).toHaveAttribute('aria-checked', 'true');
    await user.click(screen.getByRole('tab', { name: '이력서' }));
    expect(screen.getByRole('button', { name: 'Spring Boot 삭제' })).toBeInTheDocument();
    expect(screen.getByLabelText('직무')).toHaveValue(SAMPLE_PROFILE.applicant.role);

    await user.click(screen.getByRole('tab', { name: '외형' }));
    await user.click(screen.getByRole('button', { name: /랜덤/ }));
    expect(screen.getByLabelText(/이름/)).toHaveValue('동이');
    expect(previewGames()[0]!.registry.get(REGISTRY_APPEARANCE)).toMatchObject({ name: '동이' });
  });

  it('applicantFieldsSharedWithQuickMode', async () => {
    const { user } = renderApp();
    await screen.findByRole('heading', { name: '내 캐릭터' });
    await user.click(screen.getByRole('tab', { name: '이력서' }));
    const characterPanel = screen.getByRole('tabpanel');
    const characterLabels = applicantLabels(characterPanel);

    const quick = render(
      <MemoryRouter>
        <SetupForm />
      </MemoryRouter>,
    );
    const quickLabels = applicantLabels(quick.container);

    // 같은 컴포넌트, 같은 칸. 빠른 모드만 직무 옆에 회사명이 끼어 있다
    expect(characterLabels).toEqual(['경력', '기술 스택', '직무', '면접관 말투', '질문 수', 'AI 활용 질문 포함', '이력 요약']);
    expect(quickLabels.filter((l) => l !== '회사명')).toEqual(characterLabels);
    // 회사 규모·회사명은 이력서에 없다 (건물이 정함)
    expect(within(characterPanel).queryByRole('radiogroup', { name: '회사 규모' })).not.toBeInTheDocument();
    expect(within(characterPanel).queryByLabelText(/회사명/)).not.toBeInTheDocument();
    expect(within(quick.container).getByRole('radiogroup', { name: '회사 규모' })).toBeInTheDocument();
  });
});
