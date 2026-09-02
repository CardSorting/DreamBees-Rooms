/**
 * DreamBees Rooms - Live Multiplayer Presence Manager
 * Clean, non-intrusive collaborator presence without distracting floating cursors.
 */

import { Author } from '../types/index';

export class LiveCursorManager {
  layer: HTMLElement | null;

  constructor(layerContainer: HTMLElement | null) {
    this.layer = layerContainer;
    if (this.layer) {
      this.layer.innerHTML = '';
      this.layer.style.display = 'none'; // Completely hidden
    }
  }

  // Ghost cursors removed to maintain clean focus & flow
  moveCursorToElement(): void {}
  startOrganicPeerMovement(): void {}
  stopOrganicPeerMovement(): void {}
  hideCursor(): void {}

  attachCardViewerBadge(cardEl: HTMLElement | null, peer: Author | null): void {
    if (!cardEl || !peer) return;
    let viewersBox = cardEl.querySelector('.card-live-viewers') as HTMLElement | null;
    if (!viewersBox) {
      viewersBox = document.createElement('div');
      viewersBox.className = 'card-live-viewers';
      cardEl.appendChild(viewersBox);
    }

    viewersBox.innerHTML = `
      <div class="viewer-mini-bubble" style="background: ${peer.avatarColor || '#6366f1'};">
        ${peer.avatarEmoji || '🧑'}
      </div>
      <span class="viewer-label">${peer.name.split(' ')[0]} reviewed</span>
    `;

    setTimeout(() => {
      if (viewersBox && viewersBox.parentNode) {
        viewersBox.remove();
      }
    }, 4500);
  }
}
