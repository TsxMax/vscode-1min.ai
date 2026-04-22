import * as vscode from 'vscode';
import { OneMinClient, ChatMessage } from '../api/client';
import { estimateCost, estimateTokens, findModel, MODELS } from '../models';
import { StatusBar } from '../status';
import { ChatSession, deriveTitle, HistoryStore, newSession, rid, UiMessage } from '../history';
import {
  ApprovalMode,
  executeTool,
  isReadOnly,
  parseToolCalls,
  TOOLS_DOC,
  ToolCall
} from '../agent/tools';

type Mode = 'ask' | 'plan' | 'agent';

const SYSTEM_BASE = `Tu es un assistant de programmation expert intégré à VS Code, propulsé par 1min.ai.
Réponds en français, sois concis et précis. Quand tu écris du code, utilise des blocs markdown
avec le langage approprié.`;

const SYSTEM_PLAN = `Mode PLAN: tu peux LIRE le workspace pour comprendre le code (read_file, list_dir,
search_files, get_open_files), mais tu n'as PAS le droit de modifier des fichiers ni d'exécuter
des commandes. Termine en proposant un plan d'action clair que l'utilisateur pourra exécuter
en passant en mode Agent.`;

const SYSTEM_AGENT = `Mode AGENT: tu as accès à tous les outils, y compris l'écriture de
fichiers et l'exécution de commandes. Avance pas à pas, vérifie ton travail (relis les fichiers
modifiés si besoin), puis termine avec <attempt_completion>.`;

const MAX_AGENT_ITERATIONS = 25;

export class ChatViewProvider implements vscode.WebviewViewProvider {
  public static readonly viewType = 'oneminai.chatView';
  private view?: vscode.WebviewView;
  private currentAbort?: AbortController;
  private session: ChatSession;
  private pendingApproval?: {
    id: string;
    resolve: (ok: boolean) => void;
    rememberKey?: string;
  };
  // Mémorisation par tâche: outils auto-approuvés une fois
  private sessionApprovedTools = new Set<string>();

  constructor(
    private readonly context: vscode.ExtensionContext,
    private readonly client: OneMinClient,
    private readonly status: StatusBar,
    private readonly out: vscode.OutputChannel,
    private readonly history: HistoryStore
  ) {
    const cfg = vscode.workspace.getConfiguration('oneminai');
    const model = cfg.get<string>('model', 'gpt-4o-mini');
    const mode = cfg.get<Mode>('mode', 'ask');
    this.session = newSession(mode, model);
  }

