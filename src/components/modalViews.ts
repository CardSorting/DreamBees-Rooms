/**
 * DreamBees Rooms - Modal Views
 * 1. 4K Lightbox Inspector
 * 2. Style DNA Parameter Tuner
 * 3. Custom Room Creator Modal
 * 4. Publish / Share to All-Team Mainstream Modal with Project Labeling
 */

import { Room, Artwork, IEventBus } from '../types/index';
import { SoundFx } from './soundFx';
import { closeModalFromUrl } from '../lib/navigation';

export function setupModalSystem(
  eventBus: IEventBus,
  getRooms: () => Room[],
  getCurrentRoom: () => Room,
  inspectionManager: any,
  prestigeManager: any
): void {
  const modalRoot = document.getElementById('modal-root');
  if (!modalRoot) return;

  eventBus.on('open-modal', ({ modal, art, roomId }: { modal: string; art?: Artwork; roomId?: string }) => {
    const room = roomId ? getRooms().find(r => r.id === roomId) || getCurrentRoom() : getCurrentRoom();
    openModal(modal, { art, room });
  });

  eventBus.on('open-create-room', () => {
    openModal('create-room', { room: getCurrentRoom() });
  });

  eventBus.on('open-publish-modal', ({ art }: { art: Artwork }) => {
    openModal('publish', { art, room: getCurrentRoom() });
  });

  function openModal(type: string, data: { art?: Artwork; room?: Room }): void {
    if (!modalRoot) return;
    modalRoot.innerHTML = '';
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';

    let contentHtml = '';

    if (type === 'lightbox' && data.art) {
      const currentUser = { id: 'user', name: 'You', tag: 'you', role: 'Lead Designer', avatarColor: '#06b6d4', avatarEmoji: '🧑' };
      inspectionManager?.startInspection(data.art.id, currentUser);
      contentHtml = renderLightboxModal(data.art, inspectionManager);
    } else if (type === 'dna' && data.room) {
      contentHtml = renderDnaModal(data.room);
    } else if (type === 'create-room') {
      contentHtml = renderCreateRoomModal();
    } else if (type === 'publish' && data.art) {
      contentHtml = renderPublishToMainstreamModal(data.art, data.room);
    } else if (type === 'invite-creator' && data.room) {
      contentHtml = renderInviteCreatorModal(data.room);
    } else if (type === 'leaderboard') {
      prestigeManager?.renderLeaderboardModal(backdrop, closeModal);
      modalRoot.appendChild(backdrop);
      attachModalBaseListeners(backdrop, closeModal, type, data);
      return;
    }

    backdrop.innerHTML = contentHtml;
    modalRoot.appendChild(backdrop);
    attachModalBaseListeners(backdrop, closeModal, type, data);
  }

  function closeModal(type?: string, data?: { art?: Artwork; room?: Room }): void {
    if (type === 'lightbox' && data?.art) {
      inspectionManager?.stopInspection(data.art.id, 'user');
    }
    if (modalRoot) modalRoot.innerHTML = '';
    closeModalFromUrl();
  }

  function attachModalBaseListeners(
    backdrop: HTMLElement,
    closeModalFn: (type?: string, data?: { art?: Artwork; room?: Room }) => void,
    type?: string,
    data?: { art?: Artwork; room?: Room }
  ): void {
    // Close handlers
    backdrop.addEventListener('click', (e) => {
      const target = e.target as HTMLElement | null;
      if (target === backdrop || target?.closest('.modal-close-btn')) {
        closeModalFn(type, data);
      }
    });

    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeModalFn(type, data);
        document.removeEventListener('keydown', handleEsc);
      }
    };

    document.addEventListener('keydown', handleEsc);

    // Attach listeners
    if (type === 'lightbox' && data?.art) {
      attachLightboxListeners(backdrop, data.art, eventBus, () => closeModalFn(type, data));
    } else if (type === 'dna' && data?.room) {
      attachDnaListeners(backdrop, data.room, eventBus, () => closeModalFn(type, data));
    } else if (type === 'create-room') {
      attachCreateRoomListeners(backdrop, eventBus, () => closeModalFn(type, data));
    } else if (type === 'publish' && data?.art) {
      attachPublishListeners(backdrop, data.art, data.room, eventBus, () => closeModalFn(type, data));
    } else if (type === 'invite-creator' && data?.room) {
      attachInviteCreatorListeners(backdrop, data.room, eventBus, () => closeModalFn(type, data));
    }
  }
}

