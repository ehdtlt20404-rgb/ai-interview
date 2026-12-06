import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { AppRoutes } from '../App';

describe('CreditsPage', () => {
  it('creditsPageListsLimezuAndKenney', () => {
    render(
      <MemoryRouter initialEntries={['/credits']}>
        <AppRoutes />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { name: 'Credits' })).toBeInTheDocument();
    const items = within(screen.getByRole('list', { name: '에셋 출처' })).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('Modern Interiors by LimeZu');
    expect(within(items[0]!).getByRole('link')).toHaveAttribute('href', 'https://limezu.itch.io/moderninteriors');
    expect(items[0]).toHaveTextContent('재배포 금지');
    expect(items[1]).toHaveTextContent('RPG Urban Pack by Kenney');
    expect(items[1]).toHaveTextContent('CC0');
  });
});
