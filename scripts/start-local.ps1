# FR-DEPLOY-01: reuse only a healthy server managed by this project.
param([switch]$Build, [switch]$ReuseRunning)
$ErrorActionPreference = 'Stop'
$projectDir = Split-Path -Parent $PSScriptRoot
$backendDir = Join-Path $projectDir 'backend'
$jarPath = Join-Path $backendDir 'target\interview-os-1.0.0.jar'
$stateDir = Join-Path $backendDir 'data'
$secretDir = Join-Path $env:LOCALAPPDATA 'InterviewOS\secrets'
$listeners = @(Get-NetTCPConnection -State Listen -LocalPort 8080 -ErrorAction SilentlyContinue)
if ($listeners.Count -gt 0) {
    $statePath = Join-Path $stateDir 'local-server.json'
    if ($ReuseRunning -and !$Build -and (Test-Path -LiteralPath $statePath)) {
        $state = Get-Content -LiteralPath $statePath -Raw -Encoding UTF8 | ConvertFrom-Json
        $running = Get-CimInstance Win32_Process -Filter ('ProcessId = ' + [int]$state.pid)
        if ($running -and $running.Name -eq 'java.exe' -and $state.jar -eq $jarPath -and $running.CommandLine.Contains($jarPath) -and ($listeners.OwningProcess -contains [int]$state.pid)) {
            try {
                $health = Invoke-RestMethod -Uri 'http://127.0.0.1:8080/actuator/health' -TimeoutSec 3
                if ($health.status -eq 'UP') {
                    Write-Output 'InterviewOS is already ready: http://127.0.0.1:8080'
                    return
                }
            } catch {}
            throw 'InterviewOS is still starting or unhealthy. Retry shortly, or use the restart script. See backend/data/local-server.log.'
        }
    }
    throw 'Port 8080 is occupied. This launcher will not stop an unrelated process. Stop the existing service first.'
}
if ($Build -or !(Test-Path -LiteralPath $jarPath)) {
    Push-Location -LiteralPath (Join-Path $projectDir 'frontend')
    try { & npm.cmd ci; if($LASTEXITCODE -ne 0){throw 'Frontend dependencies failed'}; & npm.cmd run build; if($LASTEXITCODE -ne 0){throw 'Frontend build failed'} } finally { Pop-Location }
    Push-Location -LiteralPath $backendDir
    try { & '.\mvnw.cmd' '-s' '.mvn/settings.xml' 'package'; if($LASTEXITCODE -ne 0){throw 'Backend checks or build failed'} } finally { Pop-Location }
}
New-Item -ItemType Directory -Force -Path $secretDir,$stateDir | Out-Null
$jwtPath = Join-Path $secretDir 'jwt-secret.xml'
if(!(Test-Path -LiteralPath $jwtPath)){
    $random = New-Object byte[] 48
    $generator = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    $generator.GetBytes($random)
    $generator.Dispose()
    $credential = [System.Management.Automation.PSCredential]::new('jwt',(ConvertTo-SecureString ([Convert]::ToBase64String($random)) -AsPlainText -Force))
    $credential | Export-Clixml -LiteralPath $jwtPath
}
$vaultPath = Join-Path $secretDir 'model-vault.xml'
if(!(Test-Path -LiteralPath $vaultPath)){
    $vaultBytes = New-Object byte[] 48
    $vaultGenerator = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    $vaultGenerator.GetBytes($vaultBytes)
    $vaultGenerator.Dispose()
    $vaultCredential = [System.Management.Automation.PSCredential]::new('model-vault',(ConvertTo-SecureString ([Convert]::ToBase64String($vaultBytes)) -AsPlainText -Force))
    $vaultCredential | Export-Clixml -LiteralPath $vaultPath
    $vaultCredential = $null
}
$savedEnv = @{}
$names = @('JWT_SECRET','MODEL_VAULT_KEY','LLM_API_KEY','SPRING_PROFILES_ACTIVE','SERVER_ADDRESS','PUBLIC_URL','LLM_PROVIDER','LLM_BASE_URL','LLM_MODEL')
foreach($name in $names){$savedEnv[$name]=[Environment]::GetEnvironmentVariable($name,'Process')}
try {
    $env:JWT_SECRET = (Import-Clixml -LiteralPath $jwtPath).GetNetworkCredential().Password
    $env:MODEL_VAULT_KEY = (Import-Clixml -LiteralPath $vaultPath).GetNetworkCredential().Password
    $env:SPRING_PROFILES_ACTIVE = 'local'
    $env:SERVER_ADDRESS = '127.0.0.1'
    $env:PUBLIC_URL = 'http://127.0.0.1:8080'
    $env:LLM_PROVIDER = 'stepfun'
    $env:LLM_BASE_URL = 'https://api.stepfun.com/v1'
    $env:LLM_MODEL = 'step-5-preview'
    $keyPath = Join-Path $secretDir 'stepfun-key.xml'
    if(!$env:LLM_API_KEY -and (Test-Path -LiteralPath $keyPath)){$env:LLM_API_KEY=(Import-Clixml -LiteralPath $keyPath).GetNetworkCredential().Password}
    $process = Start-Process -FilePath (Get-Command java).Source -ArgumentList @('-jar',('"'+$jarPath+'"')) -WorkingDirectory $backendDir -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $stateDir 'local-server.log') -RedirectStandardError (Join-Path $stateDir 'local-server-error.log')
    @{pid=$process.Id;jar=$jarPath;startedAt=(Get-Date).ToString('o')} | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $stateDir 'local-server.json') -Encoding UTF8
    Write-Output 'InterviewOS is starting. Checking readiness...'
    $ready=$false
    for($attempt=0;$attempt -lt 45;$attempt++){
        $process.Refresh()
        if($process.HasExited){throw 'The server stopped during startup. See backend/data/local-server-error.log and local-server.log.'}
        try{$response=Invoke-WebRequest -Uri 'http://127.0.0.1:8080/actuator/health' -UseBasicParsing -TimeoutSec 2;if($response.StatusCode -eq 200){$ready=$true;break}}catch{}
        Start-Sleep -Milliseconds 800
    }
    if(!$ready){throw 'Readiness check timed out. See backend/data/local-server.log.'}
    Write-Output 'InterviewOS is ready: http://127.0.0.1:8080'
} finally {foreach($name in $names){[Environment]::SetEnvironmentVariable($name,$savedEnv[$name],'Process')};$credential=$null}