// --------------------------------------------------------------------------
// 1. Lightbox Modal (Compressed)
// --------------------------------------------------------------------------
function renderLightboxModal(art: Artwork, inspectionManager: any): string {
  if (!art) return '';

  const inspectors = inspectionManager ? inspectionManager.getInspectors(art.id) : [{ name: 'You', avatarColor: '#06b6d4', avatarEmoji: '🧑' }];

  return `
    <div class="modal-card lightbox-card">
      <div class="lightbox-image-side">
        <img src="${art.image}" alt="${escapeHtml(art.prompt)}" class="lightbox-main-img" />
      </div>

      <div class="lightbox-meta-side">
        <div style="display: flex; align-items: center; justify-content: space-between;">
          <div style="font-family: var(--font-mono); font-weight: 700; color: var(--theme-accent); font-size: 13px;">
            #${art.id}
          </div>
          <button class="modal-close-btn">✕</button>
        </div>

        <!-- Live Spectators Reviewing Presence Shelf -->
        <div class="lightbox-spectators-shelf">
          <div class="lightbox-spectator-list">
            <span>👁️ Live:</span>
            ${inspectors.map((u: any) => `
              <span style="display: inline-flex; align-items: center; gap: 3px; background: rgba(0,0,0,0.3); padding: 1px 5px; border-radius: 999px; font-size: 10px;">
                <span>${u.avatarEmoji || '🧑'}</span>
                <span>${u.name}</span>
              </span>
            `).join('')}
          </div>
          <span class="live-pulse-dot"></span>
        </div>

        <div>
          <div style="font-size: 10px; font-weight: 700; color: var(--text-dimmed); text-transform: uppercase;">Creator</div>
          <div style="font-size: 12.5px; font-weight: 600; color: var(--text-header);">
            ${art.author?.name || 'Anonymous'} (@${art.author?.tag || 'anon'})
          </div>
        </div>

        <div>
          <div style="font-size: 10px; font-weight: 700; color: var(--text-dimmed); text-transform: uppercase;">Prompt</div>
          <div style="font-size: 11.5px; color: var(--text-primary); line-height: 1.35; margin-top: 2px;">
            "${escapeHtml(art.prompt)}"
          </div>
        </div>

        ${art.tokens && art.tokens.length ? `
          <div>
            <div style="font-size: 10px; font-weight: 700; color: var(--text-dimmed); text-transform: uppercase; margin-bottom: 4px;">Latent Tokens</div>
            <div style="display: flex; flex-wrap: wrap; gap: 4px;">
              ${art.tokens.map(t => `<span class="hero-token-chip" style="font-size: 10px; padding: 2px 6px;">${escapeHtml(t)}</span>`).join('')}
            </div>
          </div>
        ` : ''}

        <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 6px; padding: 8px 10px; background: rgba(0, 0, 0, 0.4); border-radius: var(--radius-sm); border: 1px solid var(--border-subtle); font-size: 11px;">
          <div><span style="color: var(--text-dimmed);">Category:</span> <span style="font-family: var(--font-mono); color: #a5b4fc;">${art.project || 'Key Visuals'}</span></div>
          <div><span style="color: var(--text-dimmed);">Tier:</span> <span style="font-family: var(--font-mono); color: #fbbf24;">${art.tier || 'A'}</span></div>
          <div><span style="color: var(--text-dimmed);">Ratio:</span> <span style="font-family: var(--font-mono); color: #fff;">${art.aspectRatio || '1:1'}</span></div>
          <div><span style="color: var(--text-dimmed);">Seed:</span> <span style="font-family: var(--font-mono); color: #fff;">${art.seed || 'Auto'}</span></div>
        </div>

        <div style="margin-top: auto; display: flex; flex-direction: column; gap: 6px;">
          <button class="dock-submit-btn" id="lightbox-remix-btn" style="width: 100%; justify-content: center; height: 34px; font-size: 12px;">
            <span>⚡</span> Remix Artwork
          </button>
          <button class="header-btn" id="lightbox-copy-btn" style="width: 100%; justify-content: center; height: 30px; font-size: 11px;">
            📋 Copy Prompt
          </button>
        </div>
      </div>
    </div>
  `;
}

