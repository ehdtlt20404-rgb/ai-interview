import type { QuestionDetail } from '../api/types';

export interface QuestionGroup {
  /** 화면 표시용 번호 (기본 질문 Q1.., 부모 없는 꼬리질문은 "꼬리") */
  label: string;
  question: QuestionDetail;
  followUps: QuestionDetail[];
}

/** 기본 질문 seq 순서대로, 꼬리질문은 부모 아래로. 부모를 못 찾은 꼬리질문은 단독 그룹으로 */
export function groupQuestions(questions: QuestionDetail[]): QuestionGroup[] {
  const sorted = [...questions].sort((a, b) => a.seq - b.seq);
  const baseIds = new Set(sorted.filter((q) => !q.follow).map((q) => q.id));
  const groups: QuestionGroup[] = [];
  const byId = new Map<string, QuestionGroup>();
  let baseNo = 0;
  for (const q of sorted) {
    if (q.follow && q.parentId && baseIds.has(q.parentId)) {
      byId.get(q.parentId)?.followUps.push(q);
      continue;
    }
    if (!q.follow) {
      baseNo += 1;
    }
    const group: QuestionGroup = { label: q.follow ? '꼬리' : `Q${baseNo}`, question: q, followUps: [] };
    groups.push(group);
    byId.set(q.id, group);
  }
  return groups;
}
