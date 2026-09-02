/**
 * DreamBees Rooms - Design Team Multiplayer Peer Simulator & Live Scrolling Ticker
 * Supports Generalized All-Team Mainstream stream as well as Silo'd Individual Studio rooms.
 */

import { Author, Room, Artwork, IEventBus } from '../types/index';
import { executeGeneration } from './generationEngine';
import { SoundFx } from './soundFx';

interface TickerEvent {
  peerEmoji: string;
  peerColor: string;
  name: string;
  action: string;
  token?: string;
  time: string;
}

export function setupPeerSimulator(
  getCurrentRoom: () => Room,
  eventBus: IEventBus,
  getGridContainer: () => HTMLElement | null,
  inspectionManager: any,
  prestigeManager: any
): void {
  if (typeof window === 'undefined') return;
  const getActivityBar = (): HTMLElement | null => document.getElementById('live-activity-bar');
  const toastContainer = document.getElementById('multiplayer-toast-container');

  // Initial Activity Feed Ticker Events
  const tickerEvents: TickerEvent[] = [
    { peerEmoji: '⚡', peerColor: '#a855f7', name: 'Elena Vance', action: 'is synthesizing with', token: 'Vascular Veins', time: '1s' },
    { peerEmoji: '🎨', peerColor: '#3b82f6', name: 'Kai Takahashi', action: 'is rendering 4K volumetric mist with', token: 'Mercury Pool', time: '4s' },
    { peerEmoji: '🌿', peerColor: '#10b981', name: 'Mira Sol', action: 'is mutating seed #103 with', token: 'Solar Prisms', time: '8s' },
    { peerEmoji: '🌆', peerColor: '#ec4899', name: 'Ren Kuroda', action: 'is tuning latent weights for', token: 'Neon Reflections', time: '12s' },
    { peerEmoji: '✨', peerColor: '#eab308', name: 'Chloe Chen', action: 'forked master key visual', token: 'Gold Filigree', time: '16s' },
    { peerEmoji: '🧑', peerColor: '#06b6d4', name: 'You', action: 'connected to studio mesh', token: 'Liquid Chrome', time: 'now' }
  ];

  function renderScrollingTicker(): void {
    const activityBar = getActivityBar();
    if (!activityBar) return;
    activityBar.style.display = 'flex';

    const itemsHtml = tickerEvents.map(ev => `
      <div class="ticker-activity-item">
        <div class="ticker-peer-avatar" style="background: ${ev.peerColor};">${ev.peerEmoji}</div>
        <span class="ticker-peer-name">${ev.name}</span>
        <span class="ticker-action">${ev.action}</span>
        ${ev.token ? `<span class="ticker-token">[${ev.token}]</span>` : ''}
        <span class="ticker-time">${ev.time}</span>
      </div>
    `).join('');

    activityBar.innerHTML = `
      <div class="multiplayer-ticker-label">
        <span class="live-pulse-dot"></span>
        <span>LIVE STUDIO MESH</span>
      </div>
      <div class="multiplayer-ticker-track">
        <div class="multiplayer-ticker-content">
          ${itemsHtml}
          ${itemsHtml}
        </div>
      </div>
    `;
  }

  function addTickerEvent(peer: Author | null | undefined, action: string, token = ''): void {
    tickerEvents.unshift({
      peerEmoji: peer?.avatarEmoji || '🧑',
      peerColor: peer?.avatarColor || '#6366f1',
      name: peer?.name || 'Creator',
      action: action,
      token: token,
      time: 'now'
    });
    if (tickerEvents.length > 10) tickerEvents.pop();
    renderScrollingTicker();
  }

  // Safely mount ticker asynchronously after hydration
  if (typeof window !== 'undefined') {
    setTimeout(renderScrollingTicker, 100);
  }

  eventBus.on('room-view-mounted', () => {
    setTimeout(renderScrollingTicker, 50);
  });

  eventBus.on('room-changed', () => {
    setTimeout(renderScrollingTicker, 100);
  });

  // ------------------------------------------------------------------------
  // 1. Peer Reactions, Director Favor & Chained Remixes on User Generation
  // ------------------------------------------------------------------------
  eventBus.on('art-generated', ({ art, room }: { art: Artwork; room: Room }) => {
    if (art.author?.isSelf) {
      addTickerEvent(art.author, 'synthesized a new seed', art.tokens?.[0] || 'Liquid Chrome');
      handleUserGenerationDesignTeamFeedback(art, room);
    }
  });

  function handleUserGenerationDesignTeamFeedback(art: Artwork, room: Room): void {
    const peers = room?.collaborators?.filter(c => !c.isSelf) || [];
    if (!peers.length) return;

    const peerA = peers[0] || peers[Math.floor(Math.random() * peers.length)];
    const peerB = peers.length > 1 ? peers[1] : null;

    // 1. Peer A inspects & reacts to the new card after 1.2s
    setTimeout(() => {
      if (getCurrentRoom().id !== room.id) return;
      inspectionManager?.startInspection(art.id, peerA);
      triggerCardReactionBurst(art.id, '❤️', peerA);
      showMultiplayerToast(peerA, `reacted ❤️ to generation #${art.id}`);
      addTickerEvent(peerA, `reacted ❤️ to #${art.id}`, 'Curator Favor');

      // Post critique in Design Team Side Chat
      const isSilo = !!room.isSilo;
      const commentText = isSilo 
        ? `🔥 Thanks for co-creating in my studio! The specular lighting on #${art.id} is flawless. I'm stamping this as a favorite.`
        : `🔥 Great aesthetic depth on #${art.id}! The specular lighting is spot on. I'm going to fork it for Key Visuals.`;

      eventBus.emit('incoming-peer-chat', {
        peer: peerA,
        text: commentText,
        linkedArtId: art.id
      });

      // 2. Grant Director's Favor on high-quality generation after 2.5s
      setTimeout(() => {
        if (getCurrentRoom().id === room.id && !(art as any).hasCuratorFavor) {
          prestigeManager?.grantCuratorFavor(art, peerA);
          const cardEl = document.getElementById(`card-${art.id}`);
          if (cardEl) {
            cardEl.classList.add('has-curator-favor');
            if (!cardEl.querySelector('.card-favor-stamp')) {
              const stamp = document.createElement('div');
              stamp.className = 'card-favor-stamp';
              stamp.innerHTML = `<span>👑</span> Director's Pick`;
              cardEl.querySelector('.card-media-wrapper')?.prepend(stamp);
            }
          }
        }
      }, 2500);

      setTimeout(() => {
        inspectionManager?.stopInspection(art.id, peerA.id || peerA.tag);
      }, 6000);
    }, 1200);

    // 2. Peer B views card and comments in side chat after 3.2s
    if (peerB && !room.isSilo) {
      setTimeout(() => {
        if (getCurrentRoom().id !== room.id) return;
        const cardEl = document.getElementById(`card-${art.id}`);
        if (cardEl) {
          inspectionManager?.startInspection(art.id, peerB);
          triggerCardReactionBurst(art.id, '🔥', peerB);

          eventBus.emit('incoming-peer-chat', {
            peer: peerB,
            text: `Agreed with @${peerA.tag}. This matches our team style guide. Let's try a wide 16:9 banner variant.`,
            linkedArtId: art.id
          });

          setTimeout(() => {
            inspectionManager?.stopInspection(art.id, peerB.id || peerB.tag);
          }, 5000);
        }
      }, 3200);
    }

    // 3. Peer A starts drafting a remix at the bottom dock after 5s
    setTimeout(() => {
      if (getCurrentRoom().id !== room.id) return;

      peerA.status = 'remixing';
      const promptSnippet = `mutated ${room.quickTokens?.[1] || 'Liquid Chrome'} fork: ${art.prompt.slice(0, 30)}...`;

      eventBus.emit('peer-typing-start', { peer: peerA, text: promptSnippet });
      addTickerEvent(peerA, `is remixing generation #${art.id}`, room.quickTokens?.[1] || 'Liquid Chrome');

      setTimeout(() => {
        eventBus.emit('peer-typing-end');
        if (getCurrentRoom().id !== room.id) return;

        peerA.status = 'generating';
        const aspects = ['1:1', '4:5', '16:9', '3:4'];
        const aspect = aspects[Math.floor(Math.random() * aspects.length)];

        showMultiplayerToast(peerA, `synthesized remix of #${art.id} with [${room.quickTokens?.[1] || 'Liquid Chrome'}]`);
        addTickerEvent(peerA, `synthesized remix of #${art.id}`, room.quickTokens?.[1] || 'Liquid Chrome');

        executeGeneration({
          prompt: `mutated with ${room.quickTokens?.[1] || 'chromatic liquid'}: ${art.prompt}`,
          parentId: art.id,
          parentArt: art,
          aspectRatio: aspect,
          room: room,
          author: peerA,
          eventBus: eventBus,
          gridContainer: getGridContainer()
        });

        // 4. Cascade: Peer B likes Peer A's remix
        setTimeout(() => {
          if (peerB && getCurrentRoom().id === room.id) {
            peerB.status = 'online';
            peerA.status = 'online';
            showMultiplayerToast(peerB, `explored @${peerA.tag}'s mutation`);

            eventBus.emit('incoming-peer-chat', {
              peer: peerB,
              text: `⚡ Mutation is live in the stream. The chromatic dispersion came out super clean!`,
              linkedArtId: null
            });
          }
        }, 2200);

      }, 2500);

    }, 5000);
  }

  // ------------------------------------------------------------------------
  // 2. Initial Quick Activity after 4s
  // ------------------------------------------------------------------------
  setTimeout(() => {
    triggerSimulatedPeerGeneration();
  }, 4000);

  // ------------------------------------------------------------------------
  // 3. Spontaneous Background Multiplayer Activity (Every ~11 seconds)
  // ------------------------------------------------------------------------
  setInterval(() => {
    triggerSimulatedPeerGeneration();
  }, 11000);

  function triggerSimulatedPeerGeneration(): void {
    const currentRoom = getCurrentRoom();
    if (!currentRoom) return;
    const peers = currentRoom.collaborators?.filter(c => !c.isSelf) || [];
    if (!peers.length) return;

    const peer = peers[Math.floor(Math.random() * peers.length)];
    const token = currentRoom.quickTokens ? currentRoom.quickTokens[Math.floor(Math.random() * currentRoom.quickTokens.length)] : 'Bioluminescence';
    const aspects = ['1:1', '4:5', '16:9', '3:4'];
    const aspect = aspects[Math.floor(Math.random() * aspects.length)];

    peer.status = 'generating';
    const draftPrompt = `${currentRoom.styleDna?.prefix || currentRoom.name || 'Master Art'}, focused on ${token}`;

    eventBus.emit('peer-typing-start', { peer: peer, text: draftPrompt.slice(0, 35) + '...' });
    addTickerEvent(peer, `is synthesizing a new seed with`, token);

    // Post design intent in side chat
    const isSilo = !!currentRoom.isSilo;
    eventBus.emit('incoming-peer-chat', {
      peer: peer,
      text: isSilo
        ? `🎨 Studio update: Testing a new ${aspect} variant focusing on "${token}".`
        : `🎨 Stream update: ${peer.name} is synthesizing a new ${aspect} asset with [${token}].`,
      linkedArtId: null
    });

    setTimeout(() => {
      eventBus.emit('peer-typing-end');
      if (getCurrentRoom().id !== currentRoom.id) return;

      showMultiplayerToast(peer, `synthesized a new ${aspect} artwork with [${token}]`);
      addTickerEvent(peer, `completed 8K render with`, token);

      executeGeneration({
        prompt: draftPrompt + ', hyper-aesthetic 8k octane render',
        parentId: null,
        parentArt: null,
        aspectRatio: aspect,
        room: currentRoom,
        author: peer,
        eventBus: eventBus,
        gridContainer: getGridContainer()
      });

      setTimeout(() => {
        peer.status = 'online';
      }, 3000);
    }, 2800);
  }

  // ------------------------------------------------------------------------
  // 4. Teammates Periodically Inspect & Review Live Cards (Every ~14 seconds)
  // ------------------------------------------------------------------------
  setInterval(() => {
    const currentRoom = getCurrentRoom();
    if (!currentRoom || !currentRoom.artworks || !currentRoom.artworks.length) return;
    const peers = currentRoom.collaborators?.filter(c => !c.isSelf) || [];
    if (!peers.length) return;

    const peer = peers[Math.floor(Math.random() * peers.length)];
    const randomArt = currentRoom.artworks[Math.floor(Math.random() * currentRoom.artworks.length)];

    if (randomArt && randomArt.id) {
      inspectionManager?.startInspection(randomArt.id, peer);

      setTimeout(() => {
        inspectionManager?.stopInspection(randomArt.id, peer.id || peer.tag);
      }, 6500);
    }
  }, 14000);

  // ------------------------------------------------------------------------
  // Helper: Card Reaction Emoji Burst
  // ------------------------------------------------------------------------
  function triggerCardReactionBurst(artId: string | number, emoji: string, _peer?: Author): void {
    const card = document.getElementById(`card-${artId}`);
    if (!card) return;

    const likeCountEl = card.querySelector('.card-like-count');
    if (likeCountEl) {
      const current = parseInt(likeCountEl.textContent || '0', 10);
      likeCountEl.textContent = String(current + 1);
      likeCountEl.parentElement?.classList.add('reaction-bounce');
      setTimeout(() => likeCountEl.parentElement?.classList.remove('reaction-bounce'), 300);
    }

    SoundFx.playPop();

    const burst = document.createElement('div');
    burst.className = 'floating-emoji-burst';
    burst.textContent = emoji;
    burst.style.left = `${30 + Math.random() * 40}%`;
    burst.style.bottom = '24px';

    card.appendChild(burst);

    setTimeout(() => {
      burst.remove();
    }, 1400);
  }

  // ------------------------------------------------------------------------
  // Helper: Multiplayer Toast Stream (Disabled per user request)
  // ------------------------------------------------------------------------
  function showMultiplayerToast(_peer: Author, _text: string): void {
    // Popups removed per user request
  }
}
