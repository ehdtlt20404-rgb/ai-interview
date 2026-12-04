import boldUrl from 'galmuri/dist/Galmuri11-Bold.woff2?url';
import regularUrl from 'galmuri/dist/Galmuri11.woff2?url';

/** 게임 UI 픽셀 한글 폰트 (Galmuri, SIL OFL 1.1). 11px 배수에서 가장 또렷하다 */
export const GAME_FONT = 'Galmuri11';
export const GAME_FONT_STACK = `${GAME_FONT}, Pretendard, 'Malgun Gothic', sans-serif`;

let loading: Promise<boolean> | null = null;

/**
 * Galmuri11 보통·굵게를 등록하고 내려받는다 (Phaser 글자는 폰트가 준비된 뒤 그려야 한다).
 * FontFace가 없는 환경(테스트)이나 실패·시간 초과면 false — 대체 글꼴로 그대로 진행한다.
 */
export function loadGameFont(timeoutMs = 2500): Promise<boolean> {
  if (typeof FontFace === 'undefined' || typeof document === 'undefined' || !document.fonts) {
    return Promise.resolve(false);
  }
  loading ??= (() => {
    const faces = [
      new FontFace(GAME_FONT, `url(${regularUrl}) format('woff2')`, { weight: '400' }),
      new FontFace(GAME_FONT, `url(${boldUrl}) format('woff2')`, { weight: '700' }),
    ];
    faces.forEach((f) => document.fonts.add(f));
    const loaded = Promise.all(faces.map((f) => f.load())).then(() => true);
    const timeout = new Promise<boolean>((resolve) => setTimeout(() => resolve(false), timeoutMs));
    return Promise.race([loaded, timeout]).catch(() => false);
  })();
  return loading;
}
