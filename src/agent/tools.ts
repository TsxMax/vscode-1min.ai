import * as vscode from 'vscode';
import * as path from 'path';
import * as cp from 'child_process';

export type ApprovalMode = 'manual' | 'auto-read' | 'auto-all';

export interface ToolCall {
  name: string;
  params: Record<string, string>;
  raw: string; // bloc XML d'origine
}

export interface ToolResult {
  ok: boolean;
  content: string;
  diffPreview?: string;
  rejected?: boolean;
}

export interface ToolContext {
  approvalMode: ApprovalMode;
  requestApproval: (tool: ToolCall, preview?: string) => Promise<boolean>;
  workspaceFolder: vscode.WorkspaceFolder | undefined;
  output: vscode.OutputChannel;
}

const READ_ONLY_TOOLS = new Set(['read_file', 'list_dir', 'search_files', 'get_open_files']);
const ALL_TOOLS = new Set<string>([
  'read_file',
  'list_dir',
  'search_files',
  'get_open_files',
  'write_file',
  'replace_in_file',
  'create_file',
  'delete_file',
  'run_command',
  'attempt_completion'
]);

export function isKnownTool(name: string): boolean {
  return ALL_TOOLS.has(name);
}

export function isReadOnly(name: string): boolean {
  return READ_ONLY_TOOLS.has(name);
}

/** Parse tous les blocs <tool_name>...</tool_name> de l'output assistant. */
export function parseToolCalls(text: string): ToolCall[] {
  const calls: ToolCall[] = [];
  for (const tool of ALL_TOOLS) {
    const re = new RegExp(`<${tool}>([\\s\\S]*?)<\\/${tool}>`, 'g');
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      const body = m[1];
      const params: Record<string, string> = {};
      const paramRe = /<([a-zA-Z_]+)>([\s\S]*?)<\/\1>/g;
      let pm: RegExpExecArray | null;
      while ((pm = paramRe.exec(body)) !== null) {
        params[pm[1]] = pm[2].replace(/^\n/, '');
      }
      calls.push({ name: tool, params, raw: m[0] });
    }
  }
  // Tri par position d'apparition
  calls.sort((a, b) => text.indexOf(a.raw) - text.indexOf(b.raw));
  return calls;
}

function resolveWorkspacePath(rel: string, ws: vscode.WorkspaceFolder | undefined): vscode.Uri {
  if (!ws) throw new Error('Aucun dossier de workspace ouvert.');
  if (path.isAbsolute(rel)) return vscode.Uri.file(rel);
  return vscode.Uri.joinPath(ws.uri, rel);
}

function isInsideWorkspace(uri: vscode.Uri, ws: vscode.WorkspaceFolder | undefined): boolean {
  if (!ws) return false;
  const a = path.resolve(uri.fsPath).toLowerCase();
  const b = path.resolve(ws.uri.fsPath).toLowerCase();
  return a === b || a.startsWith(b + path.sep);
}

export async function executeTool(call: ToolCall, ctx: ToolContext): Promise<ToolResult> {
  // Filet de sécurité
  if (!isKnownTool(call.name)) {
    return { ok: false, content: `Outil inconnu: ${call.name}` };
  }

  const needsApproval =
    ctx.approvalMode === 'manual'
      ? true
      : ctx.approvalMode === 'auto-read'
        ? !isReadOnly(call.name)
        : false;

  // attempt_completion: pas d'exécution, juste signal de fin
  if (call.name === 'attempt_completion') {
    return { ok: true, content: call.params['result'] ?? '' };
  }

  let preview: string | undefined;
  try {
    if (call.name === 'write_file' || call.name === 'create_file') {
      const p = call.params['path'] ?? '';
      const c = call.params['content'] ?? '';
      preview = `Écrire ${p} (${c.length} caractères)`;
    } else if (call.name === 'replace_in_file') {
      const p = call.params['path'] ?? '';
      preview = `Modifier ${p}`;
    } else if (call.name === 'delete_file') {
      preview = `Supprimer ${call.params['path']}`;
    } else if (call.name === 'run_command') {
      preview = `Exécuter: ${call.params['command']}`;
    }

    if (needsApproval) {
      const ok = await ctx.requestApproval(call, preview);
      if (!ok) return { ok: false, rejected: true, content: 'Action refusée par l\'utilisateur.' };
    }

    switch (call.name) {
      case 'read_file':
        return await toolReadFile(call.params['path'], ctx);
      case 'list_dir':
        return await toolListDir(call.params['path'] ?? '.', ctx);
      case 'search_files':
        return await toolSearchFiles(call.params['query'] ?? '', call.params['include'] ?? '', ctx);
      case 'get_open_files':
        return await toolGetOpenFiles();
      case 'write_file':
      case 'create_file':
        return await toolWriteFile(call.params['path'], call.params['content'] ?? '', ctx);
      case 'replace_in_file':
        return await toolReplaceInFile(
          call.params['path'],
          call.params['search'] ?? '',
          call.params['replace'] ?? '',
          ctx
        );
      case 'delete_file':
        return await toolDeleteFile(call.params['path'], ctx);
      case 'run_command':
        return await toolRunCommand(call.params['command'] ?? '', ctx);
    }
  } catch (e: any) {
    return { ok: false, content: `Erreur: ${e?.message ?? e}` };
  }
  return { ok: false, content: 'Outil non géré.' };
}

