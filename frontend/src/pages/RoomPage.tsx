import * as Phaser from 'phaser';
import { useCallback, useEffect, useId, useMemo, useReducer, useRef, useState, type KeyboardEvent } from 'react';
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router';

import { toUserMessage } from '../api/errors';
import { interviewApi } from '../api/interviews';
import { LIMITS, type CompanyTier } from '../api/types';
import { Toast } from '../components/Toast';
import { tierInfo } from '../game/config/buildings';
import { INTERVIEWER_PANELS, ROLE_LABEL, type PanelMember } from '../game/character/interviewerPanels';
import { toProceduralLook } from '../game/character/limezu/proceduralLook';
import { validateApplicant } from '../game/profile/ApplicantProfile';
import { loadProfile, type StoredProfile } from '../game/profile/profileStorage';
import { assignAll, type Assignment } from '../game/room/assignInterviewer';
import { createRoomGameConfig } from '../game/room/roomConfig';
import { reactionForLevel, roomBus, shortenForBubble, type RoomEventMap } from '../game/room/roomEvents';
import { INITIAL_ROOM_STATE, canAnswer, roomReducer, type RoomPhase } from '../game/room/roomMachine';
import {
  ANSWER_THINK_LABEL,
  APOLOGY_TEXT,
  FAREWELL_TEXT,
  LOADING_THINK_LABEL,
  ROOM_TIMINGS,
  greetingText,
} from '../game/room/roomScript';
import { DONT_KNOW_TEXT, resultPathOf, useInterviewSession, type ChatQuestion } from '../hooks/useInterviewSession';
import { useInterviewPolling } from '../hooks/useInterviewPolling';
import { devLog } from '../lib/devLog';
import { parseTier } from '../lib/tier';
import { toCreateRequest } from '../settings/setup';
import styles from './RoomPage.module.css';

type Session = ReturnType<typeof useInterviewSession>;

/** 마을 채용공고 카드에서 넘어온 회사 id (형식만 확인, 실제 존재 여부는 서버가 판단) */
function parseCompanyId(value: string | null): string | null {
  return value && /^[a-z0-9-]{1,50}$/.test(value) ? value : null;
}

/**
 * /room/new?tier=&company= (새 면접) 와 /room/:id (진행 중 복구). 생성 후 URL만 바뀌고 장면은 그대로 이어 간다.
 * company가 있으면 서버가 그 회사 채용공고로 질문을 만든다
 */
export default function RoomPage() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const [entry] = useState(() => ({
    isNew: id === 'new',
    tier: parseTier(params.get('tier')),
    companyId: parseCompanyId(params.get('company')),
    profile: loadProfile(),
  }));

  if (entry.isNew) {
    if (!entry.tier) {
      return <Navigate to="/town" replace />;
    }
    const applicantOk = Object.keys(validateApplicant(entry.profile.profile.applicant)).length === 0;
    if (!entry.profile.exists || !applicantOk) {
      return <Navigate to="/character" replace />;
    }
  }
  return (
    <RoomSession
      routeId={id}
      newTier={entry.isNew ? entry.tier : null}
      newCompanyId={entry.isNew ? entry.companyId : null}
      profile={entry.profile.profile}
    />
  );
}

interface SessionProps {
  routeId: string;
  newTier: CompanyTier | null;
  newCompanyId: string | null;
  profile: StoredProfile;
}

function RoomSession({ routeId, newTier, newCompanyId, profile }: SessionProps) {
  const interviewId = routeId === 'new' ? null : routeId;
  const session = useInterviewSession(interviewId, { afterFinish: 'stay' });
  const tier = newTier ?? session.tier;

  if (!tier) {
    return (
      <main className={styles.page}>
        {session.loadError ? (
          <p className={styles.notice} role="alert">
            {session.loadError}
          </p>
        ) : (
          <p className={styles.notice}>면접실을 준비하고 있습니다…</p>
        )}
      </main>
    );
  }
  return (
    <RoomStage
      tier={tier}
      companyId={newCompanyId ?? session.companyId}
      isNew={newTier !== null}
      interviewId={interviewId}
      session={session}
      profile={profile}
    />
  );
}

