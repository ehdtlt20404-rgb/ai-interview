#!/usr/bin/env node
/**
 * 지역별 가상 회사 카탈로그 생성기 (5-1g). 결과 JSON을 커밋하고, 런타임에는 생성하지 않는다.
 *
 *   node scripts/generate-companies.mjs
 *
 * 입력: scripts/legacy-companies.json (예전 companies/IT.json, 기존 26곳 — id 유지, 지역만 배정), blocked-names.json (실존 기업명)
 * 출력: src/main/resources/companies/regions.json, companies/IT/{regionId}.json
 *
 * 같은 시드면 항상 같은 결과 (결정적). 규칙:
 * - 지역별 회사 수·분야 수·규모 수는 REGIONS 표 그대로 (분야 수는 블록 10개에 2~3곳씩 나눌 수 있게 정했다)
 * - 이름: 가상 음절 2개 + 분야 접미사. 전체 중복 금지, 실존 기업명과 부분 일치하면 다시 뽑는다
 * - 공고: 분야 스택 변형 × 공통·규모·지역 문장 풀에서 필수 3~4개, 우대 2~3개. 같은 분야·규모 안에서 조합 중복 금지
 * - id: {region}-{domain}-{tier}-{n} (기존 26곳은 원래 id). 추가분(extra, extra2, extra3)은 뒤 번호를 이어 받아 앞 id는 바뀌지 않는다
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RES = path.join(ROOT, 'src/main/resources/companies');
const SEED = 20261205;

// ===== 지역 =====

/** tiers: STARTUP·SME / SI·MID / LARGE ≈ 50 / 30 / 20 (구로는 SI 비중 우선 — SI·MID 38%) */
const REGIONS = [
  {
    id: 'pangyo',
    name: '판교',
    description: 'IT·게임 대기업과 플랫폼 회사가 모인 테크노밸리',
    specialty: ['GAME', 'WEB_BACKEND', 'DATA_AI'],
    pin: { x: 47, y: 34 },
    domains: { GAME: 9, WEB_BACKEND: 7, DATA_AI: 6, WEB_FRONTEND: 3, INFRA: 3 },
    tiers: { STARTUP: 5, SME: 9, SI: 2, MID: 6, LARGE: 6 },
    /** 5-1h 추가분 (도시형 맵: 지역당 32~36곳) */
    extra: { domains: { GAME: 2, WEB_BACKEND: 2, DATA_AI: 2, WEB_FRONTEND: 1, INFRA: 1 }, tiers: { STARTUP: 2, SME: 2, SI: 1, MID: 2, LARGE: 1 } },
    /** 5-1i 추가분 (지역당 45~50곳, 작은 회사 위주: 길가 필지를 회사로 채운다) */
    extra2: { domains: { GAME: 3, WEB_BACKEND: 3, DATA_AI: 3, WEB_FRONTEND: 2, INFRA: 1 }, tiers: { STARTUP: 4, SME: 5, SI: 2, MID: 1, LARGE: 0 } },
    /** 6-C 추가분: 새 분야 보안·QA·데이터 엔지니어링 (지역 성격에 맞춰 6~9곳, 대기업 1곳 포함) */
    extra3: { domains: { QA: 3, SECURITY: 2, DATA_ENG: 2 }, tiers: { STARTUP: 1, SME: 3, SI: 1, MID: 1, LARGE: 1 } },
    /** 월드맵 지역 영역의 대표 좌표 */
    center: { lon: 127.111, lat: 37.401 },
    legacy: ['WEB_BACKEND', 'WEB_FRONTEND', 'DATA_AI', 'GAME', 'INFRA'],
  },
  {
    id: 'gangnam',
    name: '강남·역삼',
    description: '스타트업이 가장 많은 동네, 서비스 프론트엔드·앱 개발이 활발',
    specialty: ['WEB_FRONTEND', 'MOBILE'],
    pin: { x: 45, y: 22 },
    domains: { WEB_FRONTEND: 9, MOBILE: 8, WEB_BACKEND: 6, DATA_AI: 3 },
    tiers: { STARTUP: 9, SME: 4, SI: 2, MID: 6, LARGE: 5 },
    /** 5-1h 추가분 (도시형 맵: 지역당 32~36곳) */
    extra: { domains: { WEB_FRONTEND: 3, MOBILE: 3, WEB_BACKEND: 2, DATA_AI: 1 }, tiers: { STARTUP: 3, SME: 2, SI: 1, MID: 2, LARGE: 1 } },
    /** 5-1i 추가분 (지역당 45~50곳, 작은 회사 위주: 길가 필지를 회사로 채운다) */
    extra2: { domains: { WEB_FRONTEND: 4, MOBILE: 4, WEB_BACKEND: 3, DATA_AI: 2 }, tiers: { STARTUP: 5, SME: 5, SI: 2, MID: 1, LARGE: 0 } },
    /** 6-C 추가분: 새 분야 보안·QA·데이터 엔지니어링 (지역 성격에 맞춰 6~9곳, 대기업 1곳 포함) */
    extra3: { domains: { QA: 3, SECURITY: 2, DATA_ENG: 2 }, tiers: { STARTUP: 2, SME: 2, SI: 1, MID: 1, LARGE: 1 } },
    /** 월드맵 지역 영역의 대표 좌표 */
    center: { lon: 127.036, lat: 37.5 },
    legacy: ['STARTUP', 'MOBILE'],
  },
  {
    id: 'guro',
    name: '구로·가산',
    description: 'SI/SM 회사와 중소 개발사, 임베디드 기업이 많은 디지털단지',
    specialty: ['WEB_BACKEND', 'EMBEDDED'],
    pin: { x: 26, y: 31 },
    domains: { WEB_BACKEND: 12, EMBEDDED: 8, INFRA: 3, WEB_FRONTEND: 3 },
    tiers: { STARTUP: 2, SME: 9, SI: 9, MID: 1, LARGE: 5 },
    /** 5-1h 추가분 (도시형 맵: 지역당 32~36곳) */
    extra: { domains: { WEB_BACKEND: 4, EMBEDDED: 3, INFRA: 1, WEB_FRONTEND: 1 }, tiers: { STARTUP: 1, SME: 3, SI: 3, MID: 1, LARGE: 1 } },
    /** 5-1i 추가분 (지역당 45~50곳, 작은 회사 위주: 길가 필지를 회사로 채운다) */
    extra2: { domains: { WEB_BACKEND: 5, EMBEDDED: 4, INFRA: 2, WEB_FRONTEND: 2 }, tiers: { STARTUP: 3, SME: 5, SI: 4, MID: 1, LARGE: 0 } },
    /** 6-C 추가분: 새 분야 보안·QA·데이터 엔지니어링 (지역 성격에 맞춰 6~9곳, 대기업 1곳 포함) */
    extra3: { domains: { SECURITY: 3, QA: 3, DATA_ENG: 2 }, tiers: { STARTUP: 1, SME: 3, SI: 3, MID: 0, LARGE: 1 } },
    /** 월드맵 지역 영역의 대표 좌표 */
    center: { lon: 126.887, lat: 37.482 },
    legacy: ['SI', 'EMBEDDED'],
  },
  {
    id: 'yeouido',
    name: '여의도',
    description: '금융·핀테크 회사의 백엔드와 인프라, 보안 요건이 까다로운 공고',
    specialty: ['WEB_BACKEND', 'INFRA'],
    pin: { x: 32, y: 21 },
    domains: { WEB_BACKEND: 9, INFRA: 6, DATA_AI: 4, MOBILE: 3 },
    tiers: { STARTUP: 3, SME: 8, SI: 3, MID: 4, LARGE: 4 },
    /** 5-1h 추가분 (도시형 맵: 지역당 32~36곳) */
    extra: { domains: { WEB_BACKEND: 4, INFRA: 3, DATA_AI: 2, MOBILE: 2 }, tiers: { STARTUP: 2, SME: 3, SI: 2, MID: 2, LARGE: 2 } },
    /** 5-1i 추가분 (지역당 45~50곳, 작은 회사 위주: 길가 필지를 회사로 채운다) */
    extra2: { domains: { WEB_BACKEND: 5, INFRA: 4, DATA_AI: 3, MOBILE: 2 }, tiers: { STARTUP: 5, SME: 6, SI: 2, MID: 1, LARGE: 0 } },
    /** 6-C 추가분: 새 분야 보안·QA·데이터 엔지니어링 (지역 성격에 맞춰 6~9곳, 대기업 1곳 포함) */
    extra3: { domains: { SECURITY: 4, DATA_ENG: 3, QA: 2 }, tiers: { STARTUP: 2, SME: 3, SI: 2, MID: 1, LARGE: 1 } },
    /** 월드맵 지역 영역의 대표 좌표 */
    center: { lon: 126.925, lat: 37.526 },
    legacy: [],
  },
  {
    id: 'giheung',
    name: '기흥·동탄',
    description: '반도체·전자 생산 단지 주변의 임베디드·시스템 소프트웨어 회사',
    specialty: ['EMBEDDED', 'INFRA'],
    pin: { x: 37, y: 43 },
    domains: { EMBEDDED: 11, INFRA: 6, DATA_AI: 5 },
    tiers: { STARTUP: 2, SME: 9, SI: 2, MID: 5, LARGE: 4 },
    /** 5-1h 추가분 (도시형 맵: 지역당 32~36곳) */
    extra: { domains: { EMBEDDED: 5, INFRA: 3, DATA_AI: 3 }, tiers: { STARTUP: 2, SME: 4, SI: 1, MID: 2, LARGE: 2 } },
    /** 5-1i 추가분 (지역당 45~50곳, 작은 회사 위주: 길가 필지를 회사로 채운다) */
    extra2: { domains: { EMBEDDED: 7, INFRA: 4, DATA_AI: 3 }, tiers: { STARTUP: 5, SME: 6, SI: 2, MID: 1, LARGE: 0 } },
    /** 6-C 추가분: 새 분야 보안·QA·데이터 엔지니어링 (지역 성격에 맞춰 6~9곳, 대기업 1곳 포함) */
    extra3: { domains: { QA: 3, SECURITY: 2, DATA_ENG: 1 }, tiers: { STARTUP: 1, SME: 2, SI: 1, MID: 1, LARGE: 1 } },
    /** 월드맵 지역 영역의 대표 좌표 */
    center: { lon: 127.09, lat: 37.22 },
    legacy: [],
  },
  {
    id: 'daedeok',
    name: '대덕',
    description: '연구소와 연구소 출신 기업이 많은 데이터·AI 연구 단지',
    specialty: ['DATA_AI', 'EMBEDDED'],
    pin: { x: 45, y: 58 },
    domains: { DATA_AI: 9, EMBEDDED: 6, WEB_BACKEND: 4, INFRA: 3 },
    tiers: { STARTUP: 4, SME: 7, SI: 1, MID: 6, LARGE: 4 },
    /** 5-1h 추가분 (도시형 맵: 지역당 32~36곳) */
    extra: { domains: { DATA_AI: 4, EMBEDDED: 3, WEB_BACKEND: 2, INFRA: 1 }, tiers: { STARTUP: 2, SME: 3, SI: 1, MID: 2, LARGE: 2 } },
    /** 5-1i 추가분 (지역당 45~50곳, 작은 회사 위주: 길가 필지를 회사로 채운다) */
    extra2: { domains: { DATA_AI: 6, EMBEDDED: 4, WEB_BACKEND: 2, INFRA: 2 }, tiers: { STARTUP: 5, SME: 6, SI: 2, MID: 1, LARGE: 0 } },
    /** 6-C 추가분: 새 분야 보안·QA·데이터 엔지니어링 (지역 성격에 맞춰 6~9곳, 대기업 1곳 포함) */
    extra3: { domains: { DATA_ENG: 4, SECURITY: 2, QA: 1 }, tiers: { STARTUP: 2, SME: 2, SI: 1, MID: 1, LARGE: 1 } },
    /** 월드맵 지역 영역의 대표 좌표 */
    center: { lon: 127.36, lat: 36.375 },
    legacy: [],
  },
  {
    id: 'busan',
    name: '부산 센텀',
    description: '게임·모바일 스튜디오와 지역 중소 웹 회사가 모인 바닷가 단지',
    specialty: ['GAME', 'MOBILE'],
    pin: { x: 75, y: 80 },
    domains: { GAME: 8, MOBILE: 7, WEB_BACKEND: 7 },
    tiers: { STARTUP: 4, SME: 7, SI: 2, MID: 5, LARGE: 4 },
    /** 5-1h 추가분 (도시형 맵: 지역당 32~36곳) */
    extra: { domains: { GAME: 4, MOBILE: 4, WEB_BACKEND: 4 }, tiers: { STARTUP: 3, SME: 3, SI: 2, MID: 2, LARGE: 2 } },
    /** 5-1i 추가분 (지역당 45~50곳, 작은 회사 위주: 길가 필지를 회사로 채운다) */
    extra2: { domains: { GAME: 5, MOBILE: 4, WEB_BACKEND: 4 }, tiers: { STARTUP: 5, SME: 5, SI: 2, MID: 1, LARGE: 0 } },
    /** 6-C 추가분: 새 분야 보안·QA·데이터 엔지니어링 (지역 성격에 맞춰 6~9곳, 대기업 1곳 포함) */
    extra3: { domains: { QA: 3, SECURITY: 2, DATA_ENG: 2 }, tiers: { STARTUP: 2, SME: 2, SI: 1, MID: 1, LARGE: 1 } },
    /** 월드맵 지역 영역의 대표 좌표 */
    center: { lon: 129.13, lat: 35.172 },
    legacy: [],
  },
];

