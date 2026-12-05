/**
 * Mode registry — all available swipe modes.
 */

import type { ModeDefinition } from '../model/item';
import { mtgMode } from './mtg';
import { geschenkeMode } from './geschenke';

/**
 * The known mode ids (typed literal union, not a bare string).
 */
export type ModeId = 'mtg' | 'geschenke';

export const MODES: Record<ModeId, ModeDefinition> = {
  mtg: mtgMode,
  geschenke: geschenkeMode,
};
