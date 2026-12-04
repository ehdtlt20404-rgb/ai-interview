import { fnv1a } from '../../lib/hash';
import { findEligible, type PanelMember } from '../character/interviewerPanels';

export interface AssignableQuestion {
  id: string;
  category: string;
  follow: boolean;
  parentId: string | null;
}

export type AssignReason = 'followup' | 'hash' | 'fallback';

export interface Assignment {
  speakerId: string;
  reason: AssignReason;
}

/**
 * 질문할 면접관 고르기 (순수 함수, 저장 없이 새로고침해도 같은 결과).
 * - 꼬리질문: 부모 질문의 면접관 (= 직전 기본 질문의 면접관)
 * - 기본 질문: 카테고리 → 역할 규칙으로 후보를 만들고 hash(questionId) % 후보 수
 *   직전 기본 질문과 같은 사람이고 후보가 2명 이상이면 다음 후보
 * - 규칙이 없거나 맞는 역할이 없으면 패널 전원이 후보 (reason: fallback)
 */
export function assignInterviewer(
  question: AssignableQuestion,
  panel: readonly PanelMember[],
  previousBaseSpeakerId: string | null,
): Assignment {
  if (panel.length === 0) {
    throw new Error('panel is empty');
  }
  if (question.follow && previousBaseSpeakerId !== null && panel.some((m) => m.id === previousBaseSpeakerId)) {
    return { speakerId: previousBaseSpeakerId, reason: 'followup' };
  }
  const { members, matched } = findEligible(panel, question.category);
  // 꼬리질문인데 부모 화자를 모르면 부모 id로 고정 (같은 부모면 같은 사람)
  const key = question.follow && question.parentId ? question.parentId : question.id;
  let index = fnv1a(key) % members.length;
  if (!question.follow && members.length >= 2 && members[index]?.id === previousBaseSpeakerId) {
    index = (index + 1) % members.length;
  }
  return { speakerId: members[index]!.id, reason: matched ? 'hash' : 'fallback' };
}

/** 질문 목록(서버 seq 순서) 전체의 화자. 직전 기본 질문 화자를 이어 가며 계산한다 */
export function assignAll(questions: readonly AssignableQuestion[], panel: readonly PanelMember[]): Map<string, Assignment> {
  const result = new Map<string, Assignment>();
  let previousBase: string | null = null;
  for (const q of questions) {
    const parentSpeaker = q.follow && q.parentId ? (result.get(q.parentId)?.speakerId ?? previousBase) : previousBase;
    const assignment = assignInterviewer(q, panel, parentSpeaker);
    result.set(q.id, assignment);
    if (!q.follow) {
      previousBase = assignment.speakerId;
    }
  }
  return result;
}