const TIERS = ['STARTUP', 'SME', 'SI', 'MID', 'LARGE'];
const DOMAIN_ORDER = ['WEB_BACKEND', 'WEB_FRONTEND', 'DATA_AI', 'EMBEDDED', 'GAME', 'MOBILE', 'INFRA', 'SECURITY', 'QA', 'DATA_ENG'];
/** SI/SM은 게임 회사로 두지 않는다 */
const SI_DOMAINS = new Set(['WEB_BACKEND', 'WEB_FRONTEND', 'DATA_AI', 'EMBEDDED', 'MOBILE', 'INFRA', 'SECURITY', 'QA', 'DATA_ENG']);

// ===== 난수 (결정적) =====

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** 5-1g 회사(1차)는 SEED 흐름 그대로, 5-1h 추가분(2차)은 별도 흐름 → 기존 168곳은 바이트 단위로 같다 */
let rand = mulberry32(SEED);
const pick = (list) => list[Math.floor(rand() * list.length)];
function sample(list, n) {
  const pool = [...list];
  const out = [];
  while (out.length < n && pool.length > 0) out.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
  return out;
}

// ===== 이름 =====

/** 앞·뒤 음절 풀: 이름 앞머리로 어색하지 않은 음절만 (받침 많은 동사형 음절 제외) */
const FIRST = [
  '한', '새', '온', '누', '별', '솔', '빛', '윤', '다', '라', '하', '미', '소', '이', '루', '아', '은', '해', '달', '청',
  '푸', '가', '나', '모', '보', '서', '유', '지', '진', '태', '호', '도', '세', '시', '예', '우', '재', '주', '채', '초',
  '늘', '봄', '결', '담', '린', '현', '율', '선', '찬', '슬',
];
const SECOND = [
  '빛', '솔', '온', '결', '담', '별', '윤', '늘', '샘', '숲', '길', '봄', '리', '라', '나', '로', '미', '아', '울', '인',
  '진', '하', '해', '현', '율', '은', '람', '움', '린', '든', '비', '토', '누', '연', '안', '우', '원', '음', '찬', '터',
];
/** 조합하면 뜻이 생겨 어색한 어간 */
const BAD_STEMS = new Set([
  '해물', '무리', '모사', '사보', '도수', '바보', '사기', '미안', '지린', '주리', '서리', '나비', '오리', '하리', '소음', '재해',
  '이연', '태음', '도우', '주인', '우울', '유린', '비린', '누린', '서운', '보온', '나라', '우리', '하나', '아해', '미로', '이리',
  '가해', '지진', '지연', '서울', '이로', '가음', '보음', '유리', '해안', '도비', '진리', '초음', '도로', '재원', '시원', '유원', '세원', '초원', '청원', '진원', '주원', '모음', '라인', '지인',
  '별로', '가온', '지원', '은인', '이길',
]);