async function toolReadFile(p: string, ctx: ToolContext): Promise<ToolResult> {
  if (!p) return { ok: false, content: 'Paramètre <path> manquant.' };
  const uri = resolveWorkspacePath(p, ctx.workspaceFolder);
  const data = await vscode.workspace.fs.readFile(uri);
  const text = Buffer.from(data).toString('utf8');
  const max = 60000;
  const truncated = text.length > max ? text.slice(0, max) + '\n... [tronqué]' : text;
  return { ok: true, content: `Contenu de ${p}:\n\`\`\`\n${truncated}\n\`\`\`` };
}

async function toolListDir(p: string, ctx: ToolContext): Promise<ToolResult> {
  const uri = resolveWorkspacePath(p, ctx.workspaceFolder);
  const entries = await vscode.workspace.fs.readDirectory(uri);
  const lines = entries.map(([n, t]) => (t === vscode.FileType.Directory ? n + '/' : n));
  return { ok: true, content: `Contenu de ${p}:\n${lines.join('\n')}` };
}

async function toolSearchFiles(query: string, include: string, ctx: ToolContext): Promise<ToolResult> {
  if (!query) return { ok: false, content: 'Paramètre <query> manquant.' };
  if (!ctx.workspaceFolder) return { ok: false, content: 'Aucun workspace.' };
  const includePattern = include || '**/*';
  const files = await vscode.workspace.findFiles(
    includePattern,
    '**/node_modules/**',
    200
  );
  const results: string[] = [];
  const re = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  for (const f of files) {
    try {
      const data = await vscode.workspace.fs.readFile(f);
      const text = Buffer.from(data).toString('utf8');
      const lines = text.split('\n');
      for (let i = 0; i < lines.length; i++) {
        if (re.test(lines[i])) {
          const rel = vscode.workspace.asRelativePath(f);
          results.push(`${rel}:${i + 1}: ${lines[i].trim().slice(0, 200)}`);
          if (results.length >= 100) break;
        }
      }
    } catch {
      /* ignore binary */
    }
    if (results.length >= 100) break;
  }
  return {
    ok: true,
    content:
      results.length === 0
        ? `Aucun résultat pour "${query}".`
        : `Résultats pour "${query}" (${results.length}):\n${results.join('\n')}`
  };
}

async function toolGetOpenFiles(): Promise<ToolResult> {
  const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs);
  const files = tabs
    .map((t) => (t.input as any)?.uri?.fsPath)
    .filter((x): x is string => !!x)
    .map((p) => vscode.workspace.asRelativePath(p));
  return { ok: true, content: `Fichiers ouverts (${files.length}):\n${files.join('\n') || '(aucun)'}` };
}

async function toolWriteFile(p: string, content: string, ctx: ToolContext): Promise<ToolResult> {
  if (!p) return { ok: false, content: 'Paramètre <path> manquant.' };
  const uri = resolveWorkspacePath(p, ctx.workspaceFolder);
  if (!isInsideWorkspace(uri, ctx.workspaceFolder)) {
    return { ok: false, content: `Refusé: chemin hors du workspace (${p}).` };
  }
  const dir = vscode.Uri.file(path.dirname(uri.fsPath));
  try {
    await vscode.workspace.fs.createDirectory(dir);
  } catch {
    /* peut déjà exister */
  }
  await vscode.workspace.fs.writeFile(uri, Buffer.from(content, 'utf8'));
  return { ok: true, content: `Fichier écrit: ${p} (${content.length} caractères).` };
}

async function toolReplaceInFile(
  p: string,
  search: string,
  replace: string,
  ctx: ToolContext
): Promise<ToolResult> {
  if (!p) return { ok: false, content: 'Paramètre <path> manquant.' };
  if (!search) return { ok: false, content: 'Paramètre <search> manquant.' };
  const uri = resolveWorkspacePath(p, ctx.workspaceFolder);
  if (!isInsideWorkspace(uri, ctx.workspaceFolder)) {
    return { ok: false, content: `Refusé: chemin hors du workspace (${p}).` };
  }
  const data = await vscode.workspace.fs.readFile(uri);
  const text = Buffer.from(data).toString('utf8');
  if (!text.includes(search)) {
    return {
      ok: false,
      content: `Le texte recherché n'a pas été trouvé dans ${p}. Vérifiez l'indentation et les retours à la ligne exacts.`
    };
  }
  const occurrences = text.split(search).length - 1;
  if (occurrences > 1) {
    return {
      ok: false,
      content: `Le texte recherché apparaît ${occurrences} fois dans ${p}. Étendez la zone <search> pour qu'elle soit unique.`
    };
  }
  const updated = text.replace(search, replace);
  await vscode.workspace.fs.writeFile(uri, Buffer.from(updated, 'utf8'));
  return { ok: true, content: `Fichier modifié: ${p}.` };
}

