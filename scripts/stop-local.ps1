$ErrorActionPreference='Stop'
$projectDir=Split-Path -Parent $PSScriptRoot
$statePath=Join-Path $projectDir 'backend\data\local-server.json'
if(!(Test-Path -LiteralPath $statePath)){Write-Output 'No managed local process found.';return}
$state=Get-Content -LiteralPath $statePath -Raw -Encoding UTF8 | ConvertFrom-Json
$process=Get-CimInstance Win32_Process -Filter ('ProcessId = '+[int]$state.pid)
if($process){
    $expected=(Resolve-Path -LiteralPath (Join-Path $projectDir 'backend\target\interview-os-1.0.0.jar')).Path
    if($state.jar -ne $expected -or !$process.CommandLine.Contains($expected) -or $process.Name -ne 'java.exe'){throw 'Process identity does not match InterviewOS; refusing to stop it.'}
    $managedProcess = Get-Process -Id $process.ProcessId
    Stop-Process -Id $process.ProcessId
    if (!$managedProcess.WaitForExit(10000)) { throw 'Timed out waiting for InterviewOS to stop.' }
    Write-Output 'InterviewOS stopped.'
}
Remove-Item -LiteralPath $statePath -Force