function attachLightboxListeners(
  backdrop: HTMLElement,
  art: Artwork,
  eventBus: IEventBus,
  closeModal: () => void
): void {
  backdrop.querySelector('#lightbox-remix-btn')?.addEventListener('click', () => {
    closeModal();
    eventBus.emit('dock-remix', { art });
  });

  const copyBtn = backdrop.querySelector('#lightbox-copy-btn');
  copyBtn?.addEventListener('click', function(this: HTMLElement) {
    navigator.clipboard?.writeText(art.prompt);
    const orig = this.innerHTML;
    this.innerHTML = '✅ Copied!';
    setTimeout(() => { this.innerHTML = orig; }, 1500);
  });
}

// --------------------------------------------------------------------------
// 2. Publish / Share to All-Team Mainstream Modal (Compressed)
// --------------------------------------------------------------------------
function renderPublishToMainstreamModal(art: Artwork, room?: Room): string {
  if (!art) return '';

  const currentCategory = art.project || 'Key Visuals';

  return `
    <div class="modal-card" style="max-width: 480px;">
      <div class="modal-header">
        <div class="modal-title-box">
          <span>🚀</span>
          <h2 class="modal-title">Publish to Mainstream</h2>
        </div>
        <button class="modal-close-btn">✕</button>
      </div>

      <div class="modal-body" style="gap: 10px;">
        <div style="display: flex; gap: 10px; align-items: center; padding: 8px; background: rgba(0, 0, 0, 0.4); border-radius: var(--radius-sm); border: 1px solid var(--border-subtle);">
          <img src="${art.image}" alt="Thumb" style="width: 48px; height: 48px; object-fit: cover; border-radius: var(--radius-xs);" />
          <div style="display: flex; flex-direction: column; gap: 2px; overflow: hidden;">
            <div style="font-weight: 700; font-size: 12px; color: var(--theme-accent);">Art #${art.id} from ${room?.title || 'Your Studio'}</div>
            <div style="font-size: 11px; color: var(--text-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
              "${escapeHtml(art.prompt)}"
            </div>
          </div>
        </div>

        <!-- 1. Select Project Category Label -->
        <div class="dna-param-group">
          <label class="dna-label">
            <span>🏷️ Project Destination</span>
          </label>
          <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 4px; margin-top: 2px;" id="publish-category-shelf">
            <button class="project-filter-pill ${currentCategory === 'Key Visuals' ? 'active' : ''}" data-cat="Key Visuals" style="justify-content: center; height: 30px; font-size: 11px;">
              🎯 Key Visuals
            </button>
            <button class="project-filter-pill ${currentCategory === 'Mobile 3D' ? 'active' : ''}" data-cat="Mobile 3D" style="justify-content: center; height: 30px; font-size: 11px;">
              📱 Mobile 3D
            </button>
            <button class="project-filter-pill ${currentCategory === 'Social' ? 'active' : ''}" data-cat="Social" style="justify-content: center; height: 30px; font-size: 11px;">
              ✨ Social Mood
            </button>
            <button class="project-filter-pill ${currentCategory === 'R&D' ? 'active' : ''}" data-cat="R&D" style="justify-content: center; height: 30px; font-size: 11px;">
              🧪 R&D Backlog
            </button>
          </div>
        </div>

        <!-- 2. Designer Note / Critique Label -->
        <div class="dna-param-group">
          <label class="dna-label">
            <span>📌 Note for Team</span>
          </label>
          <input
            type="text"
            id="publish-note-input"
            value="${art.note?.text || 'Calibrated specular rim lighting for brand key visual'}"
            placeholder="Why should the team review this asset?"
            style="padding: 6px 8px; border-radius: 4px; background: rgba(255, 255, 255, 0.06); color: #fff; font-size: 11.5px;"
          />
        </div>

        <!-- 3. Target Tier Badge -->
        <div class="dna-param-group">
          <label class="dna-label">
            <span>⭐ Recommended Rank</span>
          </label>
          <div style="display: flex; gap: 6px;" id="publish-tier-shelf">
            <button class="project-filter-pill active" data-tier="S" style="height: 28px; font-size: 11px;">⭐ S-Tier (Winner)</button>
            <button class="project-filter-pill" data-tier="A" style="height: 28px; font-size: 11px;">⭐ A-Tier</button>
            <button class="project-filter-pill" data-tier="B" style="height: 28px; font-size: 11px;">✨ WIP</button>
          </div>
        </div>

        <div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: 6px;">
          <button class="header-btn modal-close-btn" style="height: 32px; padding: 0 12px; font-size: 11.5px;">Cancel</button>
          <button class="dock-submit-btn" id="confirm-publish-btn" style="height: 32px; padding: 0 14px; font-size: 11.5px;">
            <span>🚀 Publish to Mainstream</span>
          </button>
        </div>
      </div>
    </div>
  `;
}