async function toolDeleteFile(p: string, ctx: ToolContext): Promise<ToolResult> {
  if (!p) return { ok: false, content: 'Paramètre <path> manquant.' };
  const uri = resolveWorkspacePath(p, ctx.workspaceFolder);
  if (!isInsideWorkspace(uri, ctx.workspaceFolder)) {
    return { ok: false, content: `Refusé: chemin hors du workspace (${p}).` };
  }
  await vscode.workspace.fs.delete(uri, { useTrash: true });
  return { ok: true, content: `Supprimé: ${p}.` };
}

async function toolRunCommand(command: string, ctx: ToolContext): Promise<ToolResult> {
  if (!command) return { ok: false, content: 'Paramètre <command> manquant.' };
  if (!ctx.workspaceFolder) return { ok: false, content: 'Aucun workspace.' };
  return await new Promise<ToolResult>((resolve) => {
    const isWin = process.platform === 'win32';
    const shell = isWin ? 'powershell.exe' : '/bin/bash';
    const args = isWin ? ['-NoProfile', '-Command', command] : ['-c', command];
    const child = cp.spawn(shell, args, {
      cwd: ctx.workspaceFolder!.uri.fsPath,
      env: process.env
    });
    let out = '';
    let err = '';
    const timer = setTimeout(() => {
      child.kill();
      resolve({ ok: false, content: `Commande arrêtée (timeout 60s).\nSTDOUT:\n${out}\nSTDERR:\n${err}` });
    }, 60000);
    child.stdout.on('data', (d) => (out += d.toString()));
    child.stderr.on('data', (d) => (err += d.toString()));
    child.on('error', (e) => {
      clearTimeout(timer);
      resolve({ ok: false, content: `Erreur d'exécution: ${e.message}` });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      const max = 8000;
      const trim = (s: string) => (s.length > max ? s.slice(0, max) + '\n... [tronqué]' : s);
      resolve({
        ok: code === 0,
        content: `Commande: ${command}\nExit code: ${code}\nSTDOUT:\n${trim(out) || '(vide)'}\nSTDERR:\n${trim(err) || '(vide)'}`
      });
    });
  });
}

export const TOOLS_DOC = `# Outils disponibles

Tu peux invoquer un outil en écrivant un bloc XML dans ta réponse. Tu DOIS utiliser exactement
un seul outil par message, puis ATTENDRE le résultat avant de continuer. Format strict:

<tool_name>
<param_name>valeur</param_name>
</tool_name>

## Outils de lecture (auto-approuvés en mode auto-read)

- read_file: lit un fichier du workspace.
  <read_file><path>src/foo.ts</path></read_file>

- list_dir: liste un dossier.
  <list_dir><path>src</path></list_dir>

- search_files: recherche regex dans le workspace.
  <search_files><query>TODO</query><include>**/*.ts</include></search_files>

- get_open_files: liste les fichiers actuellement ouverts dans VS Code.
  <get_open_files></get_open_files>

## Outils d'écriture (demandent approbation en mode auto-read et manual)

- write_file / create_file: crée ou remplace ENTIÈREMENT le contenu d'un fichier.
  <write_file>
  <path>src/new.ts</path>
  <content>
  // contenu complet du fichier
  </content>
  </write_file>

- replace_in_file: remplace un bloc EXACT par un autre. Le texte <search> doit apparaître
  une seule fois dans le fichier (inclus 3-5 lignes de contexte avant/après).
  <replace_in_file>
  <path>src/foo.ts</path>
  <search>
  // texte exact à remplacer
  </search>
  <replace>
  // nouveau texte
  </replace>
  </replace_in_file>

- delete_file: supprime un fichier (corbeille).
  <delete_file><path>tmp.txt</path></delete_file>

- run_command: exécute une commande shell dans le workspace (PowerShell sur Windows).
  <run_command><command>npm test</command></run_command>

## Fin de tâche

Quand la tâche est terminée, utilise:
<attempt_completion><result>résumé final pour l'utilisateur</result></attempt_completion>

## Règles strictes

1. UN SEUL outil par message. Ensuite tu reçois le résultat et tu décides du prochain.
2. Ne fabrique JAMAIS le contenu d'un fichier sans l'avoir lu.
3. Pour modifier un fichier existant, préfère replace_in_file à write_file.
4. Tous les chemins sont relatifs à la racine du workspace.
5. Ne mets aucun texte explicatif dans les paramètres XML, juste la valeur.
`;
