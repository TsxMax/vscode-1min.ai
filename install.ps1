#!/usr/bin/env pwsh
# Installation/mise à jour en une commande de l'extension VS Code "1min.ai Chat"
$ErrorActionPreference = 'Stop'

Set-Location -Path $PSScriptRoot

Write-Host "==> Vérification de Node.js..." -ForegroundColor Cyan
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  throw "Node.js n'est pas installé. Téléchargez-le sur https://nodejs.org (>= 18)."
}
node --version

Write-Host "==> Localisation du CLI 'code'..." -ForegroundColor Cyan
function Resolve-CodeCli {
  $candidates = @(
    "$env:LOCALAPPDATA\Programs\Microsoft VS Code\bin\code.cmd",
    "$env:ProgramFiles\Microsoft VS Code\bin\code.cmd",
    "${env:ProgramFiles(x86)}\Microsoft VS Code\bin\code.cmd",
    "$env:LOCALAPPDATA\Programs\Microsoft VS Code Insiders\bin\code-insiders.cmd"
  )
  foreach ($c in $candidates) { if (Test-Path $c) { return $c } }
  $cmd = Get-Command code.cmd -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  $cmd = Get-Command code -ErrorAction SilentlyContinue
  if ($cmd -and $cmd.Source -like '*.cmd') { return $cmd.Source }
  return $null
}
$codeCli = Resolve-CodeCli
if (-not $codeCli) {
  throw "Le CLI 'code.cmd' est introuvable. Ouvrez VS Code, F1 -> 'Shell Command: Install code command in PATH', puis relancez ce script."
}
Write-Host "    code: $codeCli"

Write-Host "==> Installation des dépendances npm..." -ForegroundColor Cyan
npm install --no-audit --no-fund --silent

Write-Host "==> Compilation (esbuild)..." -ForegroundColor Cyan
npm run build --silent

Write-Host "==> Packaging VSIX..." -ForegroundColor Cyan
$vsix = Join-Path $PSScriptRoot 'oneminai-chat.vsix'
npx --yes @vscode/vsce package --no-dependencies --allow-missing-repository -o $vsix | Out-Null
if (-not (Test-Path $vsix)) { throw "Echec du packaging VSIX." }

Write-Host "==> Installation dans VS Code..." -ForegroundColor Cyan
& $codeCli --install-extension $vsix --force

Write-Host ""
Write-Host "OK - Extension installee." -ForegroundColor Green
Write-Host "1) Rechargez VS Code (Ctrl+Shift+P -> 'Reload Window')."
Write-Host "2) Cliquez sur l'icone 1min.ai dans la barre d'activite."
Write-Host "3) F1 -> '1min.ai: Definir la cle API' et collez votre cle."
