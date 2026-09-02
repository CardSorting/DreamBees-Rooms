/**
 * DreamBees Rooms - Collaborative Card Inspection Manager
 * Tracks who is actively inspecting/reviewing which artwork and highlights the card in real-time.
 */

import { Author, IEventBus } from '../types/index';

export class InspectionManager {
  eventBus: IEventBus;
  // Map<artId, Map<userId, userObject>>
  cardInspectors: Map<string, Map<string, Author>>;

  constructor(eventBus: IEventBus) {
    this.eventBus = eventBus;
    this.cardInspectors = new Map();
  }

  startInspection(artId: string | number, user: Author): void {
    if (!artId || !user) return;
    const strArtId = String(artId);

    if (!this.cardInspectors.has(strArtId)) {
      this.cardInspectors.set(strArtId, new Map());
    }

    this.cardInspectors.get(strArtId)!.set(user.id || user.tag, user);
    this.updateCardUi(strArtId);
    this.eventBus.emit('inspection-updated', { artId: strArtId, inspectors: this.getInspectors(strArtId) });
  }

  stopInspection(artId: string | number, userId: string): void {
    if (!artId || !userId) return;
    const strArtId = String(artId);

    if (this.cardInspectors.has(strArtId)) {
      this.cardInspectors.get(strArtId)!.delete(userId);
      if (this.cardInspectors.get(strArtId)!.size === 0) {
        this.cardInspectors.delete(strArtId);
      }
    }

    this.updateCardUi(strArtId);
    this.eventBus.emit('inspection-updated', { artId: strArtId, inspectors: this.getInspectors(strArtId) });
  }

  getInspectors(artId: string | number): Author[] {
    const strArtId = String(artId);
    if (!this.cardInspectors.has(strArtId)) return [];
    return Array.from(this.cardInspectors.get(strArtId)!.values());
  }

  updateCardUi(artId: string | number): void {
    const card = document.getElementById(`card-${artId}`);
    if (!card) return;

    const inspectors = this.getInspectors(artId);
    let inspectorPill = card.querySelector('.card-inspecting-stack');

    if (inspectors.length === 0) {
      card.classList.remove('is-being-inspected');
      card.style.removeProperty('--inspect-color');
      if (inspectorPill) inspectorPill.remove();
      return;
    }

    const primaryUser = inspectors[0];
    const accentColor = primaryUser.avatarColor || '#06b6d4';

    card.classList.add('is-being-inspected');
    card.style.setProperty('--inspect-color', accentColor);

    if (!inspectorPill) {
      inspectorPill = document.createElement('div');
      inspectorPill.className = 'card-inspecting-stack';
      card.appendChild(inspectorPill);
    }

    const textLabel = inspectors.length === 1
      ? `${primaryUser.name.split(' ')[0]} inspecting`
      : `${inspectors.length} inspecting`;

    inspectorPill.innerHTML = `
      <div class="inspecting-avatars-cluster">
        ${inspectors.map(u => `
          <div class="mini-inspector-bubble" style="background: ${u.avatarColor || '#6366f1'};" title="${u.name} is inspecting">
            ${u.avatarEmoji || '🧑'}
          </div>
        `).join('')}
      </div>
      <span class="inspecting-label-text">${textLabel}</span>
      <span class="inspecting-pulse-dot" style="background: ${accentColor}; box-shadow: 0 0 8px ${accentColor};"></span>
    `;
  }
}
