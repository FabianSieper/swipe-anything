/**
 * Mode registry — all available swipe modes.
 */

import type { ModeDefinition } from '../model/item';
import { mtgMode } from './mtg';
import { geschenkeMode } from './geschenke';

export const MODES: Record<string, ModeDefinition> = {
  mtg: mtgMode,
  geschenke: geschenkeMode,
};

export const MODE_IDS = Object.keys(MODES);

export function getMode(id: string): ModeDefinition | undefined {
  return MODES[id];
}

export function getDefaultModeId(): string {
  return 'mtg';
}