const SUFFIX = {
  WEB_BACKEND: ['소프트', '플랫폼', '테크', '코드', '웍스', '서버'],
  WEB_FRONTEND: ['디자인랩', 'UI', '웹스', '픽셀', '화면공방', '인터랙티브'],
  DATA_AI: ['랩스', 'AI', '데이터', '인사이트', '애널리틱스', '마인드'],
  EMBEDDED: ['일렉트릭', '시스템즈', '칩스', '로보틱스', '디바이스', '전자'],
  GAME: ['게임즈', '스튜디오', '엔터', '플레이', '인터랙티브', '픽셀즈'],
  MOBILE: ['앱스', '모바일', '페이', '포켓', '앱랩', '터치'],
  INFRA: ['클라우드', '네트웍스', '인프라', '옵스', '호스팅', '데이터센터'],
  SECURITY: ['시큐리티', '보안', '가드', '실드', '세이프', '시큐어'],
  QA: ['테스트랩', '품질', '체크', '큐에이', '검증', '테스트웍스'],
  DATA_ENG: ['데이터웍스', '파이프', '스트림', '레이크', '데이터브릿지', '플로우'],
};
const SI_SUFFIX = ['정보기술', '시스템즈', '정보통신', '아이티', '솔루션', '정보'];
const STARTUP_SUFFIX_EXTRA = ['랩', '하우스', '메이트'];

const BLOCKED = JSON.parse(fs.readFileSync(path.join(RES, 'blocked-names.json'), 'utf8'));
const lower = (s) => s.toLowerCase();
/** 실존 기업명과 부분 일치: 이름이 차단어를 품거나, 생성한 이름의 앞 두 음절(어간)이 차단어 안에 들어 있으면 */
function isBlocked(name, stem = null) {
  const n = lower(name);
  return BLOCKED.some((b) => {
    const t = lower(b);
    return n.includes(t) || (stem !== null && t.includes(lower(stem)));
  });
}

const usedNames = new Set();
function makeName(domain, tier) {
  for (let i = 0; i < 1000; i++) {
    const stem = pick(FIRST) + pick(SECOND);
    if (stem[0] === stem[1] || BAD_STEMS.has(stem)) continue;
    const suffixes = tier === 'SI' ? SI_SUFFIX : tier === 'STARTUP' ? [...SUFFIX[domain], ...STARTUP_SUFFIX_EXTRA] : SUFFIX[domain];
    const name = stem + pick(suffixes);
    if (usedNames.has(name) || isBlocked(name, stem)) continue;
    usedNames.add(name);
    return name;
  }
  throw new Error(`name pool exhausted: ${domain} ${tier}`);
}

