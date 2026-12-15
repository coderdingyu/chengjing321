# NFR-DEF-02: reproducible defense checks; test data uses isolated in-memory databases.
param()
$ErrorActionPreference = 'Stop'
$projectDir = (Resolve-Path -LiteralPath (Split-Path -Parent $PSScriptRoot)).Path
$outputDir = Join-Path $projectDir 'eval\out'
New-Item -ItemType Directory -Path $outputDir -Force | Out-Null
$started = Get-Date
$sourceDir = Join-Path $projectDir 'frontend\src'
$before = @{}
Get-ChildItem -LiteralPath $sourceDir -File -Recurse | ForEach-Object { $before[$_.FullName] = (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash }
$savedProvider = $env:LLM_PROVIDER
$savedKey = $env:LLM_API_KEY

function Assert-ExitCode([string]$Step, [string]$Log, [int]$Code) {
    if ($Code -ne 0) {
        Get-Content -LiteralPath $Log -Tail 30
        throw ($Step + ' failed. See ' + $Log)
    }
    Write-Output ($Step + ' passed.')
}

function Invoke-NativeCheck([string]$Executable, [string[]]$Arguments, [string]$Log, [string]$Step) {
    $commandPath = (Get-Command $Executable -ErrorAction Stop).Source
    $previousPreference = $ErrorActionPreference
    try {
        # Windows PowerShell 5 treats ordinary Java stderr warnings as error records.
        # Native programs report success through their exit code; still fail missing commands above.
        $ErrorActionPreference = 'Continue'
        & $commandPath @Arguments *> $Log
        $nativeCode = $LASTEXITCODE
    } finally { $ErrorActionPreference = $previousPreference }
    Assert-ExitCode $Step $Log $nativeCode
}

try {
    $env:LLM_PROVIDER = 'mock'
    $env:LLM_API_KEY = ''
    Write-Output 'Checking backend workflows, ownership, model boundaries and data migration...'
    $backendLog = Join-Path $outputDir 'defense-backend.log'
    Push-Location -LiteralPath (Join-Path $projectDir 'backend')
    try {
        Invoke-NativeCheck '.\mvnw.cmd' @('-s','.mvn/settings.xml','test','-q') $backendLog 'Backend tests'
    } finally { Pop-Location }

    Write-Output 'Checking existing voice controls and interviewer configuration...'
    $nodeLog = Join-Path $outputDir 'defense-frontend-tests.log'
    Push-Location -LiteralPath $projectDir
    try {
        Invoke-NativeCheck 'node' @('--test','eval/frontend_live.test.mjs','eval/interviewer_profiles.test.mjs') $nodeLog 'Frontend logic tests'
    } finally { Pop-Location }

    Write-Output 'Checking the unchanged frontend can build...'
    $buildLog = Join-Path $outputDir 'defense-frontend-build.log'
    Push-Location -LiteralPath (Join-Path $projectDir 'frontend')
    try {
        Invoke-NativeCheck 'npm.cmd' @('run','build') $buildLog 'Frontend build'
    } finally { Pop-Location }

    $after = @(Get-ChildItem -LiteralPath $sourceDir -File -Recurse)
    if ($before.Count -ne $after.Count) { throw 'Frontend source file count changed during verification.' }
    foreach ($file in $after) {
        if (!$before.ContainsKey($file.FullName) -or $before[$file.FullName] -ne (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash) {
            throw ('Frontend source changed during verification: ' + $file.FullName)
        }
    }

    $counts = @{ tests = 0; failures = 0; errors = 0; skipped = 0 }
    $reports = @(Get-ChildItem -LiteralPath (Join-Path $projectDir 'backend\target\surefire-reports') -Filter 'TEST-*.xml' | Where-Object { $_.LastWriteTime -ge $started })
    if ($reports.Count -eq 0) { throw 'No fresh backend test reports were produced.' }
    foreach ($report in $reports) {
        [xml]$xml = Get-Content -LiteralPath $report.FullName -Raw
        foreach ($name in @('tests','failures','errors','skipped')) { $counts[$name] += [int]$xml.testsuite.GetAttribute($name) }
    }
    $summary = [ordered]@{
        checkedAt = (Get-Date).ToString('o')
        backend = $counts
        frontendLogic = 'passed'
        frontendBuild = 'passed'
        frontendSourceUnchanged = $true
        externalModelCalls = 'not part of this verification'
        microphoneAndLiveExperience = 'requires a separate manual check'
    }
    $summary | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath (Join-Path $outputDir 'defense-verification.json') -Encoding UTF8
    Write-Output ('Defense verification passed: ' + $counts.tests + ' backend tests. Summary: eval/out/defense-verification.json')
} finally {
    $env:LLM_PROVIDER = $savedProvider
    $env:LLM_API_KEY = $savedKey
}