function attachPublishListeners(
  backdrop: HTMLElement,
  art: Artwork,
  room: Room | undefined,
  eventBus: IEventBus,
  closeModal: () => void
): void {
  let selectedCat = art.project || 'Key Visuals';
  let selectedTier = 'S';

  // Category selection
  backdrop.querySelectorAll('#publish-category-shelf .project-filter-pill').forEach(btn => {
    btn.addEventListener('click', () => {
      backdrop.querySelectorAll('#publish-category-shelf .project-filter-pill').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      selectedCat = btn.getAttribute('data-cat') || 'Key Visuals';
    });
  });

  // Tier selection
  backdrop.querySelectorAll('#publish-tier-shelf .project-filter-pill').forEach(btn => {
    btn.addEventListener('click', () => {
      backdrop.querySelectorAll('#publish-tier-shelf .project-filter-pill').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      selectedTier = btn.getAttribute('data-tier') || 'S';
    });
  });

  // Confirm publish
  backdrop.querySelector('#confirm-publish-btn')?.addEventListener('click', () => {
    const noteInput = backdrop.querySelector('#publish-note-input') as HTMLInputElement | null;
    const noteText = noteInput?.value.trim() || '';

    art.project = selectedCat;
    art.tier = selectedTier;
    art.rankScore = selectedTier === 'S' ? 28 : (selectedTier === 'A' ? 18 : 12);
    (art as any).publishedToMainstream = true;
    if (noteText) {
      art.note = { author: art.author?.name || 'You', text: noteText };
    }

    SoundFx.playSuccess();
    closeModal();

    // Broadcast publish event
    eventBus.emit('art-published-to-mainstream', { art, room, category: selectedCat, note: noteText });
    eventBus.emit('trigger-firework', { emoji: '🚀' });
  });
}