// ===== 공고 템플릿 =====

/** 분야별 스택 변형: 직무, 필수 스택, 스택 문장(필수 요건 후보) */
const STACKS = {
  WEB_BACKEND: [
    { role: 'Java 백엔드 개발자', skills: ['Java', 'Spring Boot', 'MySQL', 'JPA'], lines: ['Spring Boot 기반 REST API 개발 경험', 'JPA 엔티티 설계와 연관관계 매핑 경험'] },
    { role: 'Kotlin 서버 개발자', skills: ['Kotlin', 'Spring Boot', 'PostgreSQL', 'Redis'], lines: ['Kotlin과 Spring Boot로 서버를 개발해 본 경험', 'Redis 캐시를 적용해 응답 시간을 줄여 본 경험'] },
    { role: 'Node.js 백엔드 개발자', skills: ['Node.js', 'TypeScript', 'NestJS', 'MySQL'], lines: ['NestJS 또는 Express로 API 서버를 운영해 본 경험', 'TypeScript 타입으로 요청·응답을 정의해 본 경험'] },
    { role: 'Python 백엔드 개발자', skills: ['Python', 'Django', 'PostgreSQL'], lines: ['Django ORM으로 데이터 모델을 설계해 본 경험', 'PostgreSQL 쿼리 실행 계획을 보고 튜닝해 본 경험'] },
    { role: 'Go 서버 개발자', skills: ['Go', 'gRPC', 'MySQL', 'Kafka'], lines: ['Go로 동시성 있는 서버를 작성해 본 경험', 'Kafka 등 메시지 큐로 비동기 처리를 구현해 본 경험'] },
  ],
  WEB_FRONTEND: [
    { role: '웹 프론트엔드 개발자', skills: ['TypeScript', 'React', 'CSS'], lines: ['React 함수 컴포넌트와 Hooks로 화면을 개발한 경험', '반응형 레이아웃을 CSS로 직접 구현해 본 경험'] },
    { role: 'Next.js 프론트엔드 개발자', skills: ['TypeScript', 'Next.js', 'React', 'HTML'], lines: ['Next.js 서버 렌더링 페이지를 배포해 본 경험', '웹 접근성(시맨틱 HTML, 키보드 조작)을 고려한 개발 경험'] },
    { role: 'Vue 프론트엔드 개발자', skills: ['JavaScript', 'Vue', 'HTML', 'CSS'], lines: ['Vue 컴포넌트와 상태 관리로 화면을 구성해 본 경험', '브라우저 개발자 도구로 렌더링 문제를 찾아본 경험'] },
    { role: '프론트엔드 개발자 (디자인 시스템)', skills: ['TypeScript', 'React', 'Storybook', 'CSS'], lines: ['공용 UI 컴포넌트를 설계하고 문서화해 본 경험', '디자이너와 디자인 토큰을 맞춰 본 경험'] },
  ],
  DATA_AI: [
    { role: '데이터 분석가', skills: ['Python', 'SQL', 'pandas'], lines: ['SQL로 지표를 집계하고 대시보드를 만든 경험', 'pandas로 데이터를 정제하고 분석해 본 경험'] },
    { role: '데이터 엔지니어', skills: ['Python', 'SQL', 'Airflow', 'Spark'], lines: ['Airflow로 배치 파이프라인을 운영해 본 경험', 'Spark로 대용량 데이터를 처리해 본 경험'] },
    { role: '머신러닝 엔지니어', skills: ['Python', 'PyTorch', 'SQL'], lines: ['PyTorch로 모델을 학습하고 평가해 본 경험', '학습 데이터 품질을 점검하고 개선해 본 경험'] },
    { role: 'LLM 애플리케이션 개발자', skills: ['Python', 'FastAPI', 'LLM API'], lines: ['LLM API로 기능을 만들고 응답 품질을 평가해 본 경험', 'FastAPI로 추론 API를 제공해 본 경험'] },
  ],
  EMBEDDED: [
    { role: '임베디드 펌웨어 개발자', skills: ['C', 'RTOS', 'MCU'], lines: ['MCU 펌웨어를 C로 개발해 본 경험', 'RTOS 태스크와 인터럽트를 다뤄 본 경험'] },
    { role: '임베디드 리눅스 개발자', skills: ['C', 'C++', 'Linux', 'Device Driver'], lines: ['임베디드 리눅스 보드에서 애플리케이션을 개발한 경험', '디바이스 드라이버를 수정하거나 작성해 본 경험'] },
    { role: '모터 제어 소프트웨어 개발자', skills: ['C', 'C++', 'RTOS'], lines: ['센서·모터 제어 루프를 구현해 본 경험', '오실로스코프로 신호를 확인하며 디버깅한 경험'] },
    { role: '시스템 소프트웨어 엔지니어', skills: ['C', 'C++', 'Linux', 'Linux Kernel'], lines: ['리눅스 커널 모듈을 빌드하고 디버깅해 본 경험', '메모리·성능 프로파일링 도구를 사용해 본 경험'] },
  ],
  GAME: [
    { role: 'Unity 게임 클라이언트 개발자', skills: ['C#', 'Unity', '자료구조'], lines: ['Unity로 게임을 출시하거나 완성해 본 경험', 'C# 코루틴과 이벤트로 게임 흐름을 구현한 경험'] },
    { role: '게임 클라이언트 프로그래머', skills: ['C++', 'Unreal Engine', '자료구조'], lines: ['Unreal Engine으로 게임플레이 기능을 구현한 경험', 'C++ 메모리 관리와 포인터에 대한 이해'] },
    { role: '게임 서버 프로그래머', skills: ['C++', '멀티스레딩', 'MySQL'], lines: ['실시간 게임 서버를 개발하거나 운영해 본 경험', '멀티스레드 환경의 동기화 문제를 해결해 본 경험'] },
    { role: '게임 서버 개발자 (C#)', skills: ['C#', '.NET', 'Redis', '자료구조'], lines: ['C# 기반 게임 서버 API를 개발해 본 경험', 'Redis로 랭킹·세션을 구현해 본 경험'] },
  ],
  MOBILE: [
    { role: 'Android 앱 개발자', skills: ['Kotlin', 'Android', 'Coroutines'], lines: ['Kotlin으로 Android 앱을 개발·배포한 경험', 'Coroutines로 비동기 작업을 처리해 본 경험'] },
    { role: 'iOS 앱 개발자', skills: ['Swift', 'iOS', 'SwiftUI'], lines: ['Swift로 iOS 앱을 개발·배포한 경험', 'SwiftUI 또는 UIKit으로 화면을 구성한 경험'] },
    { role: 'Flutter 앱 개발자', skills: ['Flutter', 'Dart', 'Firebase'], lines: ['Flutter로 Android·iOS 앱을 함께 만든 경험', 'Firebase 인증·푸시를 연동해 본 경험'] },
    { role: '모바일 앱 개발자', skills: ['Kotlin', 'Swift', 'Android', 'iOS'], lines: ['Android·iOS 네이티브 앱을 모두 다뤄 본 경험', '앱 크래시 리포트를 보고 원인을 찾아 고친 경험'] },
  ],
  INFRA: [
    { role: '클라우드 운영 엔지니어', skills: ['Linux', 'AWS', 'Docker'], lines: ['AWS에서 서버와 네트워크를 구성해 본 경험', 'Docker 이미지로 서비스를 배포해 본 경험'] },
    { role: 'DevOps 엔지니어', skills: ['Linux', 'Kubernetes', 'Docker', 'Terraform'], lines: ['Kubernetes에 서비스를 배포하고 운영해 본 경험', 'Terraform으로 인프라를 코드로 관리해 본 경험'] },
    { role: '사이트 신뢰성 엔지니어 (SRE)', skills: ['Linux', 'Go', 'Kubernetes', 'Prometheus'], lines: ['Prometheus·Grafana로 모니터링을 구성해 본 경험', '장애 대응 후 재발 방지책을 정리해 본 경험'] },
    { role: '시스템 엔지니어', skills: ['Linux', 'Shell', 'Ansible'], lines: ['리눅스 서버를 설치·패치·운영해 본 경험', 'Ansible 또는 셸 스크립트로 반복 작업을 자동화한 경험'] },
  ],
  SECURITY: [
    { role: '보안 엔지니어', skills: ['네트워크 보안', '암호', 'Linux', '로그 분석'], lines: ['방화벽·IDS 정책을 운영하고 로그를 분석해 본 경험', 'TLS 인증서와 암호 설정을 점검해 본 경험'] },
    { role: '웹 애플리케이션 보안 담당자', skills: ['OWASP Top 10', '웹 취약점 진단', 'HTTP', 'Burp Suite'], lines: ['OWASP Top 10 기준으로 웹 취약점을 진단·조치해 본 경험', '개발팀에 시큐어 코딩 가이드를 전달해 본 경험'] },
    { role: '보안 관제 분석가', skills: ['로그 분석', 'SIEM', '네트워크 보안', 'Python'], lines: ['SIEM에서 탐지 규칙을 만들고 이벤트를 분석해 본 경험', '침해 의심 이벤트를 분류하고 보고해 본 경험'] },
    { role: '클라우드 보안 엔지니어', skills: ['AWS', 'IAM', '암호', '로그 분석'], lines: ['IAM 최소 권한 정책을 설계해 본 경험', '클라우드 감사 로그로 이상 접근을 찾아본 경험'] },
  ],
  QA: [
    { role: 'QA 엔지니어', skills: ['테스트 설계', 'Jira', 'SQL'], lines: ['요구사항을 보고 테스트 케이스를 설계해 본 경험', '재현 절차가 분명한 버그 리포트를 작성해 본 경험'] },
    { role: '테스트 자동화 엔지니어', skills: ['Playwright', 'TypeScript', 'CI', '테스트 설계'], lines: ['Playwright로 E2E 테스트를 작성·운영해 본 경험', 'CI에서 자동화 테스트를 돌리고 실패를 분석해 본 경험'] },
    { role: 'QA 자동화 엔지니어 (Selenium)', skills: ['Selenium', 'Java', 'CI', '테스트 설계'], lines: ['Selenium으로 회귀 테스트를 자동화해 본 경험', '불안정한 자동화 테스트의 원인을 찾아 고친 경험'] },
    { role: '게임·앱 QA 테스터', skills: ['테스트 설계', '버그 리포팅', 'Jira'], lines: ['다양한 기기에서 호환성 테스트를 수행해 본 경험', '버그 심각도·우선순위를 판단해 보고한 경험'] },
  ],
  DATA_ENG: [
    { role: '데이터 엔지니어', skills: ['SQL', 'Python', 'Airflow', 'Spark'], lines: ['Airflow DAG로 배치 파이프라인을 운영해 본 경험', 'Spark 작업의 파티션·셔플을 조정해 성능을 개선한 경험'] },
    { role: '스트리밍 데이터 엔지니어', skills: ['Kafka', 'Java', 'SQL', 'Spark'], lines: ['Kafka 토픽·컨슈머 그룹을 설계하고 운영해 본 경험', '중복·지연 이벤트를 멱등하게 처리해 본 경험'] },
    { role: '데이터 플랫폼 엔지니어', skills: ['SQL', 'Spark', 'Airflow', 'Kafka'], lines: ['데이터 레이크·웨어하우스 테이블을 설계해 본 경험', '데이터 품질 검증을 파이프라인에 넣어 본 경험'] },
    { role: 'ETL 개발자', skills: ['SQL', 'Python', 'Airflow'], lines: ['여러 원천 데이터를 모아 적재하는 ETL을 개발한 경험', '실패한 배치를 재처리·백필해 본 경험'] },
  ],
};

