param([Parameter(Mandatory=$true)][string]$Backup)
$ErrorActionPreference='Stop'
$projectDir=(Resolve-Path -LiteralPath (Split-Path -Parent $PSScriptRoot)).Path
$backendPath=(Resolve-Path -LiteralPath (Join-Path $projectDir 'backend')).Path
if(Get-NetTCPConnection -State Listen -LocalPort 8080 -ErrorAction SilentlyContinue){throw 'Stop InterviewOS before restoring.'}
$backupPath=(Resolve-Path -LiteralPath $Backup).Path
$stamp=Get-Date -Format 'yyyyMMdd-HHmmss'
$stagePath=Join-Path $backendPath ('restore-'+$stamp)
New-Item -ItemType Directory -Path $stagePath | Out-Null
Expand-Archive -LiteralPath $backupPath -DestinationPath $stagePath
$restoredData=(Resolve-Path -LiteralPath (Join-Path $stagePath 'data')).Path
if(!$restoredData.StartsWith($backendPath+[IO.Path]::DirectorySeparatorChar) -or !(Test-Path -LiteralPath (Join-Path $restoredData 'interviewos.mv.db'))){throw 'Archive is not an InterviewOS backup.'}
$currentData=Join-Path $backendPath 'data'
if(Test-Path -LiteralPath $currentData){
    $resolvedData=(Resolve-Path -LiteralPath $currentData).Path
    $preserved=Join-Path $backendPath ('data-before-restore-'+$stamp)
    if(!$resolvedData.StartsWith($backendPath+[IO.Path]::DirectorySeparatorChar) -or !$preserved.StartsWith($backendPath+[IO.Path]::DirectorySeparatorChar)){throw 'Unsafe restore paths.'}
    Move-Item -LiteralPath $resolvedData -Destination $preserved
}
Move-Item -LiteralPath $restoredData -Destination $currentData
Write-Output 'Backup restored. Previous data was preserved beside the new data folder. Start InterviewOS to validate.'