// --------------------------------------------------------------------------
// 3. Style DNA Modal (Compressed)
// --------------------------------------------------------------------------
function renderDnaModal(room: Room): string {
  const dna = room.styleDna || {
    prefix: '',
    negative: '',
    cfgScale: 7.5,
    steps: 25,
    sampler: 'DPM++ 2M Karras',
    seed: 42,
    activeTokens: []
  };

  return `
    <div class="modal-card" style="max-width: 500px;">
      <div class="modal-header">
        <div class="modal-title-box">
          <span>🧬</span>
          <h2 class="modal-title">Style DNA Tuner — #${room.name || room.title}</h2>
        </div>
        <button class="modal-close-btn">✕</button>
      </div>

      <div class="modal-body" style="gap: 8px;">
        <div class="dna-grid">
          <div class="dna-param-group">
            <label class="dna-label">
              <span>Prompt Prefix</span>
            </label>
            <input type="text" id="dna-prefix-input" value="${escapeHtml(dna.prefix || '')}" style="padding: 5px 8px; border-radius: 4px; font-size: 11px;" />
          </div>

          <div class="dna-param-group">
            <label class="dna-label">
              <span>Negative Prompt</span>
            </label>
            <input type="text" id="dna-negative-input" value="${escapeHtml(dna.negative || '')}" style="padding: 5px 8px; border-radius: 4px; font-size: 11px;" />
          </div>

          <div class="dna-param-group">
            <label class="dna-label">
              <span>Guidance (CFG)</span>
              <span id="cfg-val-display" style="color: var(--theme-accent); font-family: var(--font-mono);">${dna.cfgScale || 7.5}</span>
            </label>
            <input type="range" class="dna-slider" id="dna-cfg-slider" min="1" max="20" step="0.5" value="${dna.cfgScale || 7.5}" />
          </div>

          <div class="dna-param-group">
            <label class="dna-label">
              <span>Steps</span>
              <span id="steps-val-display" style="color: var(--theme-accent); font-family: var(--font-mono);">${dna.steps || 25}</span>
            </label>
            <input type="range" class="dna-slider" id="dna-steps-slider" min="10" max="50" step="1" value="${dna.steps || 25}" />
          </div>
        </div>

        <div class="dna-param-group">
          <label class="dna-label">
            <span>Active Latent Weight Tokens</span>
          </label>
          <div class="dna-tokens-list" id="dna-tokens-container">
            ${(dna.activeTokens || []).map((t, idx) => `
              <div class="dna-token-row">
                <span class="dna-token-name">${t.name}</span>
                <input type="range" class="dna-slider token-weight-slider" data-idx="${idx}" min="0.5" max="2.0" step="0.1" value="${t.weight}" style="max-width: 100px;" />
                <span class="dna-token-weight" id="tw-${idx}">${t.weight}x</span>
              </div>
            `).join('')}
          </div>
        </div>

        <div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: 6px;">
          <button class="header-btn modal-close-btn" style="height: 32px; padding: 0 10px; font-size: 11px;">Cancel</button>
          <button class="dock-submit-btn" id="save-dna-btn" style="height: 32px; padding: 0 12px; font-size: 11px;">Save DNA</button>
        </div>
      </div>
    </div>
  `;
}

