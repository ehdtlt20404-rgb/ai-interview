import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { App } from './App';
import { api, page } from './test/fixtures';
import { server } from './test/server';

describe('App nav', () => {
  it('activeNavItemHighlighted', async () => {
    server.use(api.list(() => HttpResponse.json(page([]))));
    render(
      <MemoryRouter initialEntries={['/history']}>
        <App />
      </MemoryRouter>,
    );

    const nav = screen.getByRole('navigation', { name: '주 메뉴' });
    // 메뉴 순서: 마을 → 지역 선택 → 내 캐릭터 → 이력 → 통계 → 빠른 모드 (아이콘은 장식이라 이름에 안 들어간다)
    const links = within(nav).getAllByRole('link');
    expect(links.map((l) => l.textContent)).toEqual(['🏙마을', '🗺지역 선택', '🧑내 캐릭터', '📜이력', '📊통계', '⚡빠른 모드']);
    expect(links.map((l) => within(l).getByText(/[🏙🗺🧑📜📊⚡]/u))).toHaveLength(6);
    expect(within(nav).getByRole('link', { name: '이력' })).toBeInTheDocument();

    // 현재 메뉴만 활성 (하단 픽셀 바·글로우는 active 클래스)
    const history = within(nav).getByRole('link', { name: '이력' });
    expect(history).toHaveAttribute('aria-current', 'page');
    expect(history).toHaveClass('active');
    for (const name of ['마을', '내 캐릭터', '통계', '빠른 모드']) {
      const link = within(nav).getByRole('link', { name });
      expect(link, name).not.toHaveClass('active');
      expect(link, name).not.toHaveAttribute('aria-current');
    }
    // 로고는 픽셀 폰트 그라데이션 "AI 면접 마을"
    expect(screen.getByRole('link', { name: 'AI 면접 마을 홈' })).toHaveTextContent('AI 면접 마을');

    // 다른 메뉴로 가면 활성 표시가 옮겨 간다 (빠른 모드 "/"는 정확히 일치할 때만)
    await userEvent.click(within(nav).getByRole('link', { name: '빠른 모드' }));
    expect(within(nav).getByRole('link', { name: '빠른 모드' })).toHaveClass('active');
    expect(history).not.toHaveClass('active');
  });
});
