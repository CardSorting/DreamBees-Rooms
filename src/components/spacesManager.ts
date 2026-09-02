/**
 * DreamBees Rooms - X Spaces / Live Stage Audio Call Manager
 * Provides frictionless 1-click hop-in/out, stage speaker management, and audience hand raising.
 */

import { Room, IEventBus } from '../types/index';
import { SoundFx } from './soundFx';

export interface SpaceSpeaker {
  id: string;
  name: string;
  tag: string;
  role: string;
  avatarColor?: string;
  avatarEmoji?: string;
  isSpeaking: boolean;
  isMuted: boolean;
}

export interface SpaceListener {
  id: string;
  name: string;
  tag: string;
  avatarColor?: string;
  avatarEmoji?: string;
  hasRaisedHand: boolean;
}

export class SpacesStageManager {
  eventBus: IEventBus;
  isConnected: boolean;
  userRole: 'host' | 'speaker' | 'listener';
  isMuted: boolean;
  hasRaisedHand: boolean;
  currentRoom: Room | null;
  speakers: SpaceSpeaker[];
  listeners: SpaceListener[];
  raisedHands: { id: string; name: string }[];

  constructor(eventBus: IEventBus) {
    this.eventBus = eventBus;
    this.isConnected = false;
    this.userRole = 'listener'; // 'host' | 'speaker' | 'listener'
    this.isMuted = false;
    this.hasRaisedHand = false;
    this.currentRoom = null;

    // Stage State
    this.speakers = [
      {
        id: 'c1',
        name: 'Elena Vance',
        tag: 'elena',
        role: 'Host',
        avatarColor: '#a855f7',
        avatarEmoji: '⚡',
        isSpeaking: true,
        isMuted: false
      },
      {
        id: 'c2',
        name: 'Kai Takahashi',
        tag: 'kai',
        role: 'Speaker',
        avatarColor: '#3b82f6',
        avatarEmoji: '🎨',
        isSpeaking: false,
        isMuted: false
      }
    ];

    this.listeners = [
      { id: 'c3', name: 'Mira Sol', tag: 'mira', avatarColor: '#10b981', avatarEmoji: '🌿', hasRaisedHand: false },
      { id: 'c5', name: 'Ren Kuroda', tag: 'ren', avatarColor: '#ec4899', avatarEmoji: '🌆', hasRaisedHand: false },
      { id: 'c6', name: 'Vesper Nyx', tag: 'vesper', avatarColor: '#38bdf8', avatarEmoji: '💎', hasRaisedHand: false }
    ];

    this.raisedHands = [];
    if (typeof window !== 'undefined') {
      this.startSpeakingSimulation();
    }
  }

  setRoom(room: Room | null): void {
    this.currentRoom = room;
    // Tailor host if in silo
    if (room?.isSilo && room.owner) {
      this.speakers = [
        {
          id: room.owner.id || 'owner',
          name: room.owner.name,
          tag: room.owner.tag,
          role: 'Host',
          avatarColor: room.owner.avatarColor,
          avatarEmoji: room.owner.avatarEmoji,
          isSpeaking: true,
          isMuted: false
        }
      ];
    }
  }

  // 1-Click Hop In / Out
  hopIn(role: 'host' | 'speaker' | 'listener' = 'listener'): void {
    this.isConnected = true;
    this.userRole = role;
    this.isMuted = role === 'speaker' ? false : true;

    if (role === 'speaker') {
      this.speakers.push({
        id: 'user',
        name: 'You',
        tag: 'you',
        role: 'Speaker',
        avatarColor: '#06b6d4',
        avatarEmoji: '🧑',
        isSpeaking: false,
        isMuted: this.isMuted
      });
    } else {
      this.listeners.push({
        id: 'user',
        name: 'You',
        tag: 'you',
        avatarColor: '#06b6d4',
        avatarEmoji: '🧑',
        hasRaisedHand: false
      });
    }

    SoundFx.playSuccess();
    this.eventBus.emit('spaces-state-changed');
    this.eventBus.emit('incoming-peer-chat', {
      peer: { name: 'You', tag: 'you', role: 'Lead Designer', avatarColor: '#06b6d4', avatarEmoji: '🧑', isSelf: true },
      text: `🎧 Hopped into the Live Stage as a ${this.userRole}!`,
      linkedArtId: null
    });
  }

  leave(): void {
    this.isConnected = false;
    this.speakers = this.speakers.filter(s => s.id !== 'user');
    this.listeners = this.listeners.filter(l => l.id !== 'user');
    this.hasRaisedHand = false;

    SoundFx.playPop();
    this.eventBus.emit('spaces-state-changed');
  }

