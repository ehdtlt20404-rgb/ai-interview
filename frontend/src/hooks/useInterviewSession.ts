import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';

import { isApiError } from '../api/client';
import { isConnectionError, toUserMessage } from '../api/errors';
import { interviewApi } from '../api/interviews';
import type {
  CompanyTier,
  FollowUp,
  InterviewDetail,
  InterviewStatus,
  SubmitAnswerRequest,
} from '../api/types';

export const DONT_KNOW_TEXT = '모르겠습니다';

export function resultPathOf(interviewId: string): string {
  return `/interviews/${encodeURIComponent(interviewId)}/result`;
}

/** 채팅에 표시할 질문 1개 (서버 seq 순서 그대로) */
export interface ChatQuestion {
  id: string;
  category: string;
  question: string;
  follow: boolean;
  parentId: string | null;
  answer: string | null;
}

/** 실패한 요청. "다시 시도"는 이 값 그대로 다시 보낸다 */
type RetryRequest = { kind: 'answer'; body: SubmitAnswerRequest } | { kind: 'finish' };

interface ToastState {
  message: string;
  retry?: RetryRequest;
}

export interface InterviewToast {
  message: string;
  /** 있으면 "다시 시도" 버튼으로 같은 요청을 다시 보낸다 */
  retry?: () => void;
}

export type BusyKind = 'answer' | 'finish' | null;

/** 답변 제출 결과. 실패해도 토스트는 훅이 띄운다 */
export type AnswerOutcome =
  | { ok: true; questionId: string; answer: string; followUp: FollowUp | null }
  | { ok: false; questionId: string; error: unknown };

export interface InterviewSessionOptions {
  /** 종료 API 성공 후 결과 화면으로 바로 갈지 (기본 navigate). 면접실은 평가 연출 후 직접 이동 */
  afterFinish?: 'navigate' | 'stay';
}

export interface InterviewProgress {
  /** 현재 기본 질문 번호 (꼬리질문이면 부모 번호, 전부 답했으면 total) */
  current: number;
  total: number;
}

function toChatQuestions(detail: InterviewDetail): ChatQuestion[] {
  return [...detail.questions]
    .sort((a, b) => a.seq - b.seq)
    .map((q) => ({
      id: q.id,
      category: q.category,
      question: q.question,
      follow: q.follow,
      parentId: q.parentId,
      answer: q.answer,
    }));
}

function computeProgress(questions: ChatQuestion[], current: ChatQuestion | null): InterviewProgress {
  const base = questions.filter((q) => !q.follow);
  const total = base.length;
  if (current === null) {
    return { current: total, total };
  }
  const baseId = current.follow ? current.parentId : current.id;
  const index = base.findIndex((q) => q.id === baseId);
  return { current: index < 0 ? total : index + 1, total };
}

/**
 * 면접 진행 상태 (빠른 모드 채팅과 면접실이 같이 쓴다).
 * 서버(GET 상세)가 기준이고, 화면은 질문 목록 + 첫 미답변 질문으로 그린다.
 * 새로고침·충돌 시 resync()로 서버 상태를 다시 읽는다. interviewId가 null이면(면접 생성 전) 아무것도 읽지 않는다.
 */