/** 분야 공통 필수 요건 후보 */
const COMMON_REQ = {
  WEB_BACKEND: ['관계형 데이터베이스 테이블 설계와 SQL 작성 능력', 'Git 기반 협업과 코드 리뷰 경험', '운영 로그를 보고 오류 원인을 찾아본 경험', 'HTTP와 REST API 설계 원칙에 대한 이해', '단위 테스트를 작성해 본 경험'],
  WEB_FRONTEND: ['HTML·CSS·JavaScript 기본기', 'REST API를 호출해 화면에 데이터를 표시해 본 경험', 'Git 기반 협업과 코드 리뷰 경험', '브라우저 렌더링 과정에 대한 이해', '컴포넌트 단위 테스트를 작성해 본 경험'],
  DATA_AI: ['SQL로 원하는 데이터를 직접 추출할 수 있는 능력', '통계 기초(분포, 가설 검정)에 대한 이해', 'Git으로 분석·학습 코드를 관리해 본 경험', '분석 결과를 문서로 정리해 공유한 경험', '데이터 전처리와 결측치 처리 경험'],
  EMBEDDED: ['C 포인터와 메모리 구조에 대한 이해', '회로도와 데이터시트를 읽을 수 있는 능력', 'UART·SPI·I2C 통신을 다뤄 본 경험', 'Git으로 펌웨어 소스를 관리해 본 경험', '하드웨어 담당자와 함께 문제를 디버깅한 경험'],
  GAME: ['자료구조와 알고리즘 기본기', '게임 루프와 프레임 처리에 대한 이해', 'Git 또는 Perforce로 협업해 본 경험', '기획 문서를 보고 기능을 구현해 본 경험', '성능 프로파일러로 병목을 찾아본 경험'],
  MOBILE: ['앱 생명주기에 대한 이해', 'REST API를 연동해 화면을 구성해 본 경험', 'Git 기반 협업과 코드 리뷰 경험', '스토어 배포 과정을 경험해 본 경험', '로컬 저장소(DB·캐시)를 사용해 본 경험'],
  INFRA: ['리눅스 명령어와 프로세스·네트워크 기본기', 'TCP/IP·DNS·로드밸런서에 대한 이해', 'Git으로 설정 파일을 관리해 본 경험', '장애 상황에서 로그를 분석해 본 경험', 'CI/CD 파이프라인을 구성해 본 경험'],
  SECURITY: ['TCP/IP와 TLS 동작 원리에 대한 이해', '대칭·비대칭 암호와 해시의 차이에 대한 이해', 'OWASP Top 10 웹 취약점에 대한 이해', '보안 로그를 보고 이상 징후를 찾아본 경험', '보안 사고 대응 절차에 대한 이해'],
  QA: ['경계값 분석·동등 분할 등 테스트 설계 기법에 대한 이해', '재현 절차·기대 결과가 분명한 버그 리포트 작성 능력', 'CI에서 테스트를 실행해 본 경험', '단위·통합·E2E 테스트의 차이에 대한 이해', '테스트 결과를 정리해 공유해 본 경험'],
  DATA_ENG: ['SQL 윈도 함수와 조인을 능숙하게 쓰는 능력', '배치와 스트리밍 처리의 차이에 대한 이해', 'Git으로 파이프라인 코드를 관리해 본 경험', '데이터 모델링(정규화·스타 스키마)에 대한 이해', '파이프라인 실패를 모니터링하고 재처리해 본 경험'],
};

