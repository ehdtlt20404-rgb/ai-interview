import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { App } from './App';
import { api, page } from './test/fixtures';
import { server } from './test/server';

const renderApp = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );

describe('App nav', () => {
  it('mainNavHasNoHistoryOrStats', () => {
    renderApp('/');
    const nav = screen.getByRole('navigation', { name: '주 메뉴' });
    // 메뉴 순서: 마을 → 지역 선택 → 내 캐릭터 → 빠른 모드 (아이콘은 장식이라 이름에 안 들어간다)
    const links = within(nav).getAllByRole('link');
    expect(links.map((l) => l.textContent)).toEqual(['🏙마을', '🗺지역 선택', '🧑내 캐릭터', '⚡빠른 모드']);
    expect(links.map((l) => within(l).getByText(/[🏙🗺🧑⚡]/u))).toHaveLength(4);
    // 운영용 이력·통계·관리자 링크는 플레이어 메뉴에 없다 (관리자는 주소로만)
    for (const name of [/이력/, /통계/, /관리자/]) {
      expect(within(nav).queryByRole('link', { name })).not.toBeInTheDocument();
    }
    expect(screen.queryAllByRole('link').some((l) => l.getAttribute('href')?.startsWith('/admin'))).toBe(false);
    expect(screen.queryAllByRole('link').some((l) => ['/history', '/stats'].includes(l.getAttribute('href') ?? ''))).toBe(false);
  });

  it('activeNavItemHighlighted', async () => {
    renderApp('/');
    const nav = screen.getByRole('navigation', { name: '주 메뉴' });
    // 현재 메뉴만 활성 (하단 픽셀 바·글로우는 active 클래스). 빠른 모드 "/"는 정확히 일치할 때만
    const quick = within(nav).getByRole('link', { name: '빠른 모드' });
    expect(quick).toHaveAttribute('aria-current', 'page');
    expect(quick).toHaveClass('active');
    for (const name of ['마을', '지역 선택', '내 캐릭터']) {
      const link = within(nav).getByRole('link', { name });
      expect(link, name).not.toHaveClass('active');
      expect(link, name).not.toHaveAttribute('aria-current');
    }
    // 로고는 픽셀 폰트 그라데이션 "AI 면접 마을"
    expect(screen.getByRole('link', { name: 'AI 면접 마을 홈' })).toHaveTextContent('AI 면접 마을');

    // 다른 메뉴로 가면 활성 표시가 옮겨 간다
    await userEvent.click(within(nav).getByRole('link', { name: '내 캐릭터' }));
    expect(await within(nav).findByRole('link', { name: '내 캐릭터' })).toHaveClass('active');
    expect(quick).not.toHaveClass('active');
  });

  it('adminPagesHideGameNav', async () => {
    server.use(
      api.adminMe(() => HttpResponse.json({ authenticated: true, username: 'admin' })),
      api.adminInterviews(() => HttpResponse.json(page([]))),
      // 대시보드 통계는 이 테스트의 관심사가 아니다 (오류 응답이면 오류 문구만 뜬다)
      ...[api.adminStatsOverview, api.adminStatsBreakdown, api.adminStatsLevels, api.adminStatsLlmDaily].map((h) =>
        h(() => new HttpResponse(null, { status: 503 })),
      ),
    );
    renderApp('/admin');
    expect(await screen.findByRole('navigation', { name: '관리자 메뉴' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: '주 메뉴' })).not.toBeInTheDocument();
  });
});