export function useInterviewSession(interviewId: string | null, options: InterviewSessionOptions = {}) {
  const afterFinish = options.afterFinish ?? 'navigate';
  const navigate = useNavigate();
  const [questions, setQuestions] = useState<ChatQuestion[]>([]);
  /** 마지막으로 첫 로드가 끝난 id. 지금 id와 다르면 로딩 중 */
  const [loadedId, setLoadedId] = useState<string | null>(null);
  const loading = interviewId !== null && loadedId !== interviewId;
  const [tier, setTier] = useState<CompanyTier | null>(null);
  /** 카탈로그 회사로 시작한 면접이면 그 id (마을 복귀 위치) */
  const [companyId, setCompanyId] = useState<string | null>(null);
  const [status, setStatus] = useState<InterviewStatus | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState<BusyKind>(null);
  const [draft, setDraft] = useState('');
  const [toast, setToast] = useState<ToastState | null>(null);
  /** 화면이 스크롤해야 할 질문 id (INTERVIEW_INCOMPLETE 등). 소비 후 clearScrollTarget */
  const [scrollTarget, setScrollTarget] = useState<string | null>(null);
  const busyRef = useRef(false);

  const id = interviewId ?? '';
  const resultPath = resultPathOf(id);

  const applyDetail = useCallback(
    (detail: InterviewDetail): ChatQuestion[] | null => {
      if (detail.status === 'FINISHED' || detail.status === 'EVALUATING') {
        navigate(resultPath, { replace: true });
        return null;
      }
      const next = toChatQuestions(detail);
      setQuestions(next);
      setTier(detail.context.companyTier);
      setCompanyId(detail.context.companyId ?? null);
      setStatus(detail.status);
      setLoadError(null);
      return next;
    },
    [navigate, resultPath],
  );

  /** 서버 상세로 상태 재구성. 실패하면 토스트만 */
  const resync = useCallback(async (): Promise<ChatQuestion[] | null> => {
    try {
      return applyDetail(await interviewApi.detail(id));
    } catch (e) {
      setToast({ message: toUserMessage(e) });
      return null;
    }
  }, [applyDetail, id]);

  // 진입 시 1회 로드 (새로고침 복구)
  useEffect(() => {
    if (interviewId === null) {
      return undefined;
    }
    const controller = new AbortController();
    const cancelled = () => controller.signal.aborted;
    interviewApi
      .detail(interviewId, controller.signal)
      .then((detail) => {
        if (!cancelled()) {
          applyDetail(detail);
        }
      })
      .catch((e: unknown) => {
        if (!cancelled()) {
          setLoadError(toUserMessage(e));
        }
      })
      .finally(() => {
        if (!cancelled()) {
          setLoadedId(interviewId);
        }
      });
    return () => controller.abort();
  }, [applyDetail, interviewId]);

  const current = useMemo(() => questions.find((q) => q.answer === null) ?? null, [questions]);
  const progress = useMemo(() => computeProgress(questions, current), [questions, current]);

  /** 공통 에러 처리. retry는 LLM 일시 오류일 때 같은 요청 재전송용 */
  const handleError = useCallback(
    async (e: unknown, retry: RetryRequest) => {
      if (!isApiError(e)) {
        setToast({ message: toUserMessage(e) });
        return;
      }
      if (isConnectionError(e)) {
        // 입력은 그대로 두고, 같은 요청을 다시 보낼 수 있게 한다
        setToast({ message: `${toUserMessage(e)}. 입력한 내용은 그대로 있습니다`, retry });
        return;
      }
      switch (e.code) {
        case 'LLM_API_ERROR':
        case 'LLM_PARSE_ERROR':
          setToast({ message: toUserMessage(e), retry });
          return;
        case 'LLM_RATE_LIMITED':
          setToast({ message: toUserMessage(e) });
          return;
        case 'ALREADY_ANSWERED':
        case 'CONCURRENT_UPDATE':
        case 'INTERVIEW_NOT_IN_PROGRESS':
          setToast({ message: '면접 상태가 바뀌어 다시 불러왔습니다' });
          await resync();
          return;
        case 'INTERVIEW_INCOMPLETE': {
          const synced = await resync();
          const firstUnanswered = synced?.find((q) => q.answer === null);
          setToast({ message: '답변하지 않은 질문이 있습니다' });
          if (firstUnanswered) {
            setScrollTarget(firstUnanswered.id);
          }
          return;
        }
        case 'INTERVIEW_ALREADY_FINISHED':
          navigate(resultPath, { replace: true });
          return;
        default:
          setToast({ message: toUserMessage(e) });
      }
    },
    [navigate, resultPath, resync],
  );

  const sendAnswer = useCallback(
    async (body: SubmitAnswerRequest): Promise<AnswerOutcome | null> => {
      if (busyRef.current) {
        return null;
      }
      busyRef.current = true;
      setBusy('answer');
      setToast(null);
      try {
        const res = await interviewApi.answer(id, body);
        setQuestions((prev) => {
          const answered = prev.map((q) => (q.id === body.questionId ? { ...q, answer: body.answer } : q));
          const followUp = res.followUp;
          if (!followUp || answered.some((q) => q.id === followUp.id)) {
            return answered;
          }
          const index = answered.findIndex((q) => q.id === body.questionId);
          const parent = answered[index];
          const inserted: ChatQuestion = {
            id: followUp.id,
            category: parent?.category ?? '',
            question: followUp.question,
            follow: true,
            parentId: body.questionId,
            answer: null,
          };
          return [...answered.slice(0, index + 1), inserted, ...answered.slice(index + 1)];
        });
        setDraft('');
        busyRef.current = false;
        setBusy(null);
        return { ok: true, questionId: body.questionId, answer: body.answer, followUp: res.followUp };
      } catch (e) {
        busyRef.current = false;
        setBusy(null);
        await handleError(e, { kind: 'answer', body });
        return { ok: false, questionId: body.questionId, error: e };
      }
    },
    [handleError, id],
  );

  /** 현재 질문에 답변 제출. text가 없으면 입력창 내용(draft) */
  const submitAnswer = useCallback(
    async (text?: string): Promise<AnswerOutcome | null> => {
      const answer = (text ?? draft).trim();
      if (!current || !answer) {
        return null;
      }
      return sendAnswer({ questionId: current.id, answer });
    },
    [current, draft, sendAnswer],
  );

  /** 면접 종료(평가). 성공하면 true */
  const finish = useCallback(async (): Promise<boolean> => {
    if (busyRef.current) {
      return false;
    }
    busyRef.current = true;
    setBusy('finish');
    setToast(null);
    try {
      await interviewApi.finish(id);
    } catch (e) {
      busyRef.current = false;
      setBusy(null);
      await handleError(e, { kind: 'finish' });
      return false;
    }
    busyRef.current = false;
    setBusy(null);
    if (afterFinish === 'navigate') {
      navigate(resultPath);
    }
    return true;
  }, [afterFinish, handleError, id, navigate, resultPath]);

  /** 토스트의 "다시 시도": 실패한 요청을 같은 본문으로 재전송 */
  const retry = useCallback(() => {
    const request = toast?.retry;
    if (!request) {
      return;
    }
    if (request.kind === 'answer') {
      void sendAnswer(request.body);
    } else {
      void finish();
    }
  }, [toast, sendAnswer, finish]);

  const toastView: InterviewToast | null = toast
    ? { message: toast.message, retry: toast.retry ? retry : undefined }
    : null;

  return {
    loading,
    loadError,
    tier,
    companyId,
    status,
    questions,
    current,
    progress,
    busy,
    draft,
    setDraft,
    toast: toastView,
    dismissToast: useCallback(() => setToast(null), []),
    scrollTarget,
    clearScrollTarget: useCallback(() => setScrollTarget(null), []),
    submitAnswer,
    finish,
    resync,
  };
}