/** 규모별 필수 요건 후보 (규모 성격) */
const TIER_REQ = {
  STARTUP: ['요구사항이 자주 바뀌는 환경에서 빠르게 기능을 만들어 본 경험', '기획·디자인·개발을 넘나들며 일해 본 경험'],
  SME: ['서비스 하나를 처음부터 끝까지 직접 개발·운영해 본 경험', '고객 요청을 받아 기능을 개선해 본 경험'],
  SI: ['요구사항 정의서·설계서를 보고 개발해 본 경험', '고객사 운영 환경에서 유지보수·배포를 해 본 경험'],
  MID: ['설계 근거를 문서로 남기고 리뷰받아 본 경험', '레거시 코드를 단계적으로 개선해 본 경험'],
  LARGE: ['대규모 트래픽·데이터 환경에서 성능 문제를 다뤄 본 경험', '여러 팀과 인터페이스를 협의하며 개발한 경험'],
};

/** 분야별 우대 후보 */
const PREFERRED = {
  WEB_BACKEND: ['메시지 큐를 활용한 비동기 처리 경험', '클라우드(AWS 등) 배포 경험', '트랜잭션 격리 수준과 락에 대한 이해', '대용량 트래픽 서비스 운영 경험', '테스트 자동화와 CI 구성 경험', '오픈소스 기여 경험'],
  WEB_FRONTEND: ['웹 성능 최적화(번들 크기, 지연 로딩) 경험', '디자인 시스템 운영 경험', 'E2E 테스트 작성 경험', '상태 관리 라이브러리 도입 경험', '웹 접근성 인증 대응 경험', '모바일 웹 최적화 경험'],
  DATA_AI: ['클라우드 데이터 웨어하우스 사용 경험', 'A/B 테스트 설계 경험', '모델 서빙·모니터링 경험', '논문을 읽고 구현해 본 경험', '데이터 시각화 도구 사용 경험', 'Kaggle 등 대회 참여 경험'],
  EMBEDDED: ['오실로스코프·로직 분석기 사용 경험', '양산 제품 펌웨어 개발 경험', '저전력 설계 경험', 'Yocto·Buildroot 빌드 경험', 'CAN 통신 경험', '기능 안전 규격 이해'],
  GAME: ['출시한 게임 포트폴리오', '셰이더 작성 경험', '네트워크 동기화 구현 경험', '게임 엔진 소스 수정 경험', '라이브 서비스 운영 경험', '게임 잼 참여 경험'],
  MOBILE: ['앱 성능 최적화 경험', '결제 연동 경험', 'CI로 앱 빌드·배포 자동화 경험', '오프라인 동기화 구현 경험', '접근성(VoiceOver·TalkBack) 대응 경험', '위젯·푸시 알림 고도화 경험'],
  INFRA: ['클라우드 자격증', '서비스 메시 사용 경험', '비용 최적화 경험', '보안 그룹·IAM 정책 설계 경험', '온프레미스와 클라우드 혼합 운영 경험', '카오스 엔지니어링 경험'],
  SECURITY: ['정보보안 자격증', '모의해킹·버그바운티 참여 경험', '보안 인증(ISMS 등) 대응 경험', '악성코드 분석 경험', '보안 자동화 스크립트 작성 경험', 'CTF 대회 참여 경험'],
  QA: ['성능·부하 테스트 경험', 'API 테스트 자동화 경험', '모바일 기기 테스트 자동화 경험', '테스트 관리 도구 도입 경험', 'ISTQB 등 테스트 자격증', '접근성 테스트 경험'],
  DATA_ENG: ['클라우드 데이터 웨어하우스 운영 경험', 'Kafka Connect·CDC 구축 경험', '데이터 카탈로그·리니지 도구 사용 경험', 'dbt 사용 경험', '대용량 데이터 비용 최적화 경험', '스트림 처리 엔진(Flink 등) 사용 경험'],
};

