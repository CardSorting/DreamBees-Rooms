/**
 * DreamBees Rooms - Twitter / X (x.com) Style Horizontal Top Header
 * 
 * Top Header Tabs:
 * 1. 🌐 Global Stream (Main Public Feed)
 * 2. 🔒 Private Studio (Solo Production Sandbox)
 * 3. 👥 Alpha Syndicate (Private Group Stream)
 * 4. 👥 3D Worldbuilders (Private Group Stream)
 * 5. 👥 Cyber Vanguard (Private Group Stream)
 * + Custom / Other Style Rooms
 */

import { Room, IEventBus } from '../types/index';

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
      <button class="x-top-tab ${currentRoomId === 'mainstream' ? 'active' : ''}" data-room-id="mainstream" title="Global Public Stream">
        <span class="x-tab-text">🌐 Global Stream</span>
        ${currentRoomId === 'mainstream' ? `<div class="x-tab-indicator"></div>` : ''}
      </button>

      <!-- 2. Solo Private Studio -->
      <button class="x-top-tab ${currentRoomId === 'silo-you' ? 'active' : ''}" data-room-id="silo-you" title="Your Solo Private Production Sandbox">
        <span class="x-tab-text">🔒 Private Studio</span>
        ${currentRoomId === 'silo-you' ? `<div class="x-tab-indicator"></div>` : ''}
      </button>

      <!-- 3. Private Creator Group Streams -->
      ${groupRooms.map(gr => {
        const isActive = gr.id === currentRoomId;
        return `
          <button class="x-top-tab ${isActive ? 'active' : ''}" data-room-id="${gr.id}" title="${gr.title} (Invite-Only Group Stream)">
            <span class="x-tab-text">${gr.icon || '👥'} ${gr.title.replace('👥 ', '')}</span>
            ${isActive ? `<div class="x-tab-indicator"></div>` : ''}
          </button>
        `;
      }).join('')}

      <!-- 4. Other Style Substrates -->
      ${otherRooms.map(r => {
        const isActive = r.id === currentRoomId;
        return `
          <button class="x-top-tab ${isActive ? 'active' : ''}" data-room-id="${r.id}" title="${r.title}">
            <span class="x-tab-text">${r.icon || '🌸'} #${r.name}</span>
            ${isActive ? `<div class="x-tab-indicator"></div>` : ''}
          </button>
        `;
      }).join('')}
    </div>

    <!-- Right Tools: ＋ Create Group/Room & ⚙️ Settings -->
    <div class="x-top-right-tools">
      <button class="x-top-icon-btn" id="header-create-room-btn" title="Create Custom Style Room / Group Stream">
        <span>＋</span>
      </button>
      <button class="x-top-icon-btn" id="header-timeline-settings-btn" title="Timeline Settings">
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
  headerContainer.querySelectorAll('.x-top-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      const targetRoomId = tab.getAttribute('data-room-id');
      if (targetRoomId) {
        eventBus.emit('switch-room', { roomId: targetRoomId });
        eventBus.emit('exit-tournament');
      }
    });
  });

  headerContainer.querySelector('#header-create-room-btn')?.addEventListener('click', () => {
    eventBus.emit('open-create-room');
  });

  headerContainer.querySelector('#header-timeline-settings-btn')?.addEventListener('click', () => {
    eventBus.emit('open-modal', { modal: 'dna', roomId: room?.id });
  });
}
