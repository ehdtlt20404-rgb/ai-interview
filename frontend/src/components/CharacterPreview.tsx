import * as Phaser from 'phaser';
import { useEffect, useRef } from 'react';

import type { CharacterAppearanceV2 } from '../game/character/limezu/appearanceV2';
import { REGISTRY_APPEARANCE, REGISTRY_PREVIEW_MODE } from '../game/config/keys';
import { createPreviewGameConfig } from '../game/config/previewConfig';
import type { PreviewMode } from '../game/scenes/PreviewScene';
import styles from './CharacterPreview.module.css';

interface Props {
  appearance: CharacterAppearanceV2;
  mode: PreviewMode;
}

/** Phaser 작은 인스턴스로 그린 캐릭터 미리보기. 값이 바뀌면 registry로만 전달한다 (게임은 1개 유지) */
export function CharacterPreview({ appearance, mode }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const gameRef = useRef<Phaser.Game | null>(null);
  const latest = useRef({ appearance, mode });

  useEffect(() => {
    latest.current = { appearance, mode };
    gameRef.current?.registry.set(REGISTRY_APPEARANCE, appearance);
    gameRef.current?.registry.set(REGISTRY_PREVIEW_MODE, mode);
  }, [appearance, mode]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return undefined;
    }
    const game = new Phaser.Game(createPreviewGameConfig(container, latest.current.appearance, latest.current.mode));
    gameRef.current = game;
    return () => {
      gameRef.current = null;
      game.destroy(true);
    };
  }, []);

  return <div ref={containerRef} className={styles.preview} data-testid="character-preview" />;
}
