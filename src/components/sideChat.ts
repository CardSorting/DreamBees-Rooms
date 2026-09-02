/**
 * DreamBees Rooms - Google Meet & X Spaces Style Live Audio Stage & Side Chat Drawer
 * Supports segmented tabs between X Spaces Live Audio Stage and Real-Time Chat.
 */

import { Room, Author, IEventBus } from '../types/index';
import { SoundFx } from './soundFx';
import { SpacesStageManager } from './spacesManager';

interface SideChatMessage {
  id: string;
  author: Author;
  timestamp: string;
  text: string;
  linkedArtId?: string | number | null;
}

let isSideChatOpen = false; // Closed by default, persists user preference across room switches
let isSideChatInitialized = false;

export function setupSideChat(
  container: HTMLElement | null,
  room: Room | null,
  eventBus: IEventBus
): void {
  if (!container || !room) return;

  let hasUnread = false;
  let activeTab = 'spaces'; // 'spaces' | 'chat'

  const spacesManager = new SpacesStageManager(eventBus);
  spacesManager.setRoom(room);

  // Initial Team Messages tailored to Room Theme
  const chatMessages: SideChatMessage[] = [
    {
      id: 'tc-1',
      author: (room as any).curator || { name: 'Elena Vance', tag: 'elena', role: 'Host', avatarColor: '#a855f7', avatarEmoji: '⚡' },
      timestamp: '12:30 PM',
      text: `🎙️ Welcome to the Live Creative Space for #${room.name || room.title}! Hop on stage or drop prompt ideas in chat.`,
      linkedArtId: '101'
    },
    {
      id: 'tc-2',
      author: { name: 'Kai Takahashi', tag: 'kai', role: 'Speaker', avatarColor: '#3b82f6', avatarEmoji: '🎨' },
      timestamp: '12:35 PM',
      text: 'Loving the cyan bioluminescent filaments on #101. Calibrating our key visuals live on stage.',
      linkedArtId: '102'
    }
  ];

  function render(): void {
    if (!container || !room) return;
    container.className = `app-right-sidebar side-chat-drawer ${isSideChatOpen ? 'open' : 'closed'}`;
    document.body.classList.toggle('has-right-sidebar', isSideChatOpen);

    container.innerHTML = `
      <!-- Right Sidebar Header -->
      <div class="side-chat-header">
        <div class="side-chat-title-group">
          <span>🎙️</span>
          <h3 class="side-chat-title">${room.title || `#${room.name}`}</h3>
          <span class="side-chat-team-badge ${spacesManager.isConnected ? 'connected' : ''}">
            ${spacesManager.isConnected ? '● Connected' : 'Stage'}
          </span>
        </div>
        <button class="side-chat-close-btn" id="side-chat-close-btn" title="Toggle Right Sidebar">✕</button>
      </div>

      <!-- Segmented Tab Switcher (X Spaces vs In-Room Chat) -->
      <div class="drawer-tab-switcher">
        <button class="drawer-tab-btn ${activeTab === 'spaces' ? 'active' : ''}" id="tab-btn-spaces">
          <span>🎙️</span> Live Space (${spacesManager.speakers.length + spacesManager.listeners.length})
        </button>
        <button class="drawer-tab-btn ${activeTab === 'chat' ? 'active' : ''}" id="tab-btn-chat">
          <span>💬</span> Chat Stream
          ${hasUnread && activeTab !== 'chat' ? '<span class="chat-unread-dot" style="display:inline-block; margin-left:4px;"></span>' : ''}
        </button>
      </div>

      <!-- Tab View 1: X Spaces Live Stage View -->
      <div id="drawer-spaces-view" style="display: ${activeTab === 'spaces' ? 'flex' : 'none'}; flex-direction: column; flex: 1; overflow: hidden;">
        <div id="spaces-stage-mount" style="display: flex; flex-direction: column; flex: 1; overflow-y: auto;"></div>
      </div>

      <!-- Tab View 2: In-Room Team Chat View -->
      <div id="drawer-chat-view" style="display: ${activeTab === 'chat' ? 'flex' : 'none'}; flex-direction: column; flex: 1; overflow: hidden;">
        <!-- Live Voice Huddle Status -->
        <div class="studio-huddle-banner">
          <div class="huddle-left">
            <span class="huddle-mic-icon">🎙️</span>
            <div class="huddle-speaker-text">
              <span id="huddle-speaker-name">${spacesManager.speakers[0]?.name || 'Elena Vance'} (Host)</span>
              <div class="audio-wave-group">
                <span class="wave-bar"></span>
                <span class="wave-bar"></span>
                <span class="wave-bar"></span>
                <span class="wave-bar"></span>
              </div>
            </div>
          </div>
          <button class="huddle-toggle-mic-btn" id="huddle-tab-jump-btn">
            ${spacesManager.isConnected ? '🎧 In Space' : '⚡ Join Space'}
          </button>
        </div>

        <!-- Messages Stream -->
        <div class="side-chat-messages" id="side-chat-messages-box">
          ${chatMessages.map(msg => renderMessageRow(msg)).join('')}
        </div>

        <!-- Quick Reaction Fireworks Toolbar -->
        <div class="side-chat-reactions-toolbar">
          <span style="font-size: 11px; font-weight: 600; color: var(--text-dimmed);">Reactions:</span>
          <button class="reaction-firework-btn" data-emoji="🔥" title="Send Flame">🔥</button>
          <button class="reaction-firework-btn" data-emoji="❤️" title="Send Love">❤️</button>
          <button class="reaction-firework-btn" data-emoji="👏" title="Send Applause">👏</button>
          <button class="reaction-firework-btn" data-emoji="✨" title="Send Sparkles">✨</button>
          <button class="reaction-firework-btn" data-emoji="🎉" title="Send Party">🎉</button>
        </div>

        <!-- Input Bar -->
        <div class="side-chat-input-box">
          <input
            type="text"
            class="side-chat-textarea"
            id="side-chat-input"
            placeholder="Drop prompt idea or critique..."
            autocomplete="off"
          />
          <button class="side-chat-send-btn" id="side-chat-send-btn" title="Send message">
            <span>➤</span>
          </button>
        </div>
      </div>
    `;

    // Mount Spaces Stage
    const spacesMount = container.querySelector('#spaces-stage-mount') as HTMLElement | null;
    if (spacesMount) {
      spacesManager.render(spacesMount);
    }

    // Attach Handlers
    const closeBtn = container.querySelector('#side-chat-close-btn');
    const tabSpaces = container.querySelector('#tab-btn-spaces');
    const tabChat = container.querySelector('#tab-btn-chat');
    const input = container.querySelector('#side-chat-input') as HTMLInputElement | null;
    const sendBtn = container.querySelector('#side-chat-send-btn');
    const messagesBox = container.querySelector('#side-chat-messages-box');
    const huddleJumpBtn = container.querySelector('#huddle-tab-jump-btn');

    closeBtn?.addEventListener('click', () => {
      toggleDrawer();
    });

    tabSpaces?.addEventListener('click', () => {
      activeTab = 'spaces';
      render();
    });

    tabChat?.addEventListener('click', () => {
      activeTab = 'chat';
      hasUnread = false;
      render();
    });

    huddleJumpBtn?.addEventListener('click', () => {
      activeTab = 'spaces';
      if (!spacesManager.isConnected) {
        spacesManager.hopIn('listener');
      }
      render();
    });

    // Reaction fireworks buttons
    container.querySelectorAll('.reaction-firework-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const emoji = btn.getAttribute('data-emoji') || '🔥';
        eventBus.emit('trigger-firework', { emoji });
        SoundFx.playPop();
      });
    });

    input?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleUserSend();
      }
    });

    sendBtn?.addEventListener('click', () => {
      handleUserSend();
    });

    messagesBox?.addEventListener('click', (e) => {
      const target = e.target as HTMLElement | null;
      const chip = target?.closest('.chat-art-chip');
      if (chip) {
        const artId = chip.getAttribute('data-art-id');
        if (artId) focusArtCard(artId);
      }
    });

    scrollChatToBottom();
  }

  function handleUserSend(): void {
    if (!container || !room) return;
    const input = container.querySelector('#side-chat-input') as HTMLInputElement | null;
    const text = input?.value.trim();
    if (!text) return;

    const userMsg: SideChatMessage = {
      id: `tc-user-${Date.now()}`,
      author: {
        id: 'user',
        name: 'You',
        tag: 'you',
        role: 'Lead Designer',
        isSelf: true,
        avatarColor: '#06b6d4',
        avatarEmoji: '🧑'
      },
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      text: text
    };

    chatMessages.push(userMsg);
    if (input) input.value = '';
    appendMessageDom(userMsg);
    SoundFx.playPop();

    // Broadcast user team message
    eventBus.emit('user-chat-sent', { message: userMsg, room });
  }

  function appendMessageDom(msg: SideChatMessage): void {
    if (!container) return;
    const messagesBox = container.querySelector('#side-chat-messages-box');
    if (messagesBox) {
      const row = document.createElement('div');
      row.innerHTML = renderMessageRow(msg);
      if (row.firstElementChild) {
        messagesBox.appendChild(row.firstElementChild);
      }
      scrollChatToBottom();
    }
  }

  function scrollChatToBottom(): void {
    if (!container) return;
    const messagesBox = container.querySelector('#side-chat-messages-box');
    if (messagesBox) {
      messagesBox.scrollTop = messagesBox.scrollHeight;
    }
  }

  function toggleDrawer(openState?: boolean): void {
    if (!container) return;
    isSideChatOpen = typeof openState === 'boolean' ? openState : !isSideChatOpen;
    container.classList.toggle('closed', !isSideChatOpen);
    container.classList.toggle('open', isSideChatOpen);
    document.body.classList.toggle('has-right-sidebar', isSideChatOpen);

    if (isSideChatOpen) {
      hasUnread = false;
      updateUnreadBadge();
      scrollChatToBottom();
    }
  }

  function updateUnreadBadge(): void {
    const unreadDot = document.getElementById('chat-unread-dot');
    if (unreadDot) {
      unreadDot.style.display = hasUnread && !isSideChatOpen ? 'block' : 'none';
    }
  }

  function focusArtCard(artId: string | number): void {
    const card = document.getElementById(`card-${artId}`);
    if (card) {
      card.scrollIntoView({ behavior: 'smooth', block: 'center' });
      card.classList.add('spotlighted');
      setTimeout(() => card.classList.remove('spotlighted'), 1600);
    }
  }

  // Public Event Listeners
  eventBus.on('toggle-side-chat', () => {
    toggleDrawer();
  });

  eventBus.on('spaces-state-changed', () => {
    render();
  });

  eventBus.on('spaces-speaking-updated', () => {
    if (!container) return;
    const speakerLabel = container.querySelector('#huddle-speaker-name');
    const activeSpk = spacesManager.speakers.find(s => s.isSpeaking);
    if (speakerLabel && activeSpk) {
      speakerLabel.textContent = `${activeSpk.name} (${activeSpk.role})`;
    }
    // Update speaker bubbles speaking class
    spacesManager.speakers.forEach(s => {
      const bubble = container.querySelector(`#speaker-${s.id}`);
      if (bubble) {
        bubble.classList.toggle('speaking', !!s.isSpeaking);
      }
    });
  });

  eventBus.on('incoming-peer-chat', ({ peer, text, linkedArtId }: { peer: Author; text: string; linkedArtId?: string | number | null }) => {
    const msg: SideChatMessage = {
      id: `tc-peer-${Date.now()}`,
      author: peer,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      text: text,
      linkedArtId: linkedArtId
    };

    chatMessages.push(msg);
    appendMessageDom(msg);
    SoundFx.playPop();

    if (!isSideChatOpen || activeTab !== 'chat') {
      hasUnread = true;
      updateUnreadBadge();
    }
  });

  render();
}

function renderMessageRow(msg: SideChatMessage): string {
  const author = msg.author || { name: 'Teammate', avatarEmoji: '🧑', avatarColor: '#6366f1', tag: 'anon' };
  const isSelf = author.isSelf;

  return `
    <div class="chat-msg-row">
      <div class="chat-avatar" style="background: ${author.avatarColor || '#6366f1'};">
        ${author.avatarEmoji || '🧑'}
      </div>
      <div class="chat-content-wrap">
        <div class="chat-meta-row">
          <span class="chat-author-name">${author.name}</span>
          <span class="chat-role-pill">${author.role || (isSelf ? 'Lead' : 'Designer')}</span>
          <span class="chat-timestamp">${msg.timestamp || 'Just now'}</span>
        </div>
        <div class="chat-bubble-text">${escapeHtml(msg.text)}</div>
        ${msg.linkedArtId ? `
          <div>
            <button class="chat-art-chip" data-art-id="${msg.linkedArtId}">
              <span>🎨</span> Focus Art #${msg.linkedArtId}
            </button>
          </div>
        ` : ''}
      </div>
    </div>
  `;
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
