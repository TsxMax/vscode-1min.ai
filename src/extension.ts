import * as vscode from 'vscode';
import { OneMinClient } from './api/client';
import { ChatViewProvider } from './chat/provider';
import { pickModel, StatusBar } from './status';
import { HistoryStore } from './history';

export async function activate(context: vscode.ExtensionContext) {
  const out = vscode.window.createOutputChannel('1min.ai Chat');
  context.subscriptions.push(out);

  const client = new OneMinClient(out);
  const getBaseUrl = () =>
    vscode.workspace.getConfiguration('oneminai').get<string>('apiBaseUrl', 'https://api.1min.ai');

  const status = new StatusBar(client, context.secrets, getBaseUrl);
  context.subscriptions.push(status);

  const history = new HistoryStore(context.globalState);
  const chatProvider = new ChatViewProvider(context, client, status, out, history);

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(ChatViewProvider.viewType, chatProvider, {
      webviewOptions: { retainContextWhenHidden: true }
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('oneminai.setApiKey', async () => {
      const current = await context.secrets.get('oneminai.apiKey');
      const value = await vscode.window.showInputBox({
        title: '1min.ai — Clé API',
        prompt: 'Collez votre clé API 1min.ai (https://app.1min.ai → Settings → API Keys)',
        password: true,
        ignoreFocusOut: true,
        value: current ?? '',
        placeHolder: 'Votre clé 1min.ai'
      });
      if (value === undefined) return;
      const trimmed = value.trim();
      if (!trimmed) {
        await context.secrets.delete('oneminai.apiKey');
        vscode.window.showInformationMessage('Clé API 1min.ai supprimée.');
      } else {
        await context.secrets.store('oneminai.apiKey', trimmed);
        vscode.window.showInformationMessage('Clé API 1min.ai enregistrée de manière sécurisée.');
      }
      await status.refreshCredits();
      chatProvider.postState();
    }),

    vscode.commands.registerCommand('oneminai.clearApiKey', async () => {
      await context.secrets.delete('oneminai.apiKey');
      vscode.window.showInformationMessage('Clé API 1min.ai supprimée.');
      await status.refreshCredits();
      chatProvider.postState();
    }),

    vscode.commands.registerCommand('oneminai.selectModel', async () => {
      const cfg = vscode.workspace.getConfiguration('oneminai');
      const current = cfg.get<string>('model', 'gpt-4o-mini');
      const picked = await pickModel(current);
      if (!picked) return;
      await cfg.update('model', picked, vscode.ConfigurationTarget.Global);
      status.setModel(picked);
      chatProvider.postState();
      vscode.window.showInformationMessage(`Modèle 1min.ai: ${picked}`);
    }),

    vscode.commands.registerCommand('oneminai.newChat', async () => {
      await chatProvider.newChat();
      chatProvider.reveal();
    }),

    vscode.commands.registerCommand('oneminai.refreshCredits', async () => {
      await status.refreshCredits();
    }),

    vscode.commands.registerCommand('oneminai.openChat', async () => {
      await vscode.commands.executeCommand('workbench.view.extension.oneminai');
      chatProvider.reveal();
    }),

    vscode.commands.registerCommand('oneminai.setMode', async () => {
      const choice = await vscode.window.showQuickPick(
        [
          { label: 'Ask', description: 'Discussion simple, sans accès au workspace', mode: 'ask' },
          { label: 'Plan', description: 'Lit le code et propose un plan, sans modifier', mode: 'plan' },
          { label: 'Agent', description: 'Peut écrire des fichiers et exécuter des commandes', mode: 'agent' }
        ] as any,
        { title: '1min.ai — Mode' }
      );
      if (!choice) return;
      await vscode.workspace
        .getConfiguration('oneminai')
        .update('mode', (choice as any).mode, vscode.ConfigurationTarget.Global);
      chatProvider.postState();
    }),

    vscode.commands.registerCommand('oneminai.setApprovalMode', async () => {
      const choice = await vscode.window.showQuickPick(
        [
          { label: 'Approbation manuelle', description: 'Demande pour chaque action', value: 'manual' },
          { label: 'Auto-approuver lectures', description: 'Lectures auto, écritures et commandes demandent', value: 'auto-read' },
          { label: 'Tout auto-approuver', description: '⚠ Mode YOLO: aucune confirmation', value: 'auto-all' }
        ] as any,
        { title: '1min.ai — Mode d\'approbation' }
      );
      if (!choice) return;
      await vscode.workspace
        .getConfiguration('oneminai')
        .update('approvalMode', (choice as any).value, vscode.ConfigurationTarget.Global);
      chatProvider.postState();
    }),

    vscode.commands.registerCommand('oneminai.showHistory', async () => {
      await vscode.commands.executeCommand('workbench.view.extension.oneminai');
      chatProvider.reveal();
      // Demande au webview d'ouvrir le drawer
      chatProvider.postHistoryList();
    })
  );

  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration('oneminai.model')) {
        const m = vscode.workspace.getConfiguration('oneminai').get<string>('model', 'gpt-4o-mini');
        status.setModel(m);
        chatProvider.postState();
      }
      if (e.affectsConfiguration('oneminai.mode') || e.affectsConfiguration('oneminai.approvalMode')) {
        chatProvider.postState();
      }
    })
  );

  const apiKey = await context.secrets.get('oneminai.apiKey');
  if (!apiKey) {
    vscode.window
      .showInformationMessage(
        '1min.ai Chat est installé. Configurez votre clé API pour commencer.',
        'Définir la clé API'
      )
      .then((c) => {
        if (c) vscode.commands.executeCommand('oneminai.setApiKey');
      });
  } else {
    status.refreshCredits();
  }
}

export function deactivate() {}