  toggleMute(): void {
    this.isMuted = !this.isMuted;
    const userSpeaker = this.speakers.find(s => s.id === 'user');
    if (userSpeaker) {
      userSpeaker.isMuted = this.isMuted;
    }
    SoundFx.playPop();
    this.eventBus.emit('spaces-state-changed');
  }

  requestToSpeak(): void {
    this.hasRaisedHand = !this.hasRaisedHand;
    const userListener = this.listeners.find(l => l.id === 'user');
    if (userListener) {
      userListener.hasRaisedHand = this.hasRaisedHand;
    }

    if (this.hasRaisedHand) {
      this.raisedHands.push({ id: 'user', name: 'You' });
      SoundFx.playPop();
      this.eventBus.emit('incoming-peer-chat', {
        peer: { name: 'You', tag: 'you', role: 'Lead Designer', avatarColor: '#06b6d4', avatarEmoji: '🧑', isSelf: true },
        text: `✋ Requested to speak on Stage!`,
        linkedArtId: null
      });
    } else {
      this.raisedHands = this.raisedHands.filter(h => h.id !== 'user');
    }

    this.eventBus.emit('spaces-state-changed');
  }

  promoteToSpeaker(userId: string | null): void {
    if (!userId) return;
    const listener = this.listeners.find(l => l.id === userId);
    if (!listener) return;

    this.listeners = this.listeners.filter(l => l.id !== userId);
    this.raisedHands = this.raisedHands.filter(h => h.id !== userId);

    this.speakers.push({
      id: listener.id,
      name: listener.name,
      tag: listener.tag,
      role: 'Speaker',
      avatarColor: listener.avatarColor,
      avatarEmoji: listener.avatarEmoji,
      isSpeaking: false,
      isMuted: false
    });

    if (userId === 'user') {
      this.userRole = 'speaker';
      this.isMuted = false;
    }

    SoundFx.playSuccess();
    this.eventBus.emit('spaces-state-changed');
    this.eventBus.emit('incoming-peer-chat', {
      peer: { name: 'Elena Vance', tag: 'elena', role: 'Host', avatarColor: '#a855f7', avatarEmoji: '⚡' },
      text: `🎙️ Accepted @${listener.tag} to the Stage as Speaker!`,
      linkedArtId: null
    });
  }

  demoteToListener(userId: string | null): void {
    if (!userId) return;
    const speaker = this.speakers.find(s => s.id === userId);
    if (!speaker || speaker.role === 'Host') return;

    this.speakers = this.speakers.filter(s => s.id !== userId);
    this.listeners.push({
      id: speaker.id,
      name: speaker.name,
      tag: speaker.tag,
      avatarColor: speaker.avatarColor,
      avatarEmoji: speaker.avatarEmoji,
      hasRaisedHand: false
    });

    if (userId === 'user') {
      this.userRole = 'listener';
    }

    SoundFx.playPop();
    this.eventBus.emit('spaces-state-changed');
  }

  startSpeakingSimulation(): void {
    if (typeof window === 'undefined') return;
    // Alternates active speaker ring every 4-6s
    setInterval(() => {
      if (!this.speakers.length) return;
      const randomIdx = Math.floor(Math.random() * this.speakers.length);
      this.speakers.forEach((s, idx) => {
        s.isSpeaking = idx === randomIdx && !s.isMuted;
      });
      this.eventBus.emit('spaces-speaking-updated');
    }, 4500);
  }

