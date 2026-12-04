/**
 * Drag physics — cards tilt with mouse (rotateX/rotateY) with velocity curves.
 */

import * as THREE from 'three';

/**
 * Drag state — holds references to drag physics.
 */
export interface DragState {
  isDragging: boolean;
  startX: number;
  startY: number;
  startT: number;
  dx: number;
  velocity: number;
}

/**
 * Creates the drag physics system.
 */
export function createDragPhysics(): DragState {
  return {
    isDragging: false,
    startX: 0,
    startY: 0,
    startT: 0,
    dx: 0,
    velocity: 0,
  };
}

/**
 * Updates the drag physics (velocity curves).
 */
export function updateDragPhysics(drag: DragState, clientX: number, clientY: number): void {
  if (!drag.isDragging) return;

  drag.dx = clientX - drag.startX;
  const dt = (performance.now() - drag.startT) / 1000;
  drag.velocity = dt > 0 ? drag.dx / dt : 0;
}

/**
 * Applies drag physics to a card (tilt + shine).
 */
export function applyDragToCard(drag: DragState, card: HTMLElement, stack: HTMLElement): void {
  const rect = stack.getBoundingClientRect();
  const dx = (drag.startX - (rect.left + rect.width / 2)) / rect.width;
  const dy = (drag.startY - (rect.top + rect.height / 2)) / rect.height;

  const rx = Math.max(-12, Math.min(12, dy * 14));
  const ry = Math.max(-16, Math.min(16, dx * 20));

  card.style.setProperty('--rx', rx.toFixed(2) + 'deg');
  card.style.setProperty('--ry', ry.toFixed(2) + 'deg');

  const px = ((drag.startX - rect.left) / rect.width) * 100;
  const py = ((drag.startY - rect.top) / rect.height) * 100;

  card.style.setProperty('--mx', Math.max(0, Math.min(100, px)).toFixed(1) + '%');
  card.style.setProperty('--my', Math.max(0, Math.min(100, py)).toFixed(1) + '%');

  const dist = Math.sqrt(dx * dx + dy * dy);
  card.style.setProperty('--shine', dist < 1.4 ? '1' : '0');
}