function attachDnaListeners(
  backdrop: HTMLElement,
  room: Room,
  eventBus: IEventBus,
  closeModal: () => void
): void {
  const cfgSlider = backdrop.querySelector('#dna-cfg-slider') as HTMLInputElement | null;
  const cfgDisplay = backdrop.querySelector('#cfg-val-display');
  const stepsSlider = backdrop.querySelector('#dna-steps-slider') as HTMLInputElement | null;
  const stepsDisplay = backdrop.querySelector('#steps-val-display');
  const saveBtn = backdrop.querySelector('#save-dna-btn');

  cfgSlider?.addEventListener('input', () => {
    if (cfgDisplay && cfgSlider) cfgDisplay.textContent = cfgSlider.value;
  });

  stepsSlider?.addEventListener('input', () => {
    if (stepsDisplay && stepsSlider) stepsDisplay.textContent = stepsSlider.value;
  });

  backdrop.querySelectorAll('.token-weight-slider').forEach(slider => {
    slider.addEventListener('input', (e) => {
      const target = e.target as HTMLInputElement;
      const idx = target.getAttribute('data-idx');
      const disp = backdrop.querySelector(`#tw-${idx}`);
      if (disp) disp.textContent = `${target.value}x`;
    });
  });

  saveBtn?.addEventListener('click', () => {
    if (!room.styleDna) {
      room.styleDna = {
        prefix: '',
        negative: '',
        cfgScale: 7.5,
        steps: 25,
        sampler: 'DPM++ 2M Karras',
        seed: 42,
        activeTokens: []
      };
    }
    const prefixInput = backdrop.querySelector('#dna-prefix-input') as HTMLInputElement | null;
    const negativeInput = backdrop.querySelector('#dna-negative-input') as HTMLInputElement | null;

    if (prefixInput) room.styleDna.prefix = prefixInput.value;
    if (negativeInput) room.styleDna.negative = negativeInput.value;
    if (cfgSlider) room.styleDna.cfgScale = parseFloat(cfgSlider.value);
    if (stepsSlider) room.styleDna.steps = parseInt(stepsSlider.value, 10);

    backdrop.querySelectorAll('.token-weight-slider').forEach(slider => {
      const target = slider as HTMLInputElement;
      const idx = parseInt(target.getAttribute('data-idx') || '0', 10);
      if (room.styleDna?.activeTokens && room.styleDna.activeTokens[idx]) {
        room.styleDna.activeTokens[idx].weight = parseFloat(target.value);
      }
    });

    closeModal();
    eventBus.emit('room-updated', { room });
  });
}

// --------------------------------------------------------------------------
// 4. Create Room Modal (Compressed)
// --------------------------------------------------------------------------
function renderCreateRoomModal(): string {
  return `
    <div class="modal-card" style="max-width: 440px;">
      <div class="modal-header">
        <div class="modal-title-box">
          <span>✨</span>
          <h2 class="modal-title">Create Style Room</h2>
        </div>
        <button class="modal-close-btn">✕</button>
      </div>

      <div class="modal-body" style="gap: 8px;">
        <div class="dna-param-group">
          <label class="dna-label">Room Identifier</label>
          <input type="text" id="new-room-id" placeholder="e.g. velvet-claymation" style="padding: 6px 8px; border-radius: 4px; font-size: 11.5px;" />
        </div>

        <div class="dna-param-group">
          <label class="dna-label">Theme Topic</label>
          <input type="text" id="new-room-topic" placeholder="e.g. Tactile handcrafted clay dioramas." style="padding: 6px 8px; border-radius: 4px; font-size: 11.5px;" />
        </div>

        <div class="dna-param-group">
          <label class="dna-label">Prompt Prefix Anchor</label>
          <input type="text" id="new-room-prefix" placeholder="e.g. clay diorama, 8k render" style="padding: 6px 8px; border-radius: 4px; font-size: 11.5px;" />
        </div>

        <div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: 6px;">
          <button class="header-btn modal-close-btn" style="height: 32px; font-size: 11px;">Cancel</button>
          <button class="dock-submit-btn" id="confirm-create-room-btn" style="height: 32px; padding: 0 12px; font-size: 11px;">Create Room</button>
        </div>
      </div>
    </div>
  `;
}

