/** 개발 모드에서만 콘솔에 남긴다 (테스트·프로덕션 빌드는 import.meta.env.DEV 기준) */
export function devLog(message: string): void {
  if (import.meta.env.DEV) {
    console.log(message);
  }
}
