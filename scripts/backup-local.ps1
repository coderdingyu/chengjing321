param([string]$Destination)
$ErrorActionPreference='Stop'
$projectDir=Split-Path -Parent $PSScriptRoot
if(Get-NetTCPConnection -State Listen -LocalPort 8080 -ErrorAction SilentlyContinue){throw 'Stop InterviewOS before taking a consistent local database backup.'}
$dataPath=(Resolve-Path -LiteralPath (Join-Path $projectDir 'backend\data')).Path
if(!$Destination){$Destination=Join-Path $env:LOCALAPPDATA 'InterviewOS\backups'}
New-Item -ItemType Directory -Force -Path $Destination | Out-Null
$archive=Join-Path $Destination ('interviewos-'+(Get-Date -Format 'yyyyMMdd-HHmmss')+'.zip')
Compress-Archive -LiteralPath $dataPath -DestinationPath $archive
Write-Output ('Backup created: '+$archive)
Write-Output 'Contains personal data. Store securely; delete expired backups according to your retention policy.'
