import * as vscode from 'vscode';
import { ChatMessage } from './api/client';

export interface UiMessage {
  id: string;
  role: 'user' | 'assistant' | 'tool';
  content: string;
  tokensIn?: number;
  tokensOut?: number;
  costCredits?: number;
  model?: string;
  toolName?: string;
  toolStatus?: 'pending' | 'approved' | 'rejected' | 'running' | 'done' | 'error';
}

export interface ChatSession {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  mode: 'ask' | 'plan' | 'agent';
  model: string;
  history: ChatMessage[];
  uiMessages: UiMessage[];
  totalCost?: number;
}

const KEY = 'oneminai.sessions.v1';
const MAX_SESSIONS = 50;

export class HistoryStore {
  constructor(private readonly state: vscode.Memento) {}

  list(): ChatSession[] {
    const arr = this.state.get<ChatSession[]>(KEY, []);
    return [...arr].sort((a, b) => b.updatedAt - a.updatedAt);
  }

  get(id: string): ChatSession | undefined {
    return this.list().find((s) => s.id === id);
  }

  async save(session: ChatSession): Promise<void> {
    const all = this.state.get<ChatSession[]>(KEY, []);
    const idx = all.findIndex((s) => s.id === session.id);
    session.updatedAt = Date.now();
    if (idx >= 0) all[idx] = session;
    else all.unshift(session);
    // Trim
    all.sort((a, b) => b.updatedAt - a.updatedAt);
    const trimmed = all.slice(0, MAX_SESSIONS);
    await this.state.update(KEY, trimmed);
  }

  async delete(id: string): Promise<void> {
    const all = this.state.get<ChatSession[]>(KEY, []).filter((s) => s.id !== id);
    await this.state.update(KEY, all);
  }

  async clear(): Promise<void> {
    await this.state.update(KEY, []);
  }
}

export function newSession(mode: 'ask' | 'plan' | 'agent', model: string): ChatSession {
  return {
    id: rid(),
    title: 'Nouvelle conversation',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    mode,
    model,
    history: [],
    uiMessages: [],
    totalCost: 0
  };
}

export function deriveTitle(firstUserMessage: string): string {
  const t = firstUserMessage.trim().replace(/\s+/g, ' ');
  return t.length > 60 ? t.slice(0, 57) + '…' : t || 'Conversation';
}

export function rid(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}
