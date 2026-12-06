import { HttpResponse, http } from 'msw';

import type {
  ErrorCode,
  InterviewDetail,
  InterviewStatus,
  InterviewSummary,
  PageResponse,
  QuestionDetail,
} from '../api/types';

export const INTERVIEW_ID = 'iv-1';

type Q = Pick<QuestionDetail, 'id'> & Partial<QuestionDetail>;

/** 질문 목록으로 상세 응답 생성. seq는 배열 순서 */
export function detail(questions: Q[], status: InterviewStatus = 'IN_PROGRESS'): InterviewDetail {
  return {
    id: INTERVIEW_ID,
    status,
    createdAt: '2026-12-04T10:00:00',
    finishedAt: status === 'FINISHED' ? '2026-12-04T10:20:00' : null,
    passScore: 70,
    context: {
      role: '백엔드 개발자',
      jobFamily: 'IT',
      companyTier: 'SME',
      skills: ['Java', 'Spring MVC'],
      companyName: null,
      career: 'Y1_3',
      type: 'MIX',
      level: 'NORMAL',
      count: questions.filter((q) => !q.follow).length,
      includeAiQuestion: true,
    },
    questions: questions.map((q, i) => ({
      seq: i + 1,
      category: '기술',
      question: `질문 ${q.id}`,
      intent: '의도',
      follow: false,
      parentId: null,
      answer: null,
      answeredAt: null,
      answerLevel: null,
      answerGap: null,
      score: null,
      feedback: null,
      better: null,
      ...q,
    })),
    result:
      status === 'FINISHED'
        ? { total: 78, pass: true, summary: '전반적으로 좋았습니다', strengths: [], weaknesses: [] }
        : null,
  };
}

/** 기본 질문 q1~q3, 모두 미답변 */
export const THREE_QUESTIONS: Q[] = [
  { id: 'q1', question: 'JPA N+1 문제를 설명해 주세요' },
  { id: 'q2', question: '트랜잭션 격리 수준을 설명해 주세요', category: '기술' },
  { id: 'q3', question: '갈등을 해결한 경험이 있나요?', category: '경험' },
];

export function errorResponse(status: number, code: ErrorCode, message = '오류') {
  return HttpResponse.json({ code, message }, { status });
}

export const api = {
  detail: (resolver: () => Response | Promise<Response>) => http.get('*/api/interviews/:id', resolver),
  answer: (resolver: (body: unknown) => Response | Promise<Response>) =>
    http.post('*/api/interviews/:id/answers', async ({ request }) => resolver(await request.json())),
  finish: (resolver: () => Response | Promise<Response>) => http.post('*/api/interviews/:id/finish', resolver),
  create: (resolver: (body: unknown) => Response | Promise<Response>) =>
    http.post('*/api/interviews', async ({ request }) => resolver(await request.json())),
  // ===== 관리자 (/api/admin/**) =====
  adminMe: (resolver: () => Response | Promise<Response>) => http.get('*/api/admin/me', resolver),
  /** resolver는 요청 본문과 요청(헤더 확인용)을 받는다 */
  adminLogin: (resolver: (body: unknown, request: Request) => Response | Promise<Response>) =>
    http.post('*/api/admin/login', async ({ request }) => resolver(await request.json(), request)),
  adminLogout: (resolver: (request: Request) => Response | Promise<Response>) =>
    http.post('*/api/admin/logout', ({ request }) => resolver(request)),
  /** resolver는 요청 쿼리스트링을 받는다 */
  adminInterviews: (resolver: (query: URLSearchParams) => Response | Promise<Response>) =>
    http.get('*/api/admin/interviews', ({ request }) => resolver(new URL(request.url).searchParams)),
  adminStatsOverview: (resolver: (query: URLSearchParams) => Response | Promise<Response>) =>
    http.get('*/api/admin/stats/overview', ({ request }) => resolver(new URL(request.url).searchParams)),
  adminStatsBreakdown: (resolver: (query: URLSearchParams) => Response | Promise<Response>) =>
    http.get('*/api/admin/stats/breakdown', ({ request }) => resolver(new URL(request.url).searchParams)),
  adminStatsLevels: (resolver: (query: URLSearchParams) => Response | Promise<Response>) =>
    http.get('*/api/admin/stats/levels', ({ request }) => resolver(new URL(request.url).searchParams)),
  adminStatsLlmDaily: (resolver: (query: URLSearchParams) => Response | Promise<Response>) =>
    http.get('*/api/admin/stats/llm/daily', ({ request }) => resolver(new URL(request.url).searchParams)),
  adminStatsLlm: (resolver: (query: URLSearchParams) => Response | Promise<Response>) =>
    http.get('*/api/admin/stats/llm', ({ request }) => resolver(new URL(request.url).searchParams)),
};

/** 로그인된 관리자 (GET /api/admin/me 200) */
export const loggedInAdmin = () => api.adminMe(() => HttpResponse.json({ authenticated: true, username: 'admin' }));
/** 로그인 안 됨 (GET /api/admin/me 401) */
export const loggedOutAdmin = () => api.adminMe(() => errorResponse(401, 'UNAUTHORIZED', '로그인이 필요합니다'));

export function summary(s: Pick<InterviewSummary, 'id'> & Partial<InterviewSummary>): InterviewSummary {
  return {
    companyTier: 'SME',
    companyName: null,
    career: 'Y1_3',
    role: '백엔드 개발자',
    status: 'FINISHED',
    total: 80,
    pass: true,
    createdAt: '2026-12-04T10:00:00.123',
    ...s,
  };
}

export function page<T>(content: T[], size = 20): PageResponse<T> {
  return { content, page: 0, size, totalElements: content.length, totalPages: content.length === 0 ? 0 : 1 };
}