/** 지역 성격 문장 (필수 또는 우대에 하나) */
const REGION_LINE = {
  yeouido: ['개인정보보호·금융 보안 규정을 고려해 개발해 본 경험', '접근 통제와 감사 로그를 설계해 본 경험', '암호화(전송·저장) 적용 경험'],
  daedeok: ['논문·기술 보고서를 읽고 구현해 본 경험', '연구 과제 결과물을 재현 가능한 코드로 정리해 본 경험'],
  giheung: ['생산 설비·검사 장비와 연동해 본 경험', '반도체·전자 공정 데이터에 대한 이해'],
};

const TIER_DESC = { STARTUP: '스타트업', SME: '중소기업', SI: 'SI/SM 회사', MID: '중견기업', LARGE: '대기업' };
const DOMAIN_WORK = {
  WEB_BACKEND: ['주문·결제 서버', '회원·인증 서버', '정산 시스템', '사내 업무 시스템', '예약 플랫폼 서버'],
  WEB_FRONTEND: ['쇼핑몰 웹 화면', '관리자 대시보드', '예약 서비스 웹', '콘텐츠 플랫폼 화면', '마케팅 웹사이트'],
  DATA_AI: ['추천 모델', '수요 예측 모델', '고객 데이터 분석', '데이터 파이프라인', '문서 요약 AI'],
  EMBEDDED: ['가전 제어 펌웨어', '산업용 컨트롤러', '차량용 전장 소프트웨어', '로봇 제어기', '센서 모듈'],
  GAME: ['모바일 RPG', '캐주얼 퍼즐 게임', 'PC 온라인 게임', '멀티플레이 액션 게임', '방치형 게임'],
  MOBILE: ['간편결제 앱', '배달 주문 앱', '헬스케어 앱', '여행 예약 앱', '커뮤니티 앱'],
  INFRA: ['클라우드 플랫폼', '사내 쿠버네티스 클러스터', '모니터링 시스템', '데이터센터 운영', 'CI/CD 플랫폼'],
  SECURITY: ['보안 관제 서비스', '웹 취약점 진단 서비스', '사내 보안 플랫폼', '인증·접근 통제 솔루션', '클라우드 보안 서비스'],
  QA: ['테스트 자동화 플랫폼', '앱 품질 검증 서비스', '게임 QA 서비스', '결제 시스템 품질 검증', '웹 서비스 회귀 테스트'],
  DATA_ENG: ['데이터 플랫폼', '실시간 이벤트 파이프라인', '데이터 웨어하우스', '로그 수집 시스템', '정산 데이터 파이프라인'],
};

const signatures = new Set();
/** 마지막 글자 받침: 0 없음, 8 ㄹ, 그 밖은 있음 (한글이 아니면 영문 끝소리로 대충) */
function finalConsonant(word) {
  const code = word.charCodeAt(word.length - 1);
  if (code >= 0xac00 && code <= 0xd7a3) return (code - 0xac00) % 28;
  return /[lmnr]$/i.test(word) ? 1 : 0;
}
const objectJosa = (w) => (finalConsonant(w) === 0 ? '를' : '을');
/** 으로/로: 받침 없음·ㄹ받침이면 '로' */
const directionJosa = (w) => ([0, 8].includes(finalConsonant(w)) ? '로' : '으로');
const DESC_TEMPLATES = [
  (r, work, t) => `${r.name}에서 ${work}${objectJosa(work)} 만드는 ${t}입니다.`,
  (r, work, t) => `${work}${objectJosa(work)} 직접 개발하고 운영하는 ${r.name}의 ${t}입니다.`,
  (r, work, t) => `${r.name}에 자리한 ${t}${directionJosa(t)}, ${work} 개발이 주력입니다.`,
];

/** 지역·분야마다 스택 변형을 돌아가며 써서 한 지역 안에서 직무가 고르게 섞이게 */
const stackTurn = new Map();
function makePosting(region, domain, tier) {
  const turnKey = `${region.id}|${domain}`;
  const turn = stackTurn.get(turnKey) ?? Math.floor(rand() * STACKS[domain].length);
  stackTurn.set(turnKey, turn + 1);
  for (let i = 0; i < 500; i++) {
    const stack = STACKS[domain][(turn + Math.floor(i / 50)) % STACKS[domain].length];
    const regionLines = REGION_LINE[region.id] ?? [];
    const reqCount = 3 + Math.floor(rand() * 2);
    const requirements = [pick(stack.lines), pick(TIER_REQ[tier]), ...sample(COMMON_REQ[domain], reqCount - 2)];
    const prefCount = 2 + Math.floor(rand() * 2);
    const preferred = sample(PREFERRED[domain], prefCount);
    if (regionLines.length > 0) {
      // 지역 성격: 여의도는 보안 요건을 필수로, 나머지는 우대로
      if (region.id === 'yeouido') requirements[requirements.length - 1] = pick(regionLines);
      else preferred[preferred.length - 1] = pick(regionLines);
    }
    const sig = `${domain}|${tier}|${[...requirements].sort().join('/')}|${[...preferred].sort().join('/')}`;
    if (signatures.has(sig) || new Set(requirements).size !== requirements.length) continue;
    signatures.add(sig);
    const description = pick(DESC_TEMPLATES)(region, pick(DOMAIN_WORK[domain]), TIER_DESC[tier]);
    return { role: stack.role, requiredSkills: stack.skills, requirements, preferred, description };
  }
  throw new Error(`posting combinations exhausted: ${region.id} ${domain} ${tier}`);
}

// ===== 배정 =====

const legacy = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/legacy-companies.json'), 'utf8'));
/** 기존 회사가 어느 지역에 가는지: 지역 legacy 표(분야 또는 규모) */
function legacyRegion(c) {
  for (const r of REGIONS) {
    if (r.legacy.includes(c.tier) && (c.tier === 'STARTUP' || c.tier === 'SI')) return r.id;
  }
  for (const r of REGIONS) {
    if (r.legacy.includes(c.domain) && c.tier !== 'STARTUP' && c.tier !== 'SI') return r.id;
  }
  throw new Error(`no region for legacy ${c.id}`);
}