function attachCreateRoomListeners(
  backdrop: HTMLElement,
  eventBus: IEventBus,
  closeModal: () => void
): void {
  backdrop.querySelector('#confirm-create-room-btn')?.addEventListener('click', () => {
    const idInput = backdrop.querySelector('#new-room-id') as HTMLInputElement | null;
    const topicInput = backdrop.querySelector('#new-room-topic') as HTMLInputElement | null;
    const prefixInput = backdrop.querySelector('#new-room-prefix') as HTMLInputElement | null;

    const rawId = idInput?.value.trim();
    if (!rawId) return;

    const cleanId = rawId.toLowerCase().replace(/[^a-z0-9-]/g, '-');
    const topic = topicInput?.value.trim() || `Collaborative style room for #${cleanId}`;
    const prefix = prefixInput?.value.trim() || `${cleanId} aesthetic, 8k render, hyper-detail`;

    closeModal();
    eventBus.emit('create-room-confirmed', {
      id: cleanId,
      name: cleanId,
      title: cleanId.split('-').map(s => s.charAt(0).toUpperCase() + s.slice(1)).join(' '),
      icon: '✨',
      theme: 'custom',
      topic: topic,
      ambient: {
        accent: '#8b5cf6',
        glow: 'rgba(139, 92, 246, 0.35)',
        from: 'rgba(139, 92, 246, 0.14)',
        to: 'rgba(236, 72, 153, 0.08)'
      },
      styleDna: {
        prefix: prefix,
        negative: 'blurry, low quality, distortion',
        cfgScale: 7.5,
        steps: 25,
        sampler: 'DPM++ 2M Karras',
        seed: Math.floor(Math.random() * 999999),
        activeTokens: [
          { name: 'Hyper-Detail', weight: 1.3 },
          { name: 'Volumetric Light', weight: 1.2 }
        ]
      },
      quickTokens: ['Hyper-Detail', 'Volumetric Light', 'Octane Render', 'Raytracing'],
      collaborators: [
        { id: 'user', name: 'You', tag: 'you', isSelf: true, role: 'Creator', avatarColor: '#06b6d4', avatarEmoji: '🧑' }
      ],
      artworks: []
    });
  });
}

