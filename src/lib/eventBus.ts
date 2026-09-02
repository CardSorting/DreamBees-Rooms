/**
 * DreamBees Rooms - Global EventBus Implementation
 */

import { IEventBus } from '../types/index';

export class EventBus implements IEventBus {
  listeners: Record<string, ((data?: any) => void)[]>;

  constructor() {
    this.listeners = {};
  }

  on(event: string, callback: (data?: any) => void): void {
    if (!this.listeners[event]) this.listeners[event] = [];
    this.listeners[event].push(callback);
  }

  off(event: string, callback: (data?: any) => void): void {
    if (!this.listeners[event]) return;
    this.listeners[event] = this.listeners[event].filter((cb) => cb !== callback);
  }

  emit(event: string, data?: any): void {
    if (!this.listeners[event]) return;
    this.listeners[event].forEach((cb) => cb(data));
  }
}

// Global singleton instance for substrate continuity
let globalBusInstance: EventBus | null = null;

export function getGlobalEventBus(): EventBus {
  if (!globalBusInstance) {
    globalBusInstance = new EventBus();
  }
  return globalBusInstance;
}