const byRegion = new Map(REGIONS.map((r) => [r.id, []]));
for (const c of legacy) {
  const id = legacyRegion(c);
  for (const n of ['name']) usedNames.add(c[n]);
  // 기존 공고 조합도 중복 검사에 넣는다
  signatures.add(`${c.domain}|${c.tier}|${[...c.requirements].sort().join('/')}|${[...c.preferred].sort().join('/')}`);
  byRegion.get(id).push({ ...c, regionId: id });
}

const countersOf = new Map(REGIONS.map((r) => [r.id, {}]));
/** quota(분야·규모 수)만큼 회사를 만든다. legacyList(이미 배정된 기존 회사)만큼 빼고 */
function generate(region, quota, legacyList) {
  const list = byRegion.get(region.id);
  const domainLeft = { ...quota.domains };
  const tierLeft = { ...quota.tiers };
  for (const c of legacyList) {
    domainLeft[c.domain]--;
    tierLeft[c.tier]--;
  }
  for (const [k, v] of [...Object.entries(domainLeft), ...Object.entries(tierLeft)]) {
    if (v < 0) throw new Error(`${region.id}: legacy exceeds ${k}`);
  }
  // 규모 칸마다 남은 분야 중 가장 많이 남은 곳 (SI는 게임 제외) → 분야·규모가 고르게 섞인다
  const order = ['SI', 'LARGE', 'MID', 'STARTUP', 'SME'];
  const counters = countersOf.get(region.id);
  for (const tier of order) {
    for (let k = 0; k < tierLeft[tier]; k++) {
      const candidates = DOMAIN_ORDER.filter((d) => (domainLeft[d] ?? 0) > 0 && (tier !== 'SI' || SI_DOMAINS.has(d)));
      if (candidates.length === 0) throw new Error(`${region.id}: no domain for ${tier}`);
      const most = Math.max(...candidates.map((d) => domainLeft[d]));
      const domain = pick(candidates.filter((d) => domainLeft[d] === most));
      domainLeft[domain]--;
      const key = `${domain}-${tier}`;
      counters[key] = (counters[key] ?? 0) + 1;
      const id = `${region.id}-${domain.toLowerCase().replace(/_/g, '-')}-${tier.toLowerCase()}-${counters[key]}`;
      list.push({
        id,
        name: makeName(domain, tier),
        domain,
        tier,
        ...makePosting(region, domain, tier),
        regionId: region.id,
      });
    }
  }
}
const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
for (const region of REGIONS) generate(region, region, [...byRegion.get(region.id)]);
// 2차: 추가분 (별도 난수 흐름)
rand = mulberry32(SEED + 1);
for (const region of REGIONS) {
  if (sum(region.extra.domains) !== sum(region.extra.tiers)) throw new Error(`${region.id}: extra mismatch`);
  generate(region, region.extra, []);
}
// 3차: 5-1i 추가분 (별도 난수 흐름 → 1·2차 결과와 id는 그대로)
rand = mulberry32(SEED + 2);
for (const region of REGIONS) {
  if (sum(region.extra2.domains) !== sum(region.extra2.tiers)) throw new Error(`${region.id}: extra2 mismatch`);
  generate(region, region.extra2, []);
}
// 4차: 6-C 새 분야 추가분 (별도 난수 흐름 → 1~3차 결과와 id는 그대로)
rand = mulberry32(SEED + 3);
for (const region of REGIONS) {
  if (sum(region.extra3.domains) !== sum(region.extra3.tiers)) throw new Error(`${region.id}: extra3 mismatch`);
  generate(region, region.extra3, []);
}
for (const region of REGIONS) {
  const expected = sum(region.domains) + sum(region.extra.domains) + sum(region.extra2.domains) + sum(region.extra3.domains);
  if (byRegion.get(region.id).length !== expected) throw new Error(`${region.id}: ${byRegion.get(region.id).length} != ${expected}`);
}

// ===== 검증 + 쓰기 =====

const all = [...byRegion.values()].flat();
const blocked = all.filter((c) => isBlocked(c.name));
if (blocked.length > 0) throw new Error(`blocked names: ${blocked.map((c) => c.name).join(', ')}`);
if (new Set(all.map((c) => c.name)).size !== all.length) throw new Error('duplicate names');
if (new Set(all.map((c) => c.id)).size !== all.length) throw new Error('duplicate ids');

const FIELD_ORDER = ['id', 'name', 'domain', 'tier', 'role', 'requiredSkills', 'requirements', 'preferred', 'description', 'regionId'];
const ordered = (c) => Object.fromEntries(FIELD_ORDER.map((k) => [k, c[k]]));

fs.mkdirSync(path.join(RES, 'IT'), { recursive: true });
for (const region of REGIONS) {
  const list = byRegion
    .get(region.id)
    .sort((a, b) => DOMAIN_ORDER.indexOf(a.domain) - DOMAIN_ORDER.indexOf(b.domain) || TIERS.indexOf(a.tier) - TIERS.indexOf(b.tier) || a.id.localeCompare(b.id))
    .map(ordered);
  fs.writeFileSync(path.join(RES, 'IT', `${region.id}.json`), `${JSON.stringify(list, null, 2)}\n`);
}
const regions = REGIONS.map((r, i) => ({
  id: r.id,
  name: r.name,
  description: r.description,
  specialty: r.specialty,
  companyCount: sum(r.domains) + sum(r.extra.domains) + sum(r.extra2.domains) + sum(r.extra3.domains),
  mapSeed: SEED + i * 7919,
  pin: r.pin,
  center: r.center,
}));
fs.writeFileSync(path.join(RES, 'regions.json'), `${JSON.stringify(regions, null, 2)}\n`);
console.log(`[GENERATE] regions=${regions.length} companies=${all.length} legacy=${legacy.length} blocked=${blocked.length}`);
for (const r of REGIONS) {
  const list = byRegion.get(r.id);
  const t = Object.fromEntries(TIERS.map((x) => [x, list.filter((c) => c.tier === x).length]));
  console.log(`  ${r.id} ${list.length} ${JSON.stringify(t)}`);
}