// --------------------------------------------------------------------------
// 5. Invite Creator Modal (Compressed)
// --------------------------------------------------------------------------
function renderInviteCreatorModal(room?: Room): string {
  const inviteCode = room?.inviteCode || 'STUDIO-88';
  const joinUrl = `https://dreambees.ai/stream/join/${inviteCode}`;
  const isGroup = !!room?.isGroup;

  const creators = [
    { id: 'c1', name: 'Elena Vance', role: 'Art Director', avatarColor: '#a855f7', avatarEmoji: '⚡', rep: '640 REP' },
    { id: 'c2', name: 'Kai Takahashi', role: '3D/VFX Lead', avatarColor: '#3b82f6', avatarEmoji: '🎨', rep: '710 REP' },
    { id: 'c3', name: 'Mira Sol', role: 'Generative Artist', avatarColor: '#10b981', avatarEmoji: '🌿', rep: '520 REP' },
    { id: 'c5', name: 'Ren Kuroda', role: 'Concept Lead', avatarColor: '#ec4899', avatarEmoji: '🌆', rep: '590 REP' },
    { id: 'c6', name: 'Chloe Chen', role: 'Brand Stylist', avatarEmoji: '✨', avatarColor: '#eab308', rep: '480 REP' }
  ];

  return `
    <div class="modal-card invite-creator-card" style="max-width: 400px; width: 90%; background: #0e0f16; border: 1px solid rgba(245, 158, 11, 0.3); border-radius: 12px; padding: 12px 14px; box-shadow: 0 12px 36px rgba(0,0,0,0.8); display: flex; flex-direction: column; gap: 8px;">
      <div style="display: flex; align-items: center; justify-content: space-between;">
        <div style="display: flex; align-items: center; gap: 6px;">
          <span style="font-size: 16px;">🔒</span>
          <div>
            <h2 style="font-size: 13.5px; font-weight: 800; color: #ffffff; margin: 0;">
              Invite to ${escapeHtml(room?.title || 'Stream')}
            </h2>
            <span style="font-size: 10px; color: #f59e0b; font-weight: 700;">
              ${isGroup ? '👥 Invite-Only Group' : '🔒 Solo Stream'}
            </span>
          </div>
        </div>
        <button class="modal-close-btn" style="background: transparent; border: none; color: #71767b; font-size: 14px; cursor: pointer;">✕</button>
      </div>

      <!-- Invite Code & Link Box -->
      <div style="background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.08); border-radius: 8px; padding: 6px 8px; display: flex; flex-direction: column; gap: 4px;">
        <span style="font-size: 9.5px; font-weight: 700; color: rgba(255,255,255,0.5); text-transform: uppercase;">1-Click Invite Link</span>
        <div style="display: flex; align-items: center; gap: 6px;">
          <input type="text" id="stream-invite-input" value="${joinUrl}" readonly style="flex: 1; height: 28px; background: rgba(0,0,0,0.5); border: 1px solid rgba(255,255,255,0.12); border-radius: 6px; padding: 0 8px; color: #fbbf24; font-family: var(--font-mono); font-size: 11px;" />
          <button id="btn-copy-invite-link" style="height: 28px; padding: 0 10px; border-radius: 6px; background: #fbbf24; border: none; color: #000; font-size: 11px; font-weight: 800; cursor: pointer;">
            📋 Copy
          </button>
        </div>
      </div>

      <!-- Quick Peer Invite List -->
      <div style="display: flex; flex-direction: column; gap: 4px;">
        <span style="font-size: 9.5px; font-weight: 700; color: rgba(255,255,255,0.5); text-transform: uppercase;">Direct Mesh Invites</span>
        <div style="display: flex; flex-direction: column; gap: 3px; max-height: 140px; overflow-y: auto;">
          ${creators.map(c => `
            <div style="display: flex; align-items: center; justify-content: space-between; padding: 4px 8px; background: rgba(255,255,255,0.03); border-radius: 6px;">
              <div style="display: flex; align-items: center; gap: 6px;">
                <div style="width: 22px; height: 22px; border-radius: 50%; background: ${c.avatarColor}; display: flex; align-items: center; justify-content: center; font-size: 10px;">
                  ${c.avatarEmoji}
                </div>
                <div>
                  <div style="font-size: 11px; font-weight: 700; color: #ffffff;">${c.name}</div>
                  <div style="font-size: 9px; color: rgba(255,255,255,0.4);">${c.role}</div>
                </div>
              </div>
              <button class="btn-send-peer-invite" data-peer-name="${c.name}" style="padding: 2px 8px; border-radius: var(--radius-full); background: rgba(245, 158, 11, 0.15); border: 1px solid rgba(245, 158, 11, 0.4); color: #fde68a; font-size: 9.5px; font-weight: 700; cursor: pointer;">
                ＋ Invite
              </button>
            </div>
          `).join('')}
        </div>
      </div>
    </div>
  `;
}

function attachInviteCreatorListeners(
  backdrop: HTMLElement,
  _room: Room | undefined,
  eventBus: IEventBus,
  _closeModal: () => void
): void {
  const copyBtn = backdrop.querySelector('#btn-copy-invite-link');
  const input = backdrop.querySelector('#stream-invite-input') as HTMLInputElement | null;

  copyBtn?.addEventListener('click', () => {
    if (input) {
      input.select();
      navigator.clipboard?.writeText(input.value);
      copyBtn.textContent = '✓ Copied!';
      SoundFx.playPop();
      setTimeout(() => {
        if (copyBtn) copyBtn.textContent = '📋 Copy';
      }, 1500);
    }
  });

  backdrop.querySelectorAll('.btn-send-peer-invite').forEach(btn => {
    btn.addEventListener('click', () => {
      const button = btn as HTMLButtonElement;
      const peerName = button.getAttribute('data-peer-name');
      button.textContent = '✓ Invited!';
      button.style.background = '#10b981';
      button.style.color = '#000';
      button.disabled = true;
      SoundFx.playPop();

      eventBus.emit('chat-message', {
        author: 'System',
        text: `🔒 Invited ${peerName} to the private stream.`,
        isSystem: true
      });
    });
  });
}

function escapeHtml(str: any): string {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
