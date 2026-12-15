param([switch]$ConfigureModel, [switch]$Build)
$ErrorActionPreference = 'Stop'
$projectDir = Split-Path -Parent $PSScriptRoot
$backendDir = Join-Path $projectDir 'backend'
$stepSecretPath = Join-Path $env:LOCALAPPDATA 'InterviewOS\secrets\stepfun-key.xml'
if (Get-NetTCPConnection -State Listen -LocalPort 8080 -ErrorAction SilentlyContinue) {
    throw 'Port 8080 is already in use. Stop the previous backend before starting a new one.'
}
Push-Location -LiteralPath $backendDir
$previousModelKey = $env:LLM_API_KEY
$previousVaultKey = $env:MODEL_VAULT_KEY
$previousJwtSecret = $env:JWT_SECRET
try {
    $localSecretDir = Join-Path $env:LOCALAPPDATA 'InterviewOS\secrets'
    $localVaultPath = Join-Path $localSecretDir 'model-vault.xml'
    $localJwtPath = Join-Path $localSecretDir 'jwt-secret.xml'
    if(!$env:MODEL_VAULT_KEY -and (Test-Path -LiteralPath $localVaultPath)){$env:MODEL_VAULT_KEY=(Import-Clixml -LiteralPath $localVaultPath).GetNetworkCredential().Password}
    if(!$env:JWT_SECRET -and (Test-Path -LiteralPath $localJwtPath)){$env:JWT_SECRET=(Import-Clixml -LiteralPath $localJwtPath).GetNetworkCredential().Password}
    if ($Build -or !(Test-Path -LiteralPath 'target/interview-os-1.0.0.jar')) {
        & '.\mvnw.cmd' '-s' '.mvn/settings.xml' '-DskipTests' 'package'
        if ($LASTEXITCODE -ne 0) { throw 'Backend build failed.' }
    }
    if ($ConfigureModel) {
        $secureKey = Read-Host 'Enter your StepFun API key (hidden; encrypted for this Windows user)' -AsSecureString
        $stepCredential = [System.Management.Automation.PSCredential]::new('stepfun', $secureKey)
        if ([string]::IsNullOrWhiteSpace($stepCredential.GetNetworkCredential().Password)) { throw 'API key is empty.' }
        New-Item -ItemType Directory -Path (Split-Path -Parent $stepSecretPath) -Force | Out-Null
        $stepCredential | Export-Clixml -LiteralPath $stepSecretPath
        $env:LLM_API_KEY = $stepCredential.GetNetworkCredential().Password
        $env:LLM_PROVIDER = 'stepfun'
        $env:LLM_BASE_URL = 'https://api.stepfun.com/v1'
        $env:LLM_MODEL = 'step-5-preview'
    }
    if ([string]::IsNullOrWhiteSpace($env:LLM_PROVIDER)) { $env:LLM_PROVIDER = 'stepfun' }
    if ($env:LLM_PROVIDER -eq 'stepfun') {
        if ([string]::IsNullOrWhiteSpace($env:LLM_BASE_URL)) { $env:LLM_BASE_URL = 'https://api.stepfun.com/v1' }
        if ([string]::IsNullOrWhiteSpace($env:LLM_MODEL)) { $env:LLM_MODEL = 'step-5-preview' }
        # Never send the stored StepFun key to a custom endpoint or another provider.
        if ([string]::IsNullOrWhiteSpace($env:LLM_API_KEY) -and
            $env:LLM_BASE_URL.TrimEnd('/') -eq 'https://api.stepfun.com/v1' -and
            (Test-Path -LiteralPath $stepSecretPath)) {
            try { $env:LLM_API_KEY = (Import-Clixml -LiteralPath $stepSecretPath).GetNetworkCredential().Password }
            catch { throw 'Unable to decrypt the saved key. Run with -ConfigureModel under the current Windows user.' }
        }
    }
    & java '-jar' 'target/interview-os-1.0.0.jar'
    if ($LASTEXITCODE -ne 0) { throw 'Backend exited with an error.' }
} finally {
    $env:LLM_API_KEY = $previousModelKey
    $env:MODEL_VAULT_KEY = $previousVaultKey
    $env:JWT_SECRET = $previousJwtSecret
    $stepCredential = $null
    $secureKey = $null
    Pop-Location
}