const STATUS_TEXT: Partial<Record<RoomPhase, string>> = {
  ENTERING: '면접실에 들어가고 있습니다',
  GREETING: '면접관이 인사하고 있습니다',
  LOADING: '면접관이 서류를 검토하고 있습니다',
  LOAD_FAILED: '면접을 시작하지 못했습니다',
  ASKING: '면접관이 질문하고 있습니다 (Enter 또는 화면 클릭으로 바로 보기)',
  WAITING_ANSWER: '답변을 입력하세요 (Enter 제출, Shift+Enter 줄바꿈)',
  SUBMITTING: '면접관이 답변을 보고 있습니다',
  REACTING: '면접관이 답변을 보고 있습니다',
  FINISH_READY: '모든 질문에 답했습니다',
  EVALUATING: '결과를 정리하고 있습니다',
  DONE: '결과 화면으로 이동합니다',
};

/** 질문이 화면에 나온 뒤의 상태 (대화기록에 현재 질문을 보여 줄지) */
const QUESTION_SHOWN: readonly RoomPhase[] = ['ASKING', 'WAITING_ANSWER', 'SUBMITTING'];

interface StageProps {
  tier: CompanyTier;
  /** 카탈로그 회사 (없으면 규모만으로 면접) */
  companyId: string | null;
  isNew: boolean;
  interviewId: string | null;
  session: Session;
  profile: StoredProfile;
}

