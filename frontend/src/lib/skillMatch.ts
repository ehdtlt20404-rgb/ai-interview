/**
 * 스택 일치 (백엔드 CompanyCatalog.matchedSkills와 같은 규칙).
 * 대소문자 무시, 같은 이름이거나 한쪽이 "다른 쪽 + 공백"으로 시작하면 일치 — Spring ↔ Spring Boot는 일치, C ↔ C++는 불일치
 */
export function skillMatches(a: string, b: string): boolean {
  const x = a.trim().toLowerCase();
  const y = b.trim().toLowerCase();
  if (!x || !y) {
    return false;
  }
  return x === y || x.startsWith(`${y} `) || y.startsWith(`${x} `);
}

export interface SkillMatch {
  skill: string;
  matched: boolean;
}

/** 필수 스택마다 내 스택과 일치하는지 (필수 스택 순서 유지) */
export function matchRequiredSkills(required: readonly string[], mine: readonly string[]): SkillMatch[] {
  return required.map((skill) => ({ skill, matched: mine.some((m) => skillMatches(skill, m)) }));
}
