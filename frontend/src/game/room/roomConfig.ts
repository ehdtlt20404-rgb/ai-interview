import * as Phaser from 'phaser';

import { RoomScene, type RoomSceneData } from './RoomScene';
import { ROOM_HEIGHT, ROOM_WIDTH } from './roomLayout';

export const ROOM_SCENE_KEY = 'RoomScene';

/** 면접실 게임 설정. 씬은 부팅 후 init 데이터와 함께 시작한다 */
export function createRoomGameConfig(parent: HTMLElement, data: RoomSceneData): Phaser.Types.Core.GameConfig {
  return {
    type: Phaser.AUTO,
    parent,
    width: ROOM_WIDTH,
    height: ROOM_HEIGHT,
    backgroundColor: '#000000',
    // 캐릭터(2배 확대)는 도트를 유지하고, 글자·도형은 축소 표시돼도 부드럽게
    smoothPixelArt: true,
    // 키 입력은 React 입력창이 받는다 (Enter 스킵은 React가 room:skip-typing으로 보낸다)
    input: { keyboard: false },
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_HORIZONTALLY },
    scene: [],
    callbacks: {
      postBoot: (game) => {
        game.scene.add(ROOM_SCENE_KEY, RoomScene, true, data);
      },
    },
  };
}
