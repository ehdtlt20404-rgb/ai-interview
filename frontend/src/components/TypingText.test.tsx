import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { mockMatchMedia } from '../test/matchMedia';
import { TYPING_INTERVAL_MS, TypingText } from './TypingText';

const TEXT = '격리 수준을 설명해 주세요';

describe('TypingText', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mockMatchMedia(false);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const visibleText = (container: HTMLElement) =>
    container.querySelector('[aria-hidden="true"]')?.textContent ?? container.textContent;

  it('typing_revealsOneCharPer20ms', () => {
    const { container } = render(<TypingText text={TEXT} animate />);

    expect(visibleText(container)).toBe('');
    act(() => vi.advanceTimersByTime(TYPING_INTERVAL_MS * 3));
    expect(visibleText(container)).toBe(TEXT.slice(0, 3));
    // 스크린리더용 전체 문장은 처음부터 있음
    expect(screen.getByText(TEXT)).toHaveClass('visually-hidden');

    act(() => vi.advanceTimersByTime(TYPING_INTERVAL_MS * TEXT.length));
    expect(container.textContent).toBe(TEXT);
  });

  it('typing_clickShowsFullTextImmediately', () => {
    const { container } = render(<TypingText text={TEXT} animate />);
    act(() => vi.advanceTimersByTime(TYPING_INTERVAL_MS * 2));

    fireEvent.click(screen.getByTitle('클릭하면 전체 표시'));

    expect(container.textContent).toBe(TEXT);
  });

  it('typing_disabled_whenReducedMotion', () => {
    mockMatchMedia(true);
    const { container } = render(<TypingText text={TEXT} animate />);

    expect(container.textContent).toBe(TEXT);
  });

  it('typing_disabled_whenNotAnimated', () => {
    const { container } = render(<TypingText text={TEXT} animate={false} />);

    expect(container.textContent).toBe(TEXT);
  });
});
