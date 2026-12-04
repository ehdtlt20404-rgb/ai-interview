import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse } from 'msw';
import { MemoryRouter, Route, Routes, useParams } from 'react-router';
import { describe, expect, it } from 'vitest';

import { SETUP_STORAGE_KEY } from '../settings/setup';
import { SAMPLE_PROFILE, storeProfile } from '../test/profile';
import { api, errorResponse } from '../test/fixtures';
import { server } from '../test/server';
import { SetupForm } from './SetupForm';

function InterviewMarker() {
  const { id } = useParams();
  return <p>interview page {id}</p>;
}

function renderForm(path = '/') {
  const user = userEvent.setup();
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/" element={<SetupForm />} />
        <Route path="/interview/:id" element={<InterviewMarker />} />
      </Routes>
    </MemoryRouter>,
  );
  return { user };
}

const startButton = () => screen.getByRole('button', { name: '면접 시작' });
const skillInput = () => screen.getByLabelText(/기술 스택/);

describe('SetupForm', () => {
  it('startButton_disabled_whenSkillsEmpty', async () => {
    const { user } = renderForm();
    await user.click(screen.getByRole('radio', { name: /중소기업/ }));

    expect(startButton()).toBeDisabled();
    expect(screen.getByText('기술 스택을 1개 이상 추가하세요')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '+ Java' }));

    expect(startButton()).toBeEnabled();
    expect(screen.queryByText('기술 스택을 1개 이상 추가하세요')).not.toBeInTheDocument();
  });

  it('startButton_disabled_untilCompanyTierSelected', async () => {
    const { user } = renderForm();
    await user.click(screen.getByRole('button', { name: '+ Java' }));

    expect(startButton()).toBeDisabled();
    expect(screen.getByText('회사 규모를 선택하세요')).toBeInTheDocument();

    await user.click(screen.getByRole('radio', { name: /대기업/ }));
    expect(startButton()).toBeEnabled();
  });

  it('skillTag_addOnEnter_removeOnX', async () => {
    const { user } = renderForm();

    await user.type(skillInput(), 'Spring Boot{Enter}');
    await user.type(skillInput(), 'Kafka{Enter}');

    expect(screen.getByRole('button', { name: 'Spring Boot 삭제' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Kafka 삭제' })).toBeInTheDocument();
    expect(skillInput()).toHaveValue('');

    // 중복은 대소문자 무시
    await user.type(skillInput(), 'kafka{Enter}');
    expect(screen.getByText('이미 추가한 기술입니다')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Spring Boot 삭제' }));
    expect(screen.queryByRole('button', { name: 'Spring Boot 삭제' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Kafka 삭제' })).toBeInTheDocument();
  });

  it('skillTag_over30Chars_rejected', async () => {
    const { user } = renderForm();

    await user.type(skillInput(), `${'a'.repeat(31)}{Enter}`);

    expect(screen.getByText('기술 이름은 30자 이하로 입력하세요')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /삭제$/ })).not.toBeInTheDocument();
    expect(skillInput()).toHaveValue('a'.repeat(31));

    await user.clear(skillInput());
    await user.type(skillInput(), `${'b'.repeat(30)}{Enter}`);
    expect(screen.getByRole('button', { name: `${'b'.repeat(30)} 삭제` })).toBeInTheDocument();
  });

  it('resume_counterShowsLength', async () => {
    const { user } = renderForm();
    await user.click(screen.getByRole('radio', { name: /중소기업/ }));
    await user.click(screen.getByRole('button', { name: '+ Java' }));
    const resume = screen.getByLabelText(/이력 요약/);

    expect(screen.getByTestId('resume-counter')).toHaveTextContent('0 / 2000');
    await user.type(resume, '안녕하세요');
    expect(screen.getByTestId('resume-counter')).toHaveTextContent('5 / 2000');

    await user.clear(resume);
    await user.click(resume);
    await user.paste('가'.repeat(2001));
    expect(screen.getByTestId('resume-counter')).toHaveTextContent('2001 / 2000');
    expect(screen.getByText('이력 요약은 2000자 이하로 입력하세요')).toBeInTheDocument();
    expect(startButton()).toBeDisabled();
  });

  it('count_outOfRange_disablesStart', async () => {
    const { user } = renderForm();
    await user.click(screen.getByRole('radio', { name: /중소기업/ }));
    await user.click(screen.getByRole('button', { name: '+ Java' }));
    const count = screen.getByLabelText(/질문 수/);

    await user.clear(count);
    await user.type(count, '11');
    expect(screen.getByText('질문 수는 3~10 사이로 입력하세요')).toBeInTheDocument();
    expect(startButton()).toBeDisabled();

    await user.clear(count);
    await user.type(count, '3');
    expect(startButton()).toBeEnabled();
  });

  it('savedSettings_restoredFromLocalStorage', () => {
    window.localStorage.setItem(
      SETUP_STORAGE_KEY,
      JSON.stringify({
        companyTier: 'LARGE',
        career: 'Y3_5',
        skills: ['Java', 'Kafka'],
        role: '서버 개발자',
        companyName: '테스트회사',
        level: 'PRESSURE',
        count: 7,
        includeAiQuestion: false,
        resume: '이력 요약',
      }),
    );
    renderForm();

    expect(screen.getByRole('radio', { name: /대기업/ })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: '3~5년' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: '압박' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('button', { name: 'Kafka 삭제' })).toBeInTheDocument();
    expect(screen.getByLabelText('직무')).toHaveValue('서버 개발자');
    expect(screen.getByLabelText(/회사명/)).toHaveValue('테스트회사');
    expect(screen.getByLabelText(/질문 수/)).toHaveValue(7);
    expect(screen.getByRole('switch', { name: 'AI 활용 질문 포함' })).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByLabelText(/이력 요약/)).toHaveValue('이력 요약');
  });

  it('savedSettings_brokenValue_fallsBackToDefaults', () => {
    window.localStorage.setItem(SETUP_STORAGE_KEY, '{not json');
    renderForm();

    expect(screen.getByLabelText('직무')).toHaveValue('백엔드 개발자');
    expect(screen.getByLabelText(/질문 수/)).toHaveValue(5);
    expect(screen.getByRole('switch', { name: 'AI 활용 질문 포함' })).toHaveAttribute('aria-checked', 'true');
  });

  it('submit_postsAndNavigates', async () => {
    let body: unknown;
    server.use(
      api.create((b) => {
        body = b;
        return HttpResponse.json({ interviewId: 'iv-9', questions: [] });
      }),
    );
    const { user } = renderForm();

    await user.click(screen.getByRole('radio', { name: /SI\/SM/ }));
    await user.click(screen.getByRole('radio', { name: '1~3년' }));
    await user.type(skillInput(), ' JSP {Enter}');
    await user.click(screen.getByRole('button', { name: '+ Oracle' }));
    await user.click(screen.getByRole('radio', { name: '깐깐함' }));
    await user.click(startButton());

    expect(await screen.findByText('interview page iv-9')).toBeInTheDocument();
    expect(body).toEqual({
      role: '백엔드 개발자',
      jobFamily: 'IT',
      companyTier: 'SI',
      career: 'Y1_3',
      type: 'MIX',
      level: 'STRICT',
      count: 5,
      skills: ['JSP', 'Oracle'],
      companyName: null,
      includeAiQuestion: true,
      resume: null,
    });
    const saved = JSON.parse(window.localStorage.getItem(SETUP_STORAGE_KEY) ?? '{}');
    expect(saved.companyTier).toBe('SI');
    expect(saved.skills).toEqual(['JSP', 'Oracle']);
  });

  it('submit_llmError_showsMessage_andKeepsForm', async () => {
    server.use(api.create(() => errorResponse(503, 'LLM_RATE_LIMITED')));
    const { user } = renderForm();
    await user.click(screen.getByRole('radio', { name: /중소기업/ }));
    await user.click(screen.getByRole('button', { name: '+ Java' }));
    await user.click(startButton());

    expect(await screen.findByRole('alert')).toHaveTextContent('요청이 많습니다');
    expect(startButton()).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Java 삭제' })).toBeInTheDocument();
  });

  it('submit_backendDown_showsBackendMessage', async () => {
    server.use(api.create(() => new HttpResponse('<html>502 Bad Gateway</html>', { status: 502 })));
    const { user } = renderForm();
    await user.click(screen.getByRole('radio', { name: /중소기업/ }));
    await user.click(screen.getByRole('button', { name: '+ Java' }));
    await user.click(startButton());

    expect(await screen.findByRole('alert')).toHaveTextContent(
      '백엔드 서버에 연결할 수 없습니다 (localhost:8080 실행 확인)',
    );
    expect(startButton()).toBeEnabled();
  });

  it('prefillsTierFromQuery', async () => {
    // 저장된 설정보다 마을에서 고른 회사 규모가 우선
    window.localStorage.setItem(SETUP_STORAGE_KEY, JSON.stringify({ companyTier: 'LARGE', skills: ['Java'] }));
    const { user } = renderForm('/?tier=SME');

    expect(screen.getByRole('radio', { name: /중소기업/ })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: /대기업/ })).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByTestId('town-tier-badge')).toHaveTextContent('마을에서 선택됨');
    expect(startButton()).toBeEnabled();

    // 바꿀 수 있고, 바꾸면 표시가 사라진다
    await user.click(screen.getByRole('radio', { name: /SI\/SM/ }));
    expect(screen.getByRole('radio', { name: /SI\/SM/ })).toHaveAttribute('aria-checked', 'true');
    expect(screen.queryByTestId('town-tier-badge')).not.toBeInTheDocument();
  });

  it('invalidTierQuery_ignored', () => {
    window.localStorage.setItem(SETUP_STORAGE_KEY, JSON.stringify({ companyTier: 'MID' }));
    renderForm('/?tier=HUGE');

    expect(screen.getByRole('radio', { name: /중견기업/ })).toHaveAttribute('aria-checked', 'true');
    expect(screen.queryByTestId('town-tier-badge')).not.toBeInTheDocument();
  });

  it('quickModeStillStartsInterview', async () => {
    // 내 캐릭터가 있어도 빠른 모드(/)는 자기 설정만 쓴다
    storeProfile();
    window.localStorage.setItem(SETUP_STORAGE_KEY, JSON.stringify({ companyTier: 'SME', skills: ['JSP'], count: 3 }));
    let body: unknown;
    server.use(
      api.create((b) => {
        body = b;
        return HttpResponse.json({ interviewId: 'iv-quick', questions: [] });
      }),
    );
    const { user } = renderForm();

    expect(screen.getByRole('radio', { name: /중소기업/ })).toHaveAttribute('aria-checked', 'true');
    await user.type(screen.getByLabelText(/회사명/), '동네회사');
    await user.click(startButton());

    expect(await screen.findByText('interview page iv-quick')).toBeInTheDocument();
    expect(body).toMatchObject({ companyTier: 'SME', companyName: '동네회사', skills: ['JSP'], count: 3, type: 'MIX' });
  });

  it('townEntryPrefillsApplicantFromProfile', async () => {
    storeProfile();
    let body: unknown;
    server.use(
      api.create((b) => {
        body = b;
        return HttpResponse.json({ interviewId: 'iv-town', questions: [] });
      }),
    );
    const { user } = renderForm('/?tier=MID');

    expect(screen.getByRole('button', { name: 'Spring Boot 삭제' })).toBeInTheDocument();
    await user.click(startButton());

    expect(await screen.findByText('interview page iv-town')).toBeInTheDocument();
    const a = SAMPLE_PROFILE.applicant;
    expect(body).toMatchObject({
      companyTier: 'MID',
      career: a.career,
      skills: a.skills,
      role: a.role,
      level: a.level,
      count: a.count,
      includeAiQuestion: a.includeAiQuestion,
      resume: a.resume,
    });
  });
});
