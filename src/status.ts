import * as vscode from 'vscode';
import { OneMinClient } from './api/client';
import { findModel, MODELS } from './models';

export class StatusBar {
  private item: vscode.StatusBarItem;
  private credits: number | undefined;
  private lastCost: number | undefined;
  private lastTokens: { input: number; output: number } | undefined;
  private model: string;

  constructor(
    private readonly client: OneMinClient,
    private readonly secrets: vscode.SecretStorage,
    private readonly getBaseUrl: () => string
  ) {
    this.item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
    this.item.command = 'oneminai.openChat';
    this.model = vscode.workspace.getConfiguration('oneminai').get<string>('model', 'gpt-4o-mini');
    this.render();
    this.item.show();
  }

  setModel(model: string) {
    this.model = model;
    this.render();
  }

  setLastUsage(input: number, output: number, costCredits: number) {
    this.lastTokens = { input, output };
    this.lastCost = costCredits;
    this.render();
  }

  async refreshCredits(): Promise<void> {
    const apiKey = await this.secrets.get('oneminai.apiKey');
    if (!apiKey) {
      this.credits = undefined;
      this.render();
      return;
    }
    try {
      const info = await this.client.fetchCredits(apiKey, this.getBaseUrl());
      this.credits = info.credits;
    } catch {
      this.credits = undefined;
    }
    this.render();
  }

  private render() {
    const m = findModel(this.model);
    const creditsTxt = this.credits !== undefined ? `${formatNum(this.credits)} crédits` : '— crédits';
    this.item.text = `$(hubot) 1min.ai · ${m?.label ?? this.model} · ${creditsTxt}`;

    const md = new vscode.MarkdownString();
    md.isTrusted = true;
    md.supportThemeIcons = true;
    md.appendMarkdown(`### 1min.ai Chat\n\n`);
    md.appendMarkdown(`**Modèle**: \`${m?.label ?? this.model}\`${m ? ` _(${m.provider})_` : ''}\n\n`);
    if (m?.creditsPer1kIn !== undefined || m?.creditsPer1kOut !== undefined) {
      md.appendMarkdown(`**Tarif**: ${m?.creditsPer1kIn ?? '?'} cr / 1k in · ${m?.creditsPer1kOut ?? '?'} cr / 1k out\n\n`);
    }
    md.appendMarkdown(`**Crédits restants**: ${this.credits !== undefined ? formatNum(this.credits) : 'inconnu'}\n\n`);
    if (this.lastTokens && this.lastCost !== undefined) {
      md.appendMarkdown(`**Dernière requête**\n`);
      md.appendMarkdown(`- Tokens entrée: ${this.lastTokens.input}\n`);
      md.appendMarkdown(`- Tokens sortie: ${this.lastTokens.output}\n`);
      md.appendMarkdown(`- Coût estimé: ${this.lastCost.toFixed(4)} crédits\n\n`);
    } else {
      md.appendMarkdown(`_Aucune requête envoyée pour le moment._\n\n`);
    }
    md.appendMarkdown(`---\n`);
    md.appendMarkdown(`[Choisir un modèle](command:oneminai.selectModel) · `);
    md.appendMarkdown(`[Rafraîchir crédits](command:oneminai.refreshCredits) · `);
    md.appendMarkdown(`[Définir clé API](command:oneminai.setApiKey)\n`);
    this.item.tooltip = md;
  }

  dispose() {
    this.item.dispose();
  }
}

function formatNum(n: number): string {
  if (n >= 1000) return n.toLocaleString('fr-FR', { maximumFractionDigits: 0 });
  return n.toLocaleString('fr-FR', { maximumFractionDigits: 2 });
}

export async function pickModel(current: string): Promise<string | undefined> {
  const items: (vscode.QuickPickItem & { id: string })[] = MODELS.map((m) => ({
    id: m.id,
    label: `${m.label}`,
    description: m.provider,
    detail:
      m.creditsPer1kIn !== undefined
        ? `${m.creditsPer1kIn} cr/1k in · ${m.creditsPer1kOut} cr/1k out${m.contextWindow ? ` · ${m.contextWindow.toLocaleString()} ctx` : ''}`
        : undefined,
    picked: m.id === current
  }));
  const choice = await vscode.window.showQuickPick(items, {
    title: '1min.ai — Choisir le modèle',
    placeHolder: 'Sélectionnez un modèle LLM',
    matchOnDescription: true,
    matchOnDetail: true
  });
  return choice?.id;
}
