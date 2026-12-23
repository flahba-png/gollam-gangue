# ════════════════════════════════════════════════════════════════════
#  LE RAPPEL DU DIMANCHE — il n'exécute RIEN, il rappelle.
#  23 décembre 2026
#
#  POURQUOI SÉPARER LE RAPPEL DE LA SAUVEGARDE. Pour qu'un ordinateur
#  lance la sauvegarde tout seul, il faudrait que le mot de passe soit
#  enregistré sur le disque. Un mot de passe enregistré finit toujours
#  par être commité, copié ou sauvegardé en clair.
#
#  Ce fichier ne contient donc aucun identifiant, ne se connecte à rien
#  et ne lit aucune donnée. Il affiche une fenêtre. Le patron décide.
# ════════════════════════════════════════════════════════════════════

Add-Type -AssemblyName System.Windows.Forms

$projet = "$env:USERPROFILE\OneDrive\Desktop\gangue-platform"
$dossier = Join-Path $projet "sauvegardes"

# On regarde la DERNIÈRE sauvegarde pour que le rappel dise la vérité :
# « il y a 3 jours » ne se traite pas comme « jamais ».
$depuis = "jamais encore"
if (Test-Path $dossier) {
  $derniere = Get-ChildItem $dossier -Directory | Sort-Object Name -Descending | Select-Object -First 1
  if ($derniere) {
    $jours = [int]((Get-Date) - [datetime]$derniere.Name).TotalDays
    if ($jours -eq 0)      { $depuis = "aujourd'hui" }
    elseif ($jours -eq 1)  { $depuis = "hier" }
    else                   { $depuis = "il y a $jours jours ($($derniere.Name))" }
  }
}

$texte = @"
SAUVEGARDE GOLLAM

Derniere sauvegarde : $depuis

Supabase gratuit ne garde AUCUNE copie de ta base.
Si elle est perdue, il n'y a rien a restaurer.

Pour la lancer (30 secondes) :

  1. Ouvre PowerShell
  2. cd "$projet"
  3. .\sauvegarde.ps1

Puis copie le dossier sauvegardes\ sur une cle USB
ou ton Google Drive. Une copie qui reste sur le meme
ordinateur que l'original n'en est pas une.
"@

[System.Windows.Forms.MessageBox]::Show(
  $texte, "Rappel du dimanche - Gollam",
  [System.Windows.Forms.MessageBoxButtons]::OK,
  [System.Windows.Forms.MessageBoxIcon]::Information) | Out-Null
