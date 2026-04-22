import * as vscode from 'vscode';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface SendOptions {
  apiKey: string;
  baseUrl: string;
  model: string;
  messages: ChatMessage[];
  webSearch?: boolean;
  signal?: AbortSignal;
  onDelta: (chunk: string) => void;
}

export interface SendResult {
  fullText: string;
}

export interface CreditsInfo {
  credits?: number;
  raw?: any;
}

export class OneMinClient {
  constructor(private readonly out: vscode.OutputChannel) {}

  async sendChat(opts: SendOptions): Promise<SendResult> {
    const url = `${opts.baseUrl.replace(/\/$/, '')}/api/chat-with-ai?isStreaming=true`;
    const prompt = flattenHistory(opts.messages);
    const body: any = {
      type: 'UNIFY_CHAT_WITH_AI',
      model: opts.model,
      promptObject: {
        prompt,
        settings: {
          webSearchSettings: {
            webSearch: !!opts.webSearch,
            numOfSite: 3,
            maxWord: 1000
          }
        }
      }
    };

    this.out.appendLine(`[1min.ai] POST ${url} model=${opts.model} promptLen=${prompt.length}`);

    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: {
          'API-KEY': opts.apiKey,
          'Content-Type': 'application/json',
          Accept: 'text/event-stream, application/json, */*'
        },
        body: JSON.stringify(body),
        signal: opts.signal
      });
    } catch (e: any) {
      throw new Error(`Erreur reseau 1min.ai: ${e?.message ?? e}`);
    }

    if (!response.ok) {
      const text = await safeReadText(response);
      let detail = text;
      try {
        const j = JSON.parse(text);
        detail = j?.error?.message ?? j?.message ?? text;
      } catch {
        /* texte brut */
      }
      throw new Error(`1min.ai HTTP ${response.status}: ${detail || response.statusText}`);
    }

    if (!response.body) {
      const text = await safeReadText(response);
      const extracted = extractFromNonStreaming(text);
      opts.onDelta(extracted);
      return { fullText: extracted };
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let full = '';

    const emit = (chunk: string) => {
      if (!chunk) return;
      full += chunk;
      opts.onDelta(chunk);
    };

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (!value) continue;
      buffer += decoder.decode(value, { stream: true });

      let sepIdx: number;
      while ((sepIdx = indexOfDoubleNewline(buffer)) !== -1) {
        const rawEvent = buffer.slice(0, sepIdx);
        buffer = buffer.slice(sepIdx).replace(/^(\r?\n){2}/, '');
        const parsed = parseSseEvent(rawEvent);
        if (!parsed) continue;
        if (parsed.event === 'content' || (!parsed.event && parsed.data)) {
          const c = extractContent(parsed.data);
          if (c) emit(c);
        } else if (parsed.event === 'result') {
          const c = extractFinalResult(parsed.data);
          if (c && full.length === 0) emit(c);
        } else if (parsed.event === 'error') {
          let msg = parsed.data;
          try {
            const j = JSON.parse(parsed.data);
            msg = j?.message ?? j?.error?.message ?? parsed.data;
          } catch {
            /* keep raw */
          }
          throw new Error(`1min.ai stream error: ${msg}`);
        } else if (parsed.event === 'done') {
          // fin de stream
        }
      }
    }
    const tail = decoder.decode();
    if (tail) buffer += tail;
    if (buffer.trim().length > 0) {
      const parsed = parseSseEvent(buffer);
      if (parsed) {
        if (parsed.event === 'content' || !parsed.event) {
          const c = extractContent(parsed.data);
          if (c) emit(c);
        } else if (parsed.event === 'result') {
          const c = extractFinalResult(parsed.data);
          if (c && full.length === 0) emit(c);
        }
      } else if (full.length === 0) {
        const c = extractFromNonStreaming(buffer);
        if (c) emit(c);
      }
    }
    return { fullText: full };
  }

  async fetchCredits(apiKey: string, baseUrl: string): Promise<CreditsInfo> {
    const candidates = [
      `${baseUrl.replace(/\/$/, '')}/auth/users/me`,
      `${baseUrl.replace(/\/$/, '')}/api/users/me`,
      `${baseUrl.replace(/\/$/, '')}/api/teams/me`
    ];
    for (const url of candidates) {
      try {
        const res = await fetch(url, {
          headers: { 'API-KEY': apiKey, Accept: 'application/json' }
        });
        if (!res.ok) continue;
        const data: any = await res.json();
        const pickRemaining = (obj: any): number | undefined => {
          if (!obj) return undefined;
          if (typeof obj.credits === 'number') return obj.credits;
          if (typeof obj.balance === 'number') return obj.balance;
          if (typeof obj.creditLimit === 'number' && typeof obj.usedCredit === 'number') {
            return obj.creditLimit - obj.usedCredit;
          }
          return undefined;
        };
        const candidatesObj = [
          data,
          data?.user,
          data?.team,
          data?.data,
          data?.teamUser,
          data?.teams?.[0],
          data?.data?.teams?.[0]
        ];
        for (const o of candidatesObj) {
          const v = pickRemaining(o);
          if (typeof v === 'number') return { credits: v, raw: data };
        }
        return { credits: undefined, raw: data };
      } catch {
        // ignorer et essayer le suivant
      }
    }
    return {};
  }
}

