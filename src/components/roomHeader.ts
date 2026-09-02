/**
 * DreamBees Rooms - Twitter / X (x.com) Style Horizontal Top Header
 * 
 * Top Header Tabs:
 * 1. 🌐 Global Stream (/rooms/mainstream)
 * 2. 🔒 Private Studio (/rooms/silo-you)
 * 3. 👥 Alpha Syndicate (/rooms/group-alpha)
 * 4. 👥 3D Worldbuilders (/rooms/group-3d)
 * 5. 👥 Cyber Vanguard (/rooms/group-cyber)
 * + Custom / Other Style Rooms
 */

import { Room, IEventBus } from '../types/index';
import { ROUTES } from '../lib/routes';
import { navigateTo, updateSearchParam } from '../lib/navigation';
import { SoundFx } from './soundFx';

export function renderRoomHeader(
  headerContainer: HTMLElement | null,
  room: Room | null,
  allRooms: Room[],
  eventBus: IEventBus
): void {
  if (!headerContainer) return;

  const groupRooms = allRooms.filter(r => r.isGroup);
  const otherRooms = allRooms.filter(r => r.id !== 'mainstream' && r.id !== 'silo-you' && !r.isGroup);

  const currentRoomId = room?.id || 'mainstream';

  headerContainer.className = 'room-top-header x-top-header';
  headerContainer.innerHTML = `
    <!-- X-Style Horizontal Timeline Tabs Track -->
    <div class="x-top-tabs-track">
      <!-- 1. Global Public Stream -->
      <a href="${ROUTES.room('mainstream')}" class="x-top-tab ${currentRoomId === 'mainstream' ? 'active' : ''}" data-room-id="mainstream" title="Global Public Stream">
        <span class="x-tab-text">🌐 Global Stream</span>
        ${currentRoomId === 'mainstream' ? `<div class="x-tab-indicator"></div>` : ''}
      </a>

      <!-- 2. Solo Private Studio -->
      <a href="${ROUTES.room('silo-you')}" class="x-top-tab ${currentRoomId === 'silo-you' ? 'active' : ''}" data-room-id="silo-you" title="Your Solo Private Production Sandbox">
        <span class="x-tab-text">🔒 Private Studio</span>
        ${currentRoomId === 'silo-you' ? `<div class="x-tab-indicator"></div>` : ''}
      </a>

      <!-- 3. Private Creator Group Streams -->
      ${groupRooms.map(gr => {
        const isActive = gr.id === currentRoomId;
        return `
          <a href="${ROUTES.room(gr.id)}" class="x-top-tab ${isActive ? 'active' : ''}" data-room-id="${gr.id}" title="${gr.title} (Invite-Only Group Stream)">
            <span class="x-tab-text">${gr.icon || '👥'} ${gr.title.replace('👥 ', '')}</span>
            ${isActive ? `<div class="x-tab-indicator"></div>` : ''}
          </a>
        `;
      }).join('')}

      <!-- 4. Other Style Substrates -->
      ${otherRooms.map(r => {
        const isActive = r.id === currentRoomId;
        return `
          <a href="${ROUTES.room(r.id)}" class="x-top-tab ${isActive ? 'active' : ''}" data-room-id="${r.id}" title="${r.title}">
            <span class="x-tab-text">${r.icon || '🌸'} #${r.name}</span>
            ${isActive ? `<div class="x-tab-indicator"></div>` : ''}
          </a>
        `;
      }).join('')}
    </div>

    <!-- Right Tools: 🔗 Share Canonical Room, ＋ Create Group/Room & ⚙️ Settings -->
    <div class="x-top-right-tools">
      <button class="x-top-icon-btn" id="header-share-room-btn" title="Copy Canonical Room Permalink">
        <span>🔗</span>
      </button>
      <button class="x-top-icon-btn" id="header-create-room-btn" title="Create Custom Style Room / Group Stream">
        <span>＋</span>
      </button>
      <button class="x-top-icon-btn" id="header-timeline-settings-btn" title="Timeline Settings & DNA Parameters">
        <span>⚙️</span>
      </button>
    </div>
  `;

  // Update Global Ambient Glow Background
  const ambientGlowEl = document.getElementById('ambient-glow');
  if (ambientGlowEl && room?.ambient) {
    ambientGlowEl.style.background = `
      radial-gradient(circle at 20% 15%, ${room.ambient.glow} 0%, transparent 60%),
      radial-gradient(circle at 80% 85%, ${(room.ambient as any).secondary || room.ambient.accent}15 0%, transparent 60%)
    `;
  }

  // Attach Event Handlers
  headerContainer.querySelector('#header-share-room-btn')?.addEventListener('click', (e) => {
    e.preventDefault();
    if (!room) return;
    const canonical = `https://dreambeesai.com${ROUTES.room(room.id)}`;
    if (navigator.clipboard) {
      navigator.clipboard.writeText(canonical);
      SoundFx.playSuccess();
      const toast = document.querySelector('#multiplayer-toast-container');
      if (toast) {
        const item = document.createElement('div');
        item.className = 'collab-toast active';
        item.innerHTML = `<span>🔗</span> Copied: ${canonical}`;
        toast.appendChild(item);
        setTimeout(() => item.remove(), 2500);
      }
    }
  });

  headerContainer.querySelectorAll('.x-top-tab').forEach(tab => {
    tab.addEventListener('click', (e: any) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      const targetRoomId = tab.getAttribute('data-room-id');
      if (targetRoomId) {
        navigateTo(ROUTES.room(targetRoomId));
        eventBus.emit('switch-room', { roomId: targetRoomId });
        eventBus.emit('exit-tournament');
      }
    });
  });

  headerContainer.querySelector('#header-create-room-btn')?.addEventListener('click', (e) => {
    e.preventDefault();
    updateSearchParam('modal', 'create-room', false);
    eventBus.emit('open-create-room');
  });

  headerContainer.querySelector('#header-timeline-settings-btn')?.addEventListener('click', (e) => {
    e.preventDefault();
    updateSearchParam('modal', 'dna', false);
    eventBus.emit('open-dna-tuner', { room });
  });
}