function RoomStage({ tier, companyId, isNew, interviewId, session, profile }: StageProps) {
  const navigate = useNavigate();
  const ids = useId();
  const panel = INTERVIEWER_PANELS[tier];
  const lead = panel[0] as PanelMember;
  const appearance = profile.appearance;

  const [room, dispatch] = useReducer(roomReducer, INITIAL_ROOM_STATE);
  const [roomToast, setRoomToast] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [exitOpen, setExitOpen] = useState(false);
  const [finishOk, setFinishOk] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const { current, questions } = session;
  const assignments = useMemo(() => assignAll(questions, panel), [questions, panel]);

  // 이벤트 리스너·타이머에서 읽는 최신 값
  const phaseRef = useRef(room.phase);
  const currentRef = useRef<ChatQuestion | null>(current);
  const assignmentsRef = useRef<Map<string, Assignment>>(assignments);
  const finishRef = useRef(session.finish);
  const asked = useRef<{ questionId: string; speakerId: string } | null>(null);
  const creating = useRef(false);
  useEffect(() => {
    phaseRef.current = room.phase;
    currentRef.current = current;
    assignmentsRef.current = assignments;
    finishRef.current = session.finish;
  });

  // ===== Phaser 게임: 마운트 1회, 언마운트 시 정리 =====
  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return undefined;
    }
    // 6-B(4) 임시: 면접실은 아직 코드 생성 캐릭터 (7에서 LimeZu로)
    const game = new Phaser.Game(createRoomGameConfig(container, { tier, panel, appearance: toProceduralLook(appearance) }));
    return () => game.destroy(true);
  }, [tier, panel, appearance]);

  // ===== Phaser → React 이벤트 =====
  useEffect(() => {
    let greetTimer: number | undefined;
    const onReady = () => dispatch({ type: 'FADE_DONE', greet: isNew });
    const onTypingDone = ({ speakerId }: RoomEventMap['room:typing-done']) => {
      if (phaseRef.current === 'GREETING') {
        greetTimer = window.setTimeout(() => dispatch({ type: 'GREETED' }), ROOM_TIMINGS.greetPauseMs);
      } else if (phaseRef.current === 'ASKING' && speakerId === asked.current?.speakerId) {
        dispatch({ type: 'TYPING_DONE' });
      }
    };
    const onOpenHistory = () => setHistoryOpen(true);
    roomBus.on('room:ready', onReady);
    roomBus.on('room:typing-done', onTypingDone);
    roomBus.on('room:open-history', onOpenHistory);
    return () => {
      window.clearTimeout(greetTimer);
      roomBus.off('room:ready', onReady);
      roomBus.off('room:typing-done', onTypingDone);
      roomBus.off('room:open-history', onOpenHistory);
    };
  }, [isNew]);

  // ===== 상태 로그 =====
  useEffect(() => {
    if (room.previous) {
      devLog(`[ROOM] state from=${room.previous} to=${room.phase} event=${room.event}`);
    }
  }, [room]);

  // ===== 상태별 연출 =====
  useEffect(() => {
    if (room.phase !== 'ENTERING') {
      return undefined;
    }
    const timer = window.setTimeout(() => dispatch({ type: 'FADE_DONE', greet: isNew }), ROOM_TIMINGS.enterTimeoutMs);
    return () => window.clearTimeout(timer);
  }, [room.phase, isNew]);

  useEffect(() => {
    if (room.phase === 'GREETING') {
      roomBus.emit('room:say', { speakerId: lead.id, text: greetingText(appearance.name), tag: null });
    } else if (room.phase === 'LOADING') {
      roomBus.emit('room:think', { speakerId: lead.id, label: LOADING_THINK_LABEL });
    } else if (room.phase === 'FINISH_READY') {
      roomBus.emit('room:say', { speakerId: lead.id, text: FAREWELL_TEXT, tag: null });
    }
  }, [room.phase, lead.id, appearance.name]);

  // 새 면접 생성 → URL을 /room/{id}로 교체 (장면은 유지)
  useEffect(() => {
    if (room.phase !== 'LOADING' || !isNew || interviewId !== null || creating.current) {
      return;
    }
    creating.current = true;
    const base = toCreateRequest({ ...profile.applicant, companyTier: tier, companyName: '' });
    const request = companyId ? { ...base, companyId } : base;
    interviewApi
      .create(request)
      .then((res) => navigate(`/room/${encodeURIComponent(res.interviewId)}`, { replace: true }))
      .catch((e: unknown) => {
        creating.current = false;
        setRoomToast(toUserMessage(e));
        roomBus.emit('room:say', { speakerId: lead.id, text: APOLOGY_TEXT, tag: null });
        dispatch({ type: 'LOAD_FAILED' });
      });
  }, [room.phase, isNew, interviewId, profile.applicant, tier, companyId, navigate, lead.id]);

  // 상세 로드 완료 (생성 직후 또는 새로고침 복구)
  useEffect(() => {
    if (room.phase !== 'LOADING' || interviewId === null || session.loading) {
      return;
    }
    if (session.loadError) {
      dispatch({ type: 'LOAD_FAILED' });
      return;
    }
    if (!isNew) {
      const answered = questions.filter((q) => q.answer !== null).length;
      devLog(`[ROOM] restore id=${interviewId} status=${session.status} answered=${answered} total=${questions.length}`);
    }
    dispatch({ type: 'LOADED', hasQuestion: current !== null });
  }, [room.phase, interviewId, session.loading, session.loadError, session.status, isNew, questions, current]);

  // 질문: 배정된 면접관이 말풍선으로
  useEffect(() => {
    if (room.phase !== 'ASKING') {
      return;
    }
    const q = currentRef.current;
    if (!q) {
      return;
    }
    const a = assignmentsRef.current.get(q.id) ?? { speakerId: lead.id, reason: 'fallback' };
    asked.current = { questionId: q.id, speakerId: a.speakerId };
    devLog(`[ROOM] assign qid=${q.id} category=${q.category} speaker=${a.speakerId} reason=${a.reason}`);
    roomBus.emit('room:say', { speakerId: a.speakerId, text: q.question, tag: q.follow ? '꼬리질문' : q.category });
  }, [room.phase, room.askCount, lead.id]);

  // 답변 대기 중 서버 상태가 바뀌면(충돌 재동기화 등) 다시 묻는다
  useEffect(() => {
    if (room.phase === 'WAITING_ANSWER' && current?.id !== asked.current?.questionId) {
      dispatch({ type: 'SYNCED', hasQuestion: current !== null });
    }
  }, [room.phase, current]);

  useEffect(() => {
    if (room.phase === 'WAITING_ANSWER') {
      textareaRef.current?.focus();
    }
  }, [room.phase]);

  useEffect(() => {
    if (room.phase !== 'REACTING') {
      return undefined;
    }
    const timer = window.setTimeout(
      () => dispatch({ type: 'REACT_DONE', hasQuestion: currentRef.current !== null }),
      ROOM_TIMINGS.reactMs,
    );
    return () => window.clearTimeout(timer);
  }, [room.phase]);

  // 평가: 면접관 전원 메모 + 종료 API
  useEffect(() => {
    if (room.phase !== 'EVALUATING') {
      return undefined;
    }
    const memo = () => panel.forEach((m) => roomBus.emit('room:react', { speakerId: m.id, kind: 'memo' }));
    memo();
    const timer = window.setInterval(memo, ROOM_TIMINGS.evaluatingMemoMs);
    void finishRef.current().then((ok) => {
      if (ok) {
        setFinishOk(true);
      } else {
        dispatch({ type: 'FINISH_FAILED' });
      }
    });
    return () => window.clearInterval(timer);
  }, [room.phase, panel]);

  const onEvaluated = useCallback(() => dispatch({ type: 'EVALUATED' }), []);

  useEffect(() => {
    if (room.phase === 'DONE' && interviewId) {
      navigate(resultPathOf(interviewId));
    }
  }, [room.phase, interviewId, navigate]);

  // 타이핑 중 Enter → 즉시 완성 (입력창 안의 Enter는 제출)
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Enter' || e.isComposing || (e.target instanceof HTMLElement && e.target.tagName === 'TEXTAREA')) {
        return;
      }
      roomBus.emit('room:skip-typing', {});
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  // ===== 답변 =====
  const submit = async (text: string) => {
    const answer = text.trim();
    const q = current;
    const target = asked.current;
    if (!canAnswer(room.phase) || !q || !answer || !target || target.questionId !== q.id) {
      return;
    }
    dispatch({ type: 'SUBMIT' });
    roomBus.emit('room:player-say', { text: shortenForBubble(answer) });
    roomBus.emit('room:think', { speakerId: target.speakerId, label: ANSWER_THINK_LABEL });

    const outcome = await session.submitAnswer(answer);
    if (!outcome || !outcome.ok) {
      if (outcome) {
        roomBus.emit('room:say', { speakerId: target.speakerId, text: APOLOGY_TEXT, tag: null });
      }
      dispatch({ type: 'SUBMIT_FAILED' });
      return;
    }
    // 답변 응답에는 수준(level)이 없어 상세에서 읽는다. 꼬리질문 답변은 분류하지 않으므로 생략
    let level: string | null = null;
    if (!q.follow && interviewId) {
      try {
        const detail = await interviewApi.detail(interviewId);
        level = detail.questions.find((d) => d.id === q.id)?.answerLevel ?? null;
      } catch {
        level = null;
      }
    }
    const kind = reactionForLevel(level);
    devLog(`[ROOM] react speaker=${target.speakerId} kind=${kind} level=${level ?? '-'}`);
    roomBus.emit('room:react', { speakerId: target.speakerId, kind });
    dispatch({ type: 'SUBMIT_OK' });
  };

  const onTextareaKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) {
      return;
    }
    e.preventDefault();
    void submit(session.draft);
  };

  const retryLoad = async () => {
    setRoomToast(null);
    if (interviewId !== null) {
      await session.resync();
    }
    dispatch({ type: 'RETRY_LOAD' });
  };

  // ===== 화면 =====
  const answerable = canAnswer(room.phase) && current !== null;
  const followCount = questions.filter((q) => q.follow).length;
  const loaded = interviewId !== null && !session.loading && questions.length > 0;
  const toastMessage = roomToast ?? session.toast?.message ?? (room.phase === 'LOAD_FAILED' ? session.loadError : null);
  const speakerOf = (qid: string) => panel.find((m) => m.id === assignments.get(qid)?.speakerId);
  const history = questions.filter(
    (q) => q.answer !== null || (q.id === current?.id && QUESTION_SHOWN.includes(room.phase)),
  );
  const building = tierInfo(tier);

  return (
    <main className={styles.page}>
      {toastMessage && (
        <Toast
          placement="top"
          message={toastMessage}
          onClose={() => {
            setRoomToast(null);
            session.dismissToast();
          }}
        />
      )}

      <div className={styles.topBar}>
        <h1 className={styles.title}>{building?.label ?? tier} 면접실</h1>
        {loaded && (
          <p className={styles.progress} data-testid="room-progress">
            기본 질문 {session.progress.current} / {session.progress.total}
            {followCount > 0 && <span className={styles.follow}> · 꼬리질문 {followCount}개</span>}
          </p>
        )}
        <div className={styles.topActions}>
          <button
            type="button"
            className={styles.ghost}
            aria-expanded={historyOpen}
            aria-controls={`${ids}-history`}
            onClick={() => setHistoryOpen((v) => !v)}
          >
            대화기록
          </button>
          <button type="button" className={styles.ghost} onClick={() => setExitOpen(true)}>
            나가기
          </button>
        </div>
      </div>

      <div className={styles.stageRow}>
        <div ref={containerRef} className={styles.stage} data-testid="room-game" />
        {historyOpen && (
          <aside id={`${ids}-history`} className={styles.history} aria-label="대화기록">
            <div className={styles.historyHead}>
              <h2>대화기록</h2>
              <button type="button" className={styles.close} aria-label="대화기록 닫기" onClick={() => setHistoryOpen(false)}>
                ×
              </button>
            </div>
            {history.length === 0 ? (
              <p className={styles.empty}>아직 질문이 없습니다</p>
            ) : (
              <ol className={styles.log}>
                {history.map((q) => {
                  const speaker = speakerOf(q.id);
                  return (
                    <li key={q.id} className={q.follow ? styles.followItem : undefined}>
                      <p className={styles.who}>
                        {speaker ? `${speaker.appearance.name} · ${ROLE_LABEL[speaker.role]}` : '면접관'}
                        <span className={styles.tag}>{q.follow ? '꼬리질문' : q.category}</span>
                      </p>
                      <p className={styles.q}>{q.question}</p>
                      {q.answer !== null && (
                        <p className={styles.a}>
                          <span className={styles.me}>{appearance.name}</span> {q.answer}
                        </p>
                      )}
                    </li>
                  );
                })}
              </ol>
            )}
          </aside>
        )}
      </div>

      <section className={styles.controls} aria-label="답변">
        <p className={styles.status} data-testid="room-status">
          {STATUS_TEXT[room.phase]}
        </p>
        {room.phase === 'LOAD_FAILED' && (
          <button type="button" className={styles.primary} onClick={() => void retryLoad()}>
            다시 시도
          </button>
        )}
        {(room.phase === 'FINISH_READY' || room.phase === 'EVALUATING') && (
          <button
            type="button"
            className={styles.primary}
            disabled={room.phase !== 'FINISH_READY'}
            onClick={() => dispatch({ type: 'FINISH' })}
          >
            면접 종료
          </button>
        )}
        {finishOk && interviewId && room.phase === 'EVALUATING' && (
          <EvaluationWatcher interviewId={interviewId} onDone={onEvaluated} />
        )}
        <div className={styles.answerRow}>
          <textarea
            ref={textareaRef}
            className={styles.textarea}
            aria-label="답변"
            rows={3}
            maxLength={LIMITS.answerMax}
            placeholder={answerable ? '답변을 입력하세요' : '질문이 끝나면 입력할 수 있습니다'}
            value={session.draft}
            disabled={!answerable}
            onChange={(e) => session.setDraft(e.target.value)}
            onKeyDown={onTextareaKeyDown}
          />
          <div className={styles.answerButtons}>
            <button type="button" className={styles.ghost} disabled={!answerable} onClick={() => void submit(DONT_KNOW_TEXT)}>
              {DONT_KNOW_TEXT}
            </button>
            <button
              type="button"
              className={styles.primary}
              disabled={!answerable || session.draft.trim().length === 0}
              onClick={() => void submit(session.draft)}
            >
              답변 제출
            </button>
          </div>
        </div>
        <p className={styles.counter}>
          {session.draft.length} / {LIMITS.answerMax}
        </p>
      </section>

      {exitOpen && (
        <ExitDialog
          onCancel={() => setExitOpen(false)}
          onConfirm={() => navigate(`/town?from=${encodeURIComponent(companyId ?? tier)}`)}
        />
      )}
    </main>
  );
}

/** 평가 결과가 나올 때까지 기존 폴링 훅으로 확인 */
function EvaluationWatcher({ interviewId, onDone }: { interviewId: string; onDone: () => void }) {
  const { interview, timedOut, error } = useInterviewPolling(interviewId);
  const done = Boolean((interview && interview.status !== 'EVALUATING') || timedOut || error);
  useEffect(() => {
    if (done) {
      onDone();
    }
  }, [done, onDone]);
  return null;
}

function ExitDialog({ onCancel, onConfirm }: { onCancel: () => void; onConfirm: () => void }) {
  const titleId = useId();
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCancel();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onCancel]);
  return (
    <div className={styles.backdrop}>
      <div className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <h2 id={titleId}>면접실을 나갈까요?</h2>
        <p>진행 중인 면접은 이력에 그대로 남고, 마을의 건물 앞으로 돌아갑니다.</p>
        <div className={styles.dialogActions}>
          <button type="button" className={styles.ghost} onClick={onCancel} autoFocus>
            계속하기
          </button>
          <button type="button" className={styles.danger} onClick={onConfirm}>
            나가기
          </button>
        </div>
      </div>
    </div>
  );
}
