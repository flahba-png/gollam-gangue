# ════════════════════════════════════════════════════════════════════
#  SAUVEGARDE HEBDOMADAIRE GOLLAM — à lancer une fois par semaine
#  23 décembre 2026
#
#  TON MOT DE PASSE N'EST JAMAIS ÉCRIT SUR LE DISQUE. Il est demandé ici
#  dans une invite masquée, passé au script le temps de son exécution,
#  puis effacé de la mémoire. Il n'entre dans aucun fichier, aucun
#  historique de commandes, aucun dépôt.
#
#  POURQUOI PAS UN MOT DE PASSE ENREGISTRÉ : un mot de passe gardé dans
#  un fichier est un mot de passe qui finit par être commité, copié ou
#  sauvegardé en clair. Trente secondes de saisie par semaine valent
#  mieux que ça.
#
#  USAGE :  .\sauvegarde.ps1
# ════════════════════════════════════════════════════════════════════

Write-Host ""
Write-Host "=== SAUVEGARDE GOLLAM ===" -ForegroundColor Cyan
Write-Host ""

# ── Les clés publiques viennent du .env du projet ───────────────────
if (-not (Test-Path ".env")) {
  Write-Host "Fichier .env introuvable. Lance ce script depuis le dossier du projet." -ForegroundColor Red
  exit 1
}
Get-Content ".env" | ForEach-Object {
  if ($_ -match '^\s*([A-Z_]+)\s*=\s*(.+?)\s*$') {
    Set-Item -Path "env:$($Matches[1])" -Value $Matches[2]
  }
}

# ── Ton identifiant : demandé, pas enregistré ───────────────────────
$mail = Read-Host "Ton email Gollam"
if ([string]::IsNullOrWhiteSpace($mail)) { Write-Host "Annule." -ForegroundColor Yellow; exit 1 }

$secure = Read-Host "Ton mot de passe (il ne s'affiche pas)" -AsSecureString
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
  $env:GOLLAM_MAIL = $mail
  $env:GOLLAM_PASS = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)

  Write-Host ""
  node scripts/sauvegarde.mjs
  $code = $LASTEXITCODE
}
finally {
  # On efface, quoi qu'il arrive — y compris si le script plante.
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
  $env:GOLLAM_PASS = $null
  $env:GOLLAM_MAIL = $null
}

Write-Host ""
if ($code -eq 0) {
  Write-Host "Copie maintenant le dossier sauvegardes\ ailleurs qu'ici :" -ForegroundColor Green
  Write-Host "une cle USB, ou ton Google Drive. Une sauvegarde qui dort" -ForegroundColor Green
  Write-Host "sur le meme ordinateur que l'original n'en est pas une." -ForegroundColor Green
} else {
  Write-Host "La sauvegarde est INCOMPLETE. Lis les lignes ci-dessus." -ForegroundColor Red
}
exit $code
