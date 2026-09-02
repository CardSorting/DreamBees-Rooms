/**
 * DreamBees Rooms - Floating Creation Dock Component
 * Frosted bottom creation bar with Quick Tokens, Aspect Ratio Selector, and Quoted Remix Docking.
 */

import { Room, Artwork, Author, IEventBus } from '../types/index';
import { ROUTES } from '../lib/routes';
import { SoundFx } from './soundFx';

export function renderFloatingBar(
  container: HTMLElement | null,
  room: Room | null,
  eventBus: IEventBus
): void {
  if (!container || !room) return;

  let activeRemixArt: Artwork | null = null;
  let selectedAspect = '1:1';
  let activePeerTyping: { peer: Author; text: string } | null = null;

  function renderInner(): void {
    if (!container || !room) return;
    const quickTokens = room.quickTokens || [];

    container.innerHTML = `
      <div class="floating-dock-container">
        <!-- Live Peer Typing Banner (Visible when peer is drafting) -->
        ${activePeerTyping ? `
          <div class="dock-peer-typing-pill">
            <div style="width: 16px; height: 16px; border-radius: 50%; background: ${activePeerTyping.peer.avatarColor || '#6366f1'}; display: flex; align-items: center; justify-content: center; font-size: 8px; color: #fff;">
              ${activePeerTyping.peer.avatarEmoji || '🧑'}
            </div>
            <span><b>${activePeerTyping.peer.name}</b> is typing <i>"${activePeerTyping.text}"</i></span>
            <div class="typing-dot-group">
              <span class="typing-indicator-dot"></span>
              <span class="typing-indicator-dot"></span>
              <span class="typing-indicator-dot"></span>
            </div>
          </div>
        ` : ''}

        <!-- 1. Quoted Remix Preview Shelf -->
        ${activeRemixArt ? `
          <div class="dock-remix-shelf">
            <div class="dock-remix-left">
              <span class="dock-remix-icon">⚡</span>
              <img src="${activeRemixArt.image}" alt="Parent artwork" class="dock-remix-thumb" />
              <div class="dock-remix-info">
                <div class="dock-remix-title">
                  <span>Remixing #${activeRemixArt.id}</span>
                  <span style="color: var(--color-remix); font-weight: 500;">by @${activeRemixArt.author?.tag || 'anon'}</span>
                </div>
                <div class="dock-remix-prompt">"${activeRemixArt.prompt}"</div>
              </div>
            </div>
            <button class="dock-remix-close-btn" id="dismiss-dock-remix" title="Cancel Remix">✕</button>
          </div>
        ` : ''}

        <!-- 2. Quick Style Tokens Shelf -->
        <div class="dock-tokens-shelf">
          <span class="dock-tokens-label">✨ Latent Tokens:</span>
          ${quickTokens.map(tok => `
            <button class="dock-token-pill" data-token="${tok}">+ ${tok}</button>
          `).join('')}
        </div>

        <!-- 3. Main Input & Actions Row -->
        <div class="dock-main-row">
          <span class="dock-sparkle-icon">${activeRemixArt ? '⚡' : '✨'}</span>

          <input
            type="text"
            class="dock-input"
            id="dock-prompt-input"
            placeholder="${activeRemixArt ? `Mutate #${activeRemixArt.id}...` : `Describe your vision in #${room.name || room.title} or click tokens...`}"
            autocomplete="off"
          />

          <!-- Aspect Ratio Selector -->
          <div class="dock-aspect-selector">
            <button class="aspect-btn ${selectedAspect === '1:1' ? 'active' : ''}" data-aspect="1:1">1:1</button>
            <button class="aspect-btn ${selectedAspect === '4:5' ? 'active' : ''}" data-aspect="4:5">4:5</button>
            <button class="aspect-btn ${selectedAspect === '16:9' ? 'active' : ''}" data-aspect="16:9">16:9</button>
            <button class="aspect-btn ${selectedAspect === '9:16' ? 'active' : ''}" data-aspect="9:16">9:16</button>
          </div>

          <!-- Share Prompt Seed Button -->
          <button class="dock-share-seed-btn" id="dock-share-seed-btn" title="Copy Shareable Prompt Seed URL">
            <span>🔗</span>
          </button>

          <!-- Submit Button -->
          <button class="dock-submit-btn" id="dock-submit-btn">
            <span>${activeRemixArt ? '⚡ Remix' : '🚀 Generate'}</span>
          </button>
        </div>
      </div>
    `;

    // Elements
    const input = container.querySelector('#dock-prompt-input') as HTMLInputElement | null;
    const submitBtn = container.querySelector('#dock-submit-btn') as HTMLButtonElement | null;
    const dismissBtn = container.querySelector('#dismiss-dock-remix') as HTMLButtonElement | null;

    // URL Seed Prompt Ingestion (?prompt=...)
    if (typeof window !== 'undefined') {
      const urlParams = new URLSearchParams(window.location.search);
      const seedPrompt = urlParams.get('prompt');
      if (seedPrompt && input && !input.value) {
        input.value = decodeURIComponent(seedPrompt);
      }
    }

    // Share Seed URL
    container.querySelector('#dock-share-seed-btn')?.addEventListener('click', () => {
      if (!input || !room) return;
      const text = input.value.trim();
      const shareUrl = text
        ? `https://dreambeesai.com${ROUTES.room(room.id)}?prompt=${encodeURIComponent(text)}`
        : `https://dreambeesai.com${ROUTES.room(room.id)}`;
      if (navigator.clipboard) {
        navigator.clipboard.writeText(shareUrl);
        SoundFx.playSuccess();
        const toast = document.querySelector('#multiplayer-toast-container');
        if (toast) {
          const item = document.createElement('div');
          item.className = 'collab-toast active';
          item.innerHTML = `<span>🔗</span> Seed Link Copied!`;
          toast.appendChild(item);
          setTimeout(() => item.remove(), 2500);
        }
      }
    });

    // Dismiss remix
    dismissBtn?.addEventListener('click', () => {
      activeRemixArt = null;
      renderInner();
    });

    // Token insertion
    container.querySelectorAll('.dock-token-pill').forEach(btn => {
      btn.addEventListener('click', () => {
        const token = btn.getAttribute('data-token');
        if (token && input) {
          insertTokenAtCursor(input, token);
        }
      });
    });

    // Aspect ratio switch
    container.querySelectorAll('.aspect-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        selectedAspect = btn.getAttribute('data-aspect') || '1:1';
        container.querySelectorAll('.aspect-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
      });
    });

    // Input handlers
    input?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleSubmit();
      }
    });

    submitBtn?.addEventListener('click', () => {
      handleSubmit();
    });

    function handleSubmit(): void {
      if (!input) return;
      const text = input.value.trim();
      if (!text && !activeRemixArt) return;

      const finalPrompt = text || (activeRemixArt ? `mutated variant: ${activeRemixArt.prompt}` : 'hyper-detailed luminous generation');

      eventBus.emit('start-generation', {
        prompt: finalPrompt,
        parentId: activeRemixArt ? activeRemixArt.id : null,
        parentArt: activeRemixArt,
        aspectRatio: selectedAspect,
        roomId: room?.id
      });

      // Clear
      activeRemixArt = null;
      input.value = '';
      renderInner();
    }
  }

  // Handle external dock-remix event
  eventBus.on('dock-remix', ({ art }: { art: Artwork }) => {
    activeRemixArt = art;
    renderInner();
    const input = container.querySelector('#dock-prompt-input') as HTMLInputElement | null;
    if (input) {
      input.value = `mutated with ${room?.quickTokens?.[0] || 'details'}: ${art.prompt}`;
      input.focus();
      input.setSelectionRange(0, input.value.length);
    }
  });

  // Handle peer typing banner events
  eventBus.on('peer-typing-start', ({ peer, text }: { peer: Author; text: string }) => {
    activePeerTyping = { peer, text };
    renderInner();
  });

  eventBus.on('peer-typing-end', () => {
    activePeerTyping = null;
    renderInner();
  });

  renderInner();
}

function insertTokenAtCursor(input: HTMLInputElement, token: string): void {
  if (!input) return;
  const start = input.selectionStart || input.value.length;
  const end = input.selectionEnd || input.value.length;
  const text = input.value;
  const before = text.substring(0, start);
  const after = text.substring(end, text.length);

  const separator = (before.length > 0 && !before.endsWith(' ') && !before.endsWith(',')) ? ', ' : '';
  input.value = before + separator + token + after;
  input.focus();
  const newPos = start + separator.length + token.length;
  input.setSelectionRange(newPos, newPos);
}
