/**
 * Menu — numbered items, mode-selection screen, draggable infinite grid picker.
 */

import * as THREE from 'three';

/**
 * Menu state — holds references to menu elements.
 */
export interface MenuState {
  group: THREE.Group;
  items: THREE.Mesh[];
}

/**
 * Creates the menu system (numbered items, mode-selection, picker).
 */
export function createMenu(scene: THREE.Scene): MenuState {
  const menu = new THREE.Group();

  // Mode-selection screen (MTG vs. Geschenke)
  const modeButton1 = createMenuButton('🃏 MTG', 0xf6c8c3);
  modeButton1.position.set(-3, 0, 0);
  menu.add(modeButton1);

  const modeButton2 = createMenuButton('🎁 Geschenke', 0xe9bdb7);
  modeButton2.position.set(3, 0, 0);
  menu.add(modeButton2);

  // Numbered items (01 Karten · 02 Commanders)
  const item1 = createMenuItem('01', 'Karten', 0);
  item1.position.set(-2, -2, 0);
  menu.add(item1);

  const item2 = createMenuItem('02', 'Commanders', 1);
  item2.position.set(2, -2, 0);
  menu.add(item2);

  scene.add(menu);

  return {
    group: menu,
    items: [modeButton1, modeButton2, item1, item2],
  };
}

/**
 * Creates a menu button.
 */
function createMenuButton(text: string, color: number): THREE.Mesh {
  const geometry = new THREE.PlaneGeometry(2.5, 1);
  const material = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.4,
    metalness: 0.1,
    emissive: color,
    emissiveIntensity: 0.2,
  });

  const mesh = new THREE.Mesh(geometry, material);
  return mesh;
}

/**
 * Creates a menu item (numbered).
 */
function createMenuItem(number: string, label: string, index: number): THREE.Mesh {
  const geometry = new THREE.PlaneGeometry(2, 0.8);
  const material = new THREE.MeshStandardMaterial({
    color: 0xe7e7e7,
    roughness: 0.5,
    metalness: 0.05,
  });

  const mesh = new THREE.Mesh(geometry, material);
  return mesh;
}

/**
 * Updates the menu (animation).
 */
export function updateMenu(menu: MenuState, deltaTime: number, time: number): void {
  // Gentle floating motion
  menu.group.position.y = Math.sin(time * 0.5) * 0.1;
}
