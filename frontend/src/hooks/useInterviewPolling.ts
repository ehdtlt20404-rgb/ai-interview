import { useCallback, useEffect, useState } from 'react';

import { interviewApi } from '../api/interviews';
import type { InterviewDetail } from '../api/types';

/** 폴링 간격·최대 횟수. 테스트에서만 값을 줄여 쓴다 (운영 값: 3초, 20회) */
export const POLL_SETTINGS = {
  intervalMs: 3000,
  maxAttempts: 20,
};

export interface InterviewPollingState {
  interview: InterviewDetail | null;
  error: unknown;
  /** EVALUATING이라 다음 조회를 기다리는 중 */
  polling: boolean;
  /** 최대 횟수까지 조회했는데도 EVALUATING */
  timedOut: boolean;
  /** 처음부터 다시 조회 (폴링 횟수 초기화) */
  reload: () => void;
}

interface State {
  interview: InterviewDetail | null;
  error: unknown;
  polling: boolean;
  timedOut: boolean;
}

const INITIAL: State = { interview: null, error: null, polling: false, timedOut: false };

/**
 * 면접 상세 조회. status가 EVALUATING이면 3초 간격으로 최대 20회 다시 조회한다.
 * 언마운트·id 변경·reload 시 타이머와 진행 중 요청을 정리한다.
 */
export function useInterviewPolling(interviewId: string): InterviewPollingState {
  const [state, setState] = useState<State>(INITIAL);
  const [generation, setGeneration] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let timer: number | undefined;
    let attempt = 0;

    const load = async () => {
      try {
        const detail = await interviewApi.detail(interviewId, controller.signal);
        if (controller.signal.aborted) {
          return;
        }
        if (attempt > 0 && import.meta.env.DEV) {
          console.log(`[POLL] id=${interviewId} attempt=${attempt} status=${detail.status}`);
        }
        const evaluating = detail.status === 'EVALUATING';
        const canPoll = evaluating && attempt < POLL_SETTINGS.maxAttempts;
        setState({ interview: detail, error: null, polling: canPoll, timedOut: evaluating && !canPoll });
        if (canPoll) {
          attempt += 1;
          timer = window.setTimeout(() => void load(), POLL_SETTINGS.intervalMs);
        }
      } catch (e) {
        if (!controller.signal.aborted) {
          setState((prev) => ({ ...prev, error: e, polling: false }));
        }
      }
    };
    void load();

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [interviewId, generation]);

  const reload = useCallback(() => {
    setState(INITIAL);
    setGeneration((g) => g + 1);
  }, []);

  return { ...state, reload };
}