  // Render Full Spaces Stage Panel
  render(container: HTMLElement | null): void {
    if (!container) return;

    container.innerHTML = `
      <div class="space-stage-container">
        <!-- Host Hand Raise Requests (if any) -->
        ${this.raisedHands.length ? `
          <div class="host-requests-shelf">
            <div class="host-requests-title">
              <span>✋</span>
              <span>${this.raisedHands.length} Request(s) to Speak</span>
            </div>
            ${this.raisedHands.map(h => `
              <div class="host-request-row">
                <span><b>${h.name}</b></span>
                <button class="accept-speaker-btn" data-user-id="${h.id}">Accept</button>
              </div>
            `).join('')}
          </div>
        ` : ''}

        <!-- 1. Stage Speakers Grid -->
        <div class="stage-section-block">
          <div class="stage-section-label">
            <span>On Stage (${this.speakers.length})</span>
            <span class="stage-status-tag broadcasting"><span class="stage-dot"></span>Broadcasting</span>
          </div>
          <div class="stage-speakers-grid">
            ${this.speakers.map(s => this.renderSpeakerBubble(s)).join('')}
          </div>
        </div>

        <!-- 2. Audience Grid -->
        <div class="stage-section-block audience-block">
          <div class="stage-section-label">
            <span>Audience (${this.listeners.length})</span>
            <span class="stage-status-tag listening">🎧 Listening</span>
          </div>
          <div class="space-audience-grid">
            ${this.listeners.map(l => this.renderAudienceBubble(l)).join('')}
          </div>
        </div>
      </div>

      <!-- 3. Bottom Hop In / Out Control Bar -->
      <div class="spaces-bottom-controls">
        ${!this.isConnected ? `
          <button class="space-hop-btn join" id="space-hop-in-btn">
            <span>🎧</span> Hop In Stage
          </button>
        ` : `
          <div class="spaces-active-controls-row">
            ${this.userRole === 'speaker' ? `
              <button class="space-action-icon-btn ${this.isMuted ? '' : 'active-mic'}" id="space-mute-toggle" title="${this.isMuted ? 'Unmute Mic' : 'Mute Mic'}">
                ${this.isMuted ? '🔇' : '🎙️'}
              </button>
            ` : `
              <button class="space-action-icon-btn ${this.hasRaisedHand ? 'active-hand' : ''}" id="space-hand-toggle" title="Request to Speak">
                ✋
              </button>
            `}

            <button class="space-action-icon-btn" id="space-celebrate-btn" title="Send Reaction">
              ❤️
            </button>

            <button class="space-hop-btn leave" id="space-leave-btn">
              <span>🔴</span> Leave Stage
            </button>
          </div>
        `}
      </div>
    `;

    // Attach Handlers
    container.querySelector('#space-hop-in-btn')?.addEventListener('click', () => {
      this.hopIn('listener');
    });

    container.querySelector('#space-leave-btn')?.addEventListener('click', () => {
      this.leave();
    });

    container.querySelector('#space-mute-toggle')?.addEventListener('click', () => {
      this.toggleMute();
    });

    container.querySelector('#space-hand-toggle')?.addEventListener('click', () => {
      this.requestToSpeak();
    });

    container.querySelector('#space-celebrate-btn')?.addEventListener('click', () => {
      this.eventBus.emit('trigger-firework', { emoji: '❤️' });
      SoundFx.playPop();
    });

    // Accept to stage buttons
    container.querySelectorAll('.accept-speaker-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const uid = btn.getAttribute('data-user-id');
        this.promoteToSpeaker(uid);
      });
    });

    // Move speaker back to listener buttons
    container.querySelectorAll('.demote-speaker-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const uid = btn.getAttribute('data-user-id');
        this.demoteToListener(uid);
      });
    });
  }

  renderSpeakerBubble(s: SpaceSpeaker): string {
    const isHost = s.role === 'Host';
    return `
      <div class="stage-speaker-bubble ${s.isSpeaking ? 'speaking' : ''}" id="speaker-${s.id}">
        <div class="speaker-avatar-wrap">
          <div class="speaker-avatar-circle" style="background: ${s.avatarColor || '#6366f1'};">
            ${s.avatarEmoji || '🧑'}
          </div>
          <span class="speaker-role-badge ${isHost ? 'host' : ''}">
            ${isHost ? '👑' : '🎙️'}
          </span>
          ${!isHost ? `
            <button class="speaker-manage-btn demote-speaker-btn" data-user-id="${s.id}" title="Move to Audience">✕</button>
          ` : ''}
        </div>
        <div class="speaker-meta-col">
          <span class="speaker-name">${s.name}</span>
          <span class="speaker-mic-state">
            ${s.isMuted ? '<span class="mic-muted">🔇 Muted</span>' : (s.isSpeaking ? '<span class="mic-speaking">● Speaking</span>' : '<span class="mic-on">🎙️ Mic on</span>')}
          </span>
        </div>
      </div>
    `;
  }

  renderAudienceBubble(l: SpaceListener): string {
    return `
      <div class="audience-member-bubble" title="${l.name}">
        <div class="audience-avatar" style="background: ${l.avatarColor || '#6366f1'};">
          ${l.avatarEmoji || '🧑'}
          ${l.hasRaisedHand ? '<span class="audience-raised-hand-badge">✋</span>' : ''}
        </div>
        <span class="audience-name">${l.name.split(' ')[0]}</span>
      </div>
    `;
  }
}