  resolveWebviewView(webviewView: vscode.WebviewView): void | Thenable<void> {
    this.view = webviewView;
    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.joinPath(this.context.extensionUri, 'media')]
    };
    webviewView.webview.html = this.renderHtml(webviewView.webview);

    webviewView.webview.onDidReceiveMessage(async (msg) => {
      try {
        switch (msg?.type) {
          case 'ready':
            this.postState();
            break;
          case 'send':
            await this.handleSend(String(msg.text ?? ''));
            break;
          case 'stop':
            this.currentAbort?.abort();
            break;
          case 'newChat':
            await this.newChat();
            break;
          case 'pickModel':
            await vscode.commands.executeCommand('oneminai.selectModel');
            break;
          case 'setApiKey':
            await vscode.commands.executeCommand('oneminai.setApiKey');
            break;
          case 'setMode':
            await this.setMode(msg.mode);
            break;
          case 'setApproval':
            await vscode.workspace
              .getConfiguration('oneminai')
              .update('approvalMode', msg.value, vscode.ConfigurationTarget.Global);
            this.postState();
            break;
          case 'toggleWebSearch':
            await vscode.workspace
              .getConfiguration('oneminai')
              .update('webSearch', !!msg.value, vscode.ConfigurationTarget.Global);
            this.postState();
            break;
          case 'approval':
            this.handleApprovalResponse(msg.id, !!msg.approved, !!msg.rememberSession);
            break;
          case 'openHistory':
            this.postHistoryList();
            break;
          case 'restoreSession':
            await this.restoreSession(String(msg.id));
            break;
          case 'deleteSession':
            await this.history.delete(String(msg.id));
            this.postHistoryList();
            break;
          case 'clearHistory':
            await this.history.clear();
            this.postHistoryList();
            break;
        }
      } catch (e: any) {
        this.post({ type: 'error', message: e?.message ?? String(e) });
      }
    });
  }

  reveal() {
    this.view?.show?.(true);
  }

  async newChat() {
    this.currentAbort?.abort();
    if (this.session.uiMessages.length > 0) {
      await this.history.save(this.session);
    }
    const cfg = vscode.workspace.getConfiguration('oneminai');
    const model = cfg.get<string>('model', 'gpt-4o-mini');
    const mode = (cfg.get<Mode>('mode', 'ask')) ?? 'ask';
    this.session = newSession(mode, model);
    this.sessionApprovedTools.clear();
    this.postState();
  }

  async restoreSession(id: string) {
    if (this.session.uiMessages.length > 0) {
      await this.history.save(this.session);
    }
    const s = this.history.get(id);
    if (!s) return;
    this.session = s;
    this.sessionApprovedTools.clear();
    this.postState();
  }

  async setMode(mode: Mode) {
    this.session.mode = mode;
    await vscode.workspace
      .getConfiguration('oneminai')
      .update('mode', mode, vscode.ConfigurationTarget.Global);
    this.postState();
  }

  postState() {
    const cfg = vscode.workspace.getConfiguration('oneminai');
    const model = cfg.get<string>('model', 'gpt-4o-mini');
    const mode = (cfg.get<Mode>('mode', 'ask')) ?? 'ask';
    this.session.model = model;
    this.session.mode = mode;
    this.post({
      type: 'state',
      session: this.session,
      models: MODELS,
      mode,
      approvalMode: cfg.get<ApprovalMode>('approvalMode', 'manual'),
      webSearch: cfg.get<boolean>('webSearch', false),
      hasWorkspace: !!vscode.workspace.workspaceFolders?.length
    });
    this.context.secrets.get('oneminai.apiKey').then((k) => {
      this.post({ type: 'apiKeyStatus', hasApiKey: !!k });
    });
  }

  postHistoryList() {
    const sessions = this.history.list().map((s) => ({
      id: s.id,
      title: s.title,
      updatedAt: s.updatedAt,
      mode: s.mode,
      model: s.model,
      messageCount: s.uiMessages.length,
      totalCost: s.totalCost ?? 0
    }));
    this.post({ type: 'historyList', sessions });
  }

  private post(message: any) {
    this.view?.webview.postMessage(message);
  }

  private async handleSend(text: string) {
    const trimmed = text.trim();
    if (!trimmed) return;

    const apiKey = await this.context.secrets.get('oneminai.apiKey');
    if (!apiKey) {
      const choice = await vscode.window.showWarningMessage(
        'Aucune clé API 1min.ai configurée.',
        'Définir maintenant'
      );
      if (choice) await vscode.commands.executeCommand('oneminai.setApiKey');
      return;
    }

    const cfg = vscode.workspace.getConfiguration('oneminai');
    const model = cfg.get<string>('model', 'gpt-4o-mini');
    const baseUrl = cfg.get<string>('apiBaseUrl', 'https://api.1min.ai');
    const userSystemPrompt = cfg.get<string>('systemPrompt', '');
    const webSearch = cfg.get<boolean>('webSearch', false);
    const approvalMode = cfg.get<ApprovalMode>('approvalMode', 'manual');
    const mode = this.session.mode;

    if (!this.session.title || this.session.title === 'Nouvelle conversation') {
      this.session.title = deriveTitle(trimmed);
    }
    this.session.model = model;

    const userMsg: UiMessage = { id: rid(), role: 'user', content: trimmed };
    this.session.uiMessages.push(userMsg);
    this.session.history.push({ role: 'user', content: trimmed });
    this.post({ type: 'appendMessage', message: userMsg });

    // Construit le system prompt selon le mode
    const sysParts = [SYSTEM_BASE];
    if (userSystemPrompt) sysParts.push(userSystemPrompt);
    const useTools = mode === 'plan' || mode === 'agent';
    if (mode === 'plan') sysParts.push(SYSTEM_PLAN);
    if (mode === 'agent') sysParts.push(SYSTEM_AGENT);
    if (useTools) sysParts.push(TOOLS_DOC);
    const systemMsg: ChatMessage = { role: 'system', content: sysParts.join('\n\n') };

    this.currentAbort = new AbortController();
    const ws = vscode.workspace.workspaceFolders?.[0];

    try {
      let iteration = 0;
      while (true) {
        iteration++;
        if (iteration > MAX_AGENT_ITERATIONS) {
          throw new Error(`Limite de ${MAX_AGENT_ITERATIONS} itérations atteinte.`);
        }

        const messages: ChatMessage[] = [systemMsg, ...this.session.history];

        const assistantMsg: UiMessage = { id: rid(), role: 'assistant', content: '', model };
        this.session.uiMessages.push(assistantMsg);
        this.post({ type: 'appendMessage', message: assistantMsg, streaming: true });

        const inputTokens = messages.reduce((acc, m) => acc + estimateTokens(m.content), 0);

        const result = await this.client.sendChat({
          apiKey,
          baseUrl,
          model,
          messages,
          webSearch,
          signal: this.currentAbort.signal,
          onDelta: (chunk) => {
            assistantMsg.content += chunk;
            this.post({ type: 'patchMessage', id: assistantMsg.id, content: assistantMsg.content });
          }
        });

        const outputTokens = estimateTokens(result.fullText);
        const m = findModel(model);
        const cost = estimateCost(m, inputTokens, outputTokens);
        assistantMsg.tokensIn = inputTokens;
        assistantMsg.tokensOut = outputTokens;
        assistantMsg.costCredits = cost;
        this.session.totalCost = (this.session.totalCost ?? 0) + cost;
        this.session.history.push({ role: 'assistant', content: result.fullText });
        this.post({
          type: 'finishMessage',
          id: assistantMsg.id,
          content: assistantMsg.content,
          tokensIn: inputTokens,
          tokensOut: outputTokens,
          costCredits: cost,
          model
        });
        this.status.setLastUsage(inputTokens, outputTokens, cost);
        this.status.refreshCredits();

        // Si pas en mode tool-using, on s'arrête
        if (!useTools) break;

        const calls = parseToolCalls(result.fullText);
        if (calls.length === 0) break;

        // attempt_completion => fin
        if (calls[calls.length - 1].name === 'attempt_completion') {
          break;
        }

        // Exécute le PREMIER outil (un par tour)
        const call = calls[0];

        // Mode plan: refuse les outils non-lecture
        if (mode === 'plan' && !isReadOnly(call.name) && call.name !== 'attempt_completion') {
          const refusal = `[Mode PLAN: outil "${call.name}" interdit. Bascule en mode Agent pour appliquer les changements.]`;
          this.session.history.push({ role: 'user', content: refusal });
          const toolMsg: UiMessage = {
            id: rid(),
            role: 'tool',
            toolName: call.name,
            toolStatus: 'rejected',
            content: refusal
          };
          this.session.uiMessages.push(toolMsg);
          this.post({ type: 'appendMessage', message: toolMsg });
          break;
        }

        const toolMsg: UiMessage = {
          id: rid(),
          role: 'tool',
          toolName: call.name,
          toolStatus: 'running',
          content: paramsPreview(call)
        };
        this.session.uiMessages.push(toolMsg);
        this.post({ type: 'appendMessage', message: toolMsg });

        const toolResult = await executeTool(call, {
          approvalMode,
          workspaceFolder: ws,
          output: this.out,
          requestApproval: (c) => this.requestApproval(toolMsg.id, c)
        });

        toolMsg.content = `${paramsPreview(call)}\n\n---\n${toolResult.content}`;
        toolMsg.toolStatus = toolResult.rejected
          ? 'rejected'
          : toolResult.ok
            ? 'done'
            : 'error';
        this.post({
          type: 'finishMessage',
          id: toolMsg.id,
          content: toolMsg.content,
          toolStatus: toolMsg.toolStatus
        });

        // Renvoie le résultat à l'assistant pour la prochaine itération
        const feedback = `[Résultat de l'outil ${call.name}]\n${toolResult.content}`;
        this.session.history.push({ role: 'user', content: feedback });

        if (toolResult.rejected) {
          // Stop l'agent quand l'utilisateur refuse
          break;
        }
      }
    } catch (e: any) {
      const errText = e?.name === 'AbortError' ? '_(génération interrompue)_' : `**Erreur:** ${e?.message ?? e}`;
      const last = this.session.uiMessages[this.session.uiMessages.length - 1];
      if (last && last.role === 'assistant') {
        last.content += (last.content ? '\n\n' : '') + errText;
        this.post({ type: 'finishMessage', id: last.id, content: last.content, error: true });
      } else {
        const em: UiMessage = { id: rid(), role: 'assistant', content: errText };
        this.session.uiMessages.push(em);
        this.post({ type: 'appendMessage', message: em });
      }
      this.out.appendLine(`[1min.ai] ${e?.stack ?? e}`);
    } finally {
      this.currentAbort = undefined;
      await this.history.save(this.session);
    }
  }

  private async requestApproval(toolMsgId: string, call: ToolCall): Promise<boolean> {
    // Mémoire intra-session: si déjà approuvé pour cette session
    if (this.sessionApprovedTools.has(call.name)) return true;

    return new Promise<boolean>((resolve) => {
      const id = rid();
      this.pendingApproval = {
        id,
        resolve,
        rememberKey: call.name
      };
      this.post({
        type: 'approvalRequest',
        id,
        toolMsgId,
        toolName: call.name,
        params: call.params
      });
    });
  }

  private handleApprovalResponse(id: string, approved: boolean, rememberSession: boolean) {
    const p = this.pendingApproval;
    if (!p || p.id !== id) return;
    this.pendingApproval = undefined;
    if (approved && rememberSession && p.rememberKey) {
      this.sessionApprovedTools.add(p.rememberKey);
    }
    p.resolve(approved);
  }

  private renderHtml(webview: vscode.Webview): string {
    const nonce = getNonce();
    const csp = [
      `default-src 'none'`,
      `img-src ${webview.cspSource} https: data:`,
      `style-src ${webview.cspSource} 'unsafe-inline'`,
      `script-src 'nonce-${nonce}'`,
      `font-src ${webview.cspSource}`
    ].join('; ');

    return /* html */ `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8" />
<meta http-equiv="Content-Security-Policy" content="${csp}" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<style>
  :root { color-scheme: light dark; }
  html, body { height: 100%; margin: 0; padding: 0;
    font-family: var(--vscode-font-family); font-size: var(--vscode-font-size);
    color: var(--vscode-foreground); background: var(--vscode-sideBar-background); }
  body { display: flex; flex-direction: column; height: 100vh; }
  header { display: flex; align-items: center; gap: 4px; padding: 6px 8px;
    border-bottom: 1px solid var(--vscode-panel-border);
    background: var(--vscode-sideBarSectionHeader-background); flex-shrink: 0; flex-wrap: wrap; }
  header .grow { flex: 1; }
  .seg { display: inline-flex; border: 1px solid var(--vscode-input-border, var(--vscode-panel-border));
    border-radius: 4px; overflow: hidden; }
  .seg button { background: transparent; color: var(--vscode-foreground); border: none;
    padding: 3px 8px; cursor: pointer; font-size: 11px; }
  .seg button.active { background: var(--vscode-button-background); color: var(--vscode-button-foreground); }
  button.toolbar { background: transparent; color: var(--vscode-foreground);
    border: 1px solid transparent; border-radius: 4px; padding: 3px 8px; cursor: pointer; font-size: 12px; }
  button.toolbar:hover { background: var(--vscode-toolbar-hoverBackground); }
  #model-btn { border: 1px solid var(--vscode-input-border, transparent);
    background: var(--vscode-input-background); }
  select.approval { background: var(--vscode-input-background); color: var(--vscode-input-foreground);
    border: 1px solid var(--vscode-input-border, var(--vscode-panel-border)); border-radius: 4px;
    font-size: 11px; padding: 2px; }
  #messages { flex: 1; overflow-y: auto; padding: 12px; display: flex; flex-direction: column; gap: 10px; }
  .msg { display: flex; flex-direction: column; gap: 4px; padding: 10px 12px;
    border-radius: 8px; border: 1px solid var(--vscode-panel-border);
    background: var(--vscode-editor-background); }
  .msg.user { background: var(--vscode-input-background); }
  .msg.tool { background: var(--vscode-textBlockQuote-background, var(--vscode-editor-background));
    border-left: 3px solid var(--vscode-charts-blue, #3794ff); }
  .msg.tool.error { border-left-color: var(--vscode-errorForeground); }
  .msg.tool.rejected { border-left-color: var(--vscode-charts-orange, #d18616); opacity: 0.8; }
  .msg .role { font-size: 11px; opacity: 0.7; text-transform: uppercase;
    letter-spacing: 0.5px; display: flex; align-items: center; gap: 6px; }
  .msg .content { white-space: pre-wrap; word-wrap: break-word; line-height: 1.5; }
  .msg .content pre { background: var(--vscode-textCodeBlock-background); padding: 8px;
    border-radius: 4px; overflow-x: auto; font-family: var(--vscode-editor-font-family); font-size: 12px; }
  .msg .content code { background: var(--vscode-textCodeBlock-background); padding: 1px 4px;
    border-radius: 3px; font-family: var(--vscode-editor-font-family); font-size: 12px; }
  .msg .meta { font-size: 11px; opacity: 0.65; margin-top: 4px; display: flex; gap: 10px; flex-wrap: wrap; }
  .msg.error { border-color: var(--vscode-errorForeground); }
  .empty { margin: auto; text-align: center; opacity: 0.7; padding: 20px; }
  .empty h3 { margin: 8px 0; }
  footer { border-top: 1px solid var(--vscode-panel-border); padding: 8px;
    flex-shrink: 0; background: var(--vscode-sideBar-background); }
  .composer { display: flex; flex-direction: column; gap: 6px; }
  textarea { width: 100%; box-sizing: border-box; min-height: 60px; max-height: 220px;
    resize: vertical; padding: 8px;
    background: var(--vscode-input-background); color: var(--vscode-input-foreground);
    border: 1px solid var(--vscode-input-border, var(--vscode-panel-border));
    border-radius: 4px; font-family: var(--vscode-font-family); font-size: var(--vscode-font-size); }
  textarea:focus { outline: 1px solid var(--vscode-focusBorder); }
  .composer-row { display: flex; align-items: center; gap: 6px; }
  .composer-row .grow { flex: 1; font-size: 11px; opacity: 0.7; }
  button.primary { background: var(--vscode-button-background);
    color: var(--vscode-button-foreground); border: none; padding: 5px 12px; border-radius: 4px; cursor: pointer; }
  button.primary:hover { background: var(--vscode-button-hoverBackground); }
  button.secondary { background: var(--vscode-button-secondaryBackground);
    color: var(--vscode-button-secondaryForeground); border: none; padding: 5px 10px;
    border-radius: 4px; cursor: pointer; }
  .badge { display: inline-block; padding: 1px 6px; border-radius: 10px;
    background: var(--vscode-badge-background); color: var(--vscode-badge-foreground); font-size: 10px; }
  .nokey { background: var(--vscode-inputValidation-warningBackground);
    color: var(--vscode-inputValidation-warningForeground);
    border: 1px solid var(--vscode-inputValidation-warningBorder);
    padding: 8px; border-radius: 4px; margin: 8px; font-size: 12px; }
  a { color: var(--vscode-textLink-foreground); cursor: pointer; }
  .approval-bar { background: var(--vscode-inputValidation-infoBackground, var(--vscode-input-background));
    border: 1px solid var(--vscode-charts-blue, #3794ff); padding: 8px;
    border-radius: 4px; margin-top: 6px; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .approval-bar .grow { flex: 1; font-size: 12px; }
  .tool-status { font-size: 10px; padding: 1px 6px; border-radius: 10px;
    background: var(--vscode-badge-background); color: var(--vscode-badge-foreground); }
  .tool-status.done { background: var(--vscode-charts-green, #2ea043); color: white; }
  .tool-status.error { background: var(--vscode-errorForeground); color: white; }
  .tool-status.rejected { background: var(--vscode-charts-orange, #d18616); color: white; }
  .tool-status.running { background: var(--vscode-charts-blue, #3794ff); color: white; }

  /* Drawer historique */
  #drawer { position: absolute; top: 0; left: 0; right: 0; bottom: 0;
    background: var(--vscode-sideBar-background); display: none; flex-direction: column; z-index: 10; }
  #drawer.open { display: flex; }
  #drawer header { border-bottom: 1px solid var(--vscode-panel-border); }
  #history-list { flex: 1; overflow-y: auto; padding: 8px; }
  .hist-item { padding: 8px; border-radius: 4px; cursor: pointer;
    border: 1px solid transparent; margin-bottom: 4px; }
  .hist-item:hover { background: var(--vscode-list-hoverBackground); border-color: var(--vscode-panel-border); }
  .hist-item .title { font-weight: 600; font-size: 13px; margin-bottom: 2px; }
  .hist-item .sub { font-size: 11px; opacity: 0.7; }
  .hist-item .actions { float: right; }
</style>
</head>
<body>
  <header>
    <div class="seg" id="mode-seg">
      <button data-mode="ask">Ask</button>
      <button data-mode="plan">Plan</button>
      <button data-mode="agent">Agent</button>
    </div>
    <button id="model-btn" class="toolbar" title="Choisir le modèle">⚙ <span id="model-label">…</span></button>
    <select id="approval" class="approval" title="Approbation des actions">
      <option value="manual">Approbation manuelle</option>
      <option value="auto-read">Auto-approuver lectures</option>
      <option value="auto-all">Tout auto-approuver (yolo)</option>
    </select>
    <label class="toolbar" style="display:flex;align-items:center;gap:4px;">
      <input type="checkbox" id="web-search" /> Web
    </label>
    <span class="grow"></span>
    <button class="toolbar" id="hist-btn" title="Historique">🗂</button>
    <button class="toolbar" id="new-btn" title="Nouvelle conversation">＋</button>
  </header>
  <div id="nokey-banner" class="nokey" style="display:none;">
    Aucune clé API 1min.ai configurée. <a id="set-key">Définir la clé</a>.
  </div>
  <div id="messages">
    <div class="empty" id="empty">
      <h3>1min.ai Chat</h3>
      <p><b>Ask</b>: discussion simple. <b>Plan</b>: lit le code et propose un plan.<br/>
      <b>Agent</b>: peut écrire des fichiers et exécuter des commandes.</p>
    </div>
  </div>
  <footer>
    <div class="composer">
      <textarea id="input" placeholder="Écrivez votre message… (Entrée pour envoyer, Maj+Entrée pour saut de ligne)"></textarea>
      <div class="composer-row">
        <span class="grow" id="hint">Entrée pour envoyer · Maj+Entrée pour aller à la ligne</span>
        <button id="stop-btn" class="secondary" style="display:none;">⏹ Stop</button>
        <button id="send-btn" class="primary">Envoyer</button>
      </div>
    </div>
  </footer>

  <div id="drawer">
    <header>
      <strong>Historique des conversations</strong>
      <span class="grow"></span>
      <button class="toolbar" id="clear-hist">Tout effacer</button>
      <button class="toolbar" id="close-drawer">✕</button>
    </header>
    <div id="history-list"><div class="empty">Aucune conversation enregistrée.</div></div>
  </div>

<script nonce="${nonce}">
  const vscode = acquireVsCodeApi();
  const $ = (id) => document.getElementById(id);
  const messagesEl = $('messages');
  const input = $('input');
  const sendBtn = $('send-btn');
  const stopBtn = $('stop-btn');
  const newBtn = $('new-btn');
  const histBtn = $('hist-btn');
  const closeDrawerBtn = $('close-drawer');
  const clearHistBtn = $('clear-hist');
  const drawer = $('drawer');
  const histList = $('history-list');
  const modelBtn = $('model-btn');
  const modelLabel = $('model-label');
  const webSearch = $('web-search');
  const banner = $('nokey-banner');
  const setKey = $('set-key');
  const empty = $('empty');
  const modeSeg = $('mode-seg');
  const approvalSel = $('approval');

  let state = { session: null, models: [], mode: 'ask', approvalMode: 'manual' };

  function escapeHtml(s) {
    return (s || '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  function renderMarkdown(md) {
    let out = '';
    const parts = (md || '').split(/(\`\`\`[\\s\\S]*?\`\`\`)/g);
    for (const p of parts) {
      if (p.startsWith('\`\`\`')) {
        const m = p.match(/^\`\`\`([a-zA-Z0-9_+-]*)\\n?([\\s\\S]*?)\`\`\`$/);
        const lang = m ? m[1] : '';
        const code = m ? m[2] : p.slice(3, -3);
        out += '<pre><code class="lang-' + escapeHtml(lang) + '">' + escapeHtml(code) + '</code></pre>';
      } else {
        let chunk = escapeHtml(p);
        chunk = chunk.replace(/\`([^\`\\n]+)\`/g, '<code>$1</code>');
        chunk = chunk.replace(/\\*\\*([^*]+)\\*\\*/g, '<strong>$1</strong>');
        chunk = chunk.replace(/(^|\\W)\\*([^*\\n]+)\\*(\\W|$)/g, '$1<em>$2</em>$3');
        out += chunk.replace(/\\n/g, '<br/>');
      }
    }
    return out;
  }

  function modelLabelOf(id) {
    const m = state.models.find((x) => x.id === id);
    return m ? m.label : id;
  }

  function renderAll() {
    const msgs = state.session ? state.session.uiMessages : [];
    empty.style.display = msgs.length ? 'none' : 'block';
    messagesEl.querySelectorAll('.msg').forEach((n) => n.remove());
    messagesEl.querySelectorAll('.approval-bar').forEach((n) => n.remove());
    for (const m of msgs) renderMessage(m);
    scrollBottom();
  }

  function renderMessage(m) {
    empty.style.display = 'none';
    let el = document.getElementById('m-' + m.id);
    if (!el) {
      el = document.createElement('div');
      el.id = 'm-' + m.id;
      el.className = 'msg ' + m.role + (m.toolStatus ? ' ' + m.toolStatus : '');
      let badge;
      if (m.role === 'user') badge = 'Vous';
      else if (m.role === 'tool') badge = '🔧 ' + (m.toolName || 'outil');
      else badge = '1min.ai';
      const status = m.toolStatus ? '<span class="tool-status ' + m.toolStatus + '">' + m.toolStatus + '</span>' : '';
      el.innerHTML =
        '<div class="role"><span class="badge">' + escapeHtml(badge) + '</span>' + status +
        (m.model && m.role === 'assistant' ? ' <span style="opacity:.7">' + escapeHtml(modelLabelOf(m.model)) + '</span>' : '') +
        '</div>' +
        '<div class="content"></div>' +
        '<div class="meta"></div>';
      messagesEl.appendChild(el);
    } else {
      el.className = 'msg ' + m.role + (m.toolStatus ? ' ' + m.toolStatus : '');
      const statusEl = el.querySelector('.tool-status');
      if (m.toolStatus && statusEl) {
        statusEl.className = 'tool-status ' + m.toolStatus;
        statusEl.textContent = m.toolStatus;
      }
    }
    el.querySelector('.content').innerHTML = renderMarkdown(m.content);
    const meta = el.querySelector('.meta');
    meta.innerHTML = '';
    if (m.tokensIn !== undefined) {
      meta.innerHTML =
        '<span title="Tokens entrée">⬇ ' + m.tokensIn + ' in</span>' +
        '<span title="Tokens sortie">⬆ ' + (m.tokensOut ?? 0) + ' out</span>' +
        '<span title="Coût estimé en crédits 1min.ai">≈ ' + (m.costCredits ?? 0).toFixed(4) + ' cr</span>';
    }
    return el;
  }

  function patchMessage(id, content) {
    const el = document.getElementById('m-' + id);
    if (!el) return;
    el.querySelector('.content').innerHTML = renderMarkdown(content);
    scrollBottom();
  }

  function scrollBottom() {
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  function setStreaming(streaming) {
    sendBtn.style.display = streaming ? 'none' : 'inline-block';
    stopBtn.style.display = streaming ? 'inline-block' : 'none';
  }

  function send() {
    const txt = input.value;
    if (!txt.trim()) return;
    input.value = '';
    setStreaming(true);
    vscode.postMessage({ type: 'send', text: txt });
  }

  sendBtn.addEventListener('click', send);
  stopBtn.addEventListener('click', () => vscode.postMessage({ type: 'stop' }));
  newBtn.addEventListener('click', () => vscode.postMessage({ type: 'newChat' }));
  modelBtn.addEventListener('click', () => vscode.postMessage({ type: 'pickModel' }));
  setKey.addEventListener('click', () => vscode.postMessage({ type: 'setApiKey' }));
  webSearch.addEventListener('change', () => vscode.postMessage({ type: 'toggleWebSearch', value: webSearch.checked }));
  approvalSel.addEventListener('change', () => vscode.postMessage({ type: 'setApproval', value: approvalSel.value }));

  modeSeg.querySelectorAll('button').forEach((b) => {
    b.addEventListener('click', () => {
      vscode.postMessage({ type: 'setMode', mode: b.dataset.mode });
    });
  });

  histBtn.addEventListener('click', () => {
    drawer.classList.add('open');
    vscode.postMessage({ type: 'openHistory' });
  });
  closeDrawerBtn.addEventListener('click', () => drawer.classList.remove('open'));
  clearHistBtn.addEventListener('click', () => {
    if (confirm('Effacer tout l\\'historique ?')) vscode.postMessage({ type: 'clearHistory' });
  });

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); }
  });

  function showApproval(req) {
    const target = document.getElementById('m-' + req.toolMsgId);
    if (!target) return;
    const bar = document.createElement('div');
    bar.className = 'approval-bar';
    bar.id = 'approval-' + req.id;
    const paramsTxt = Object.entries(req.params || {})
      .map(([k, v]) => k + ': ' + (String(v).length > 200 ? String(v).slice(0, 200) + '…' : String(v)))
      .join(' · ');
    bar.innerHTML =
      '<span class="grow"><b>Demande d\\'approbation</b> — outil <code>' + escapeHtml(req.toolName) + '</code><br/><small style="opacity:.7">' + escapeHtml(paramsTxt) + '</small></span>' +
      '<label style="display:flex;align-items:center;gap:4px;font-size:11px;"><input type="checkbox" id="remember-' + req.id + '"/> auto pour cette tâche</label>' +
      '<button class="secondary" id="reject-' + req.id + '">Refuser</button>' +
      '<button class="primary" id="approve-' + req.id + '">Approuver</button>';
    target.appendChild(bar);
    const remember = () => document.getElementById('remember-' + req.id)?.checked;
    document.getElementById('approve-' + req.id).addEventListener('click', () => {
      vscode.postMessage({ type: 'approval', id: req.id, approved: true, rememberSession: remember() });
      bar.remove();
    });
    document.getElementById('reject-' + req.id).addEventListener('click', () => {
      vscode.postMessage({ type: 'approval', id: req.id, approved: false });
      bar.remove();
    });
    scrollBottom();
  }

  function applyMode(mode) {
    modeSeg.querySelectorAll('button').forEach((b) => {
      b.classList.toggle('active', b.dataset.mode === mode);
    });
  }

  function renderHistory(sessions) {
    if (!sessions.length) {
      histList.innerHTML = '<div class="empty">Aucune conversation enregistrée.</div>';
      return;
    }
    histList.innerHTML = sessions.map((s) => {
      const date = new Date(s.updatedAt).toLocaleString('fr-FR');
      return '<div class="hist-item" data-id="' + s.id + '">' +
        '<div class="actions"><button class="toolbar" data-act="del" data-id="' + s.id + '" title="Supprimer">🗑</button></div>' +
        '<div class="title">' + escapeHtml(s.title) + '</div>' +
        '<div class="sub">' + date + ' · ' + s.mode + ' · ' + escapeHtml(modelLabelOf(s.model)) +
        ' · ' + s.messageCount + ' msg · ' + (s.totalCost || 0).toFixed(3) + ' cr</div>' +
        '</div>';
    }).join('');
    histList.querySelectorAll('.hist-item').forEach((el) => {
      el.addEventListener('click', (ev) => {
        if (ev.target.closest('button')) return;
        vscode.postMessage({ type: 'restoreSession', id: el.dataset.id });
        drawer.classList.remove('open');
      });
    });
    histList.querySelectorAll('button[data-act="del"]').forEach((b) => {
      b.addEventListener('click', (ev) => {
        ev.stopPropagation();
        vscode.postMessage({ type: 'deleteSession', id: b.dataset.id });
      });
    });
  }

  window.addEventListener('message', (event) => {
    const msg = event.data;
    switch (msg.type) {
      case 'state':
        state.session = msg.session;
        state.models = msg.models || [];
        state.mode = msg.mode;
        state.approvalMode = msg.approvalMode;
        modelLabel.textContent = modelLabelOf(state.session.model);
        webSearch.checked = !!msg.webSearch;
        approvalSel.value = msg.approvalMode || 'manual';
        applyMode(msg.mode);
        renderAll();
        setStreaming(false);
        break;
      case 'apiKeyStatus':
        banner.style.display = msg.hasApiKey ? 'none' : 'block';
        break;
      case 'appendMessage':
        state.session.uiMessages.push(msg.message);
        renderMessage(msg.message);
        scrollBottom();
        break;
      case 'patchMessage': {
        const m = state.session.uiMessages.find((x) => x.id === msg.id);
        if (m) m.content = msg.content;
        patchMessage(msg.id, msg.content);
        break;
      }
      case 'finishMessage': {
        const m2 = state.session.uiMessages.find((x) => x.id === msg.id);
        if (m2) {
          if (msg.content !== undefined) m2.content = msg.content;
          if (msg.tokensIn !== undefined) m2.tokensIn = msg.tokensIn;
          if (msg.tokensOut !== undefined) m2.tokensOut = msg.tokensOut;
          if (msg.costCredits !== undefined) m2.costCredits = msg.costCredits;
          if (msg.toolStatus) m2.toolStatus = msg.toolStatus;
          renderMessage(m2);
          if (msg.error) {
            const el = document.getElementById('m-' + msg.id);
            if (el) el.classList.add('error');
          }
        }
        setStreaming(false);
        break;
      }
      case 'approvalRequest':
        showApproval(msg);
        break;
      case 'historyList':
        renderHistory(msg.sessions || []);
        break;
      case 'error':
        setStreaming(false);
        alert('1min.ai: ' + msg.message);
        break;
    }
  });

  vscode.postMessage({ type: 'ready' });
</script>
</body>
</html>`;
  }
}

function paramsPreview(call: ToolCall): string {
  const lines: string[] = [`**Outil**: \`${call.name}\``];
  for (const [k, v] of Object.entries(call.params)) {
    const val = v.length > 400 ? v.slice(0, 400) + '\n... [tronqué]' : v;
    if (val.includes('\n')) {
      lines.push(`**${k}**:\n\`\`\`\n${val}\n\`\`\``);
    } else {
      lines.push(`**${k}**: \`${val}\``);
    }
  }
  return lines.join('\n');
}

function getNonce(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let s = '';
  for (let i = 0; i < 32; i++) s += chars.charAt(Math.floor(Math.random() * chars.length));
  return s;
}