function flattenHistory(messages: ChatMessage[]): string {
  return messages
    .map((m) => {
      if (m.role === 'system') return `[Instructions systeme]\n${m.content}`;
      if (m.role === 'user') return `Utilisateur: ${m.content}`;
      return `Assistant: ${m.content}`;
    })
    .join('\n\n');
}

interface ParsedSse {
  event?: string;
  data: string;
}

function parseSseEvent(raw: string): ParsedSse | null {
  const lines = raw.split(/\r?\n/);
  let event: string | undefined;
  const dataLines: string[] = [];
  for (const line of lines) {
    if (!line || line.startsWith(':')) continue;
    if (line.startsWith('event:')) {
      event = line.slice(6).trim();
    } else if (line.startsWith('data:')) {
      dataLines.push(line.slice(5).replace(/^ /, ''));
    }
  }
  if (event === undefined && dataLines.length === 0) return null;
  return { event, data: dataLines.join('\n') };
}

function indexOfDoubleNewline(s: string): number {
  const a = s.indexOf('\n\n');
  const b = s.indexOf('\r\n\r\n');
  if (a === -1) return b;
  if (b === -1) return a;
  return Math.min(a, b);
}

function extractContent(data: string): string {
  if (!data) return '';
  try {
    const j = JSON.parse(data);
    if (typeof j === 'string') return j;
    if (typeof j?.content === 'string') return j.content;
    if (typeof j?.delta === 'string') return j.delta;
    if (typeof j?.text === 'string') return j.text;
  } catch {
    return data;
  }
  return '';
}

function extractFinalResult(data: string): string {
  if (!data) return '';
  try {
    const j = JSON.parse(data);
    const ro = j?.aiRecord?.aiRecordDetail?.resultObject;
    if (Array.isArray(ro)) return ro.join('');
    if (typeof ro === 'string') return ro;
  } catch {
    /* ignore */
  }
  return '';
}

function extractFromNonStreaming(text: string): string {
  if (!text) return '';
  try {
    const j = JSON.parse(text);
    const ro = j?.aiRecord?.aiRecordDetail?.resultObject;
    if (Array.isArray(ro)) return ro.join('');
    if (typeof ro === 'string') return ro;
    if (typeof j?.content === 'string') return j.content;
  } catch {
    return text;
  }
  return text;
}

async function safeReadText(res: Response): Promise<string> {
  try {
    return await res.text();
  } catch {
    return '';
  }
}
