$ErrorActionPreference = 'Stop'
$knowledgeRoot = $PSScriptRoot
$knowledgeProjectRoot = Split-Path (Split-Path $knowledgeRoot -Parent) -Parent
$knowledgeEnvPath = Join-Path $knowledgeProjectRoot 'backend/.env'
$pathHasher = [Security.Cryptography.SHA256]::Create()
try { $projectKey = [BitConverter]::ToString($pathHasher.ComputeHash([Text.Encoding]::UTF8.GetBytes($knowledgeProjectRoot.ToLowerInvariant()))).Replace('-','').Substring(0,12).ToLowerInvariant() }
finally { $pathHasher.Dispose() }
# Qdrant's native Windows payload-index paths must not exceed Win32 path limits.
$knowledgeDataRoot = Join-Path ([IO.Path]::GetPathRoot($knowledgeProjectRoot)) ('campus-marketplace-runtime/qdrant-' + $projectKey)

function Write-KnowledgeAtomicText([string]$Path, [string]$Content) {
    $temporary = $Path + '.tmp'
    [IO.File]::WriteAllText($temporary, $Content, [Text.UTF8Encoding]::new($false))
    if ([IO.File]::ReadAllText($temporary) -cne $Content) { throw 'Atomic file verification failed.' }
    Move-Item -LiteralPath $temporary -Destination $Path -Force
}

function Get-KnowledgeToken([switch]$Create) {
    if (-not (Test-Path -LiteralPath $knowledgeEnvPath)) { throw 'Project backend/.env not found; refusing to replace project configuration.' }
    $content = [IO.File]::ReadAllText($knowledgeEnvPath)
    $entries = [regex]::Matches($content, '(?m)^KNOWLEDGE_RUNTIME_TOKEN=([^\r\n]*)\r?$')
    if ($entries.Count -gt 1) { throw 'Duplicate runtime token entries; resolve the duplicate locally.' }
    if ($entries.Count -eq 1 -and $entries[0].Groups[1].Value -match '^[A-Za-z0-9_-]{32,}$') { return $entries[0].Groups[1].Value }
    if (-not $Create) { throw 'Knowledge runtime token is not configured. Run install-knowledge-runtime.ps1.' }
    $bytes = New-Object byte[] 32
    $generator = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $generator.GetBytes($bytes) } finally { $generator.Dispose() }
    $newToken = [BitConverter]::ToString($bytes).Replace('-','').ToLowerInvariant()
    if ($entries.Count -eq 1) { $content = [regex]::Replace($content, '(?m)^KNOWLEDGE_RUNTIME_TOKEN=[^\r\n]*\r?$', 'KNOWLEDGE_RUNTIME_TOKEN=' + $newToken) }
    else { $content = $content.TrimEnd("`r","`n") + "`r`nKNOWLEDGE_RUNTIME_TOKEN=$newToken`r`n" }
    Write-KnowledgeAtomicText $knowledgeEnvPath $content
    return $newToken
}

function Get-KnowledgeListener([int]$Port) {
    return Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue | Select-Object -First 1
}

function Save-KnowledgeProcesses {
    $records = @()
    foreach ($port in @(6333,8230)) {
        $listener = Get-KnowledgeListener $port
        if (-not $listener) { continue }
        $process = Get-CimInstance Win32_Process -Filter "ProcessId = $($listener.OwningProcess)"
        $scope = if ($port -eq 6333) { Join-Path $knowledgeRoot 'qdrant.yaml' } else { $knowledgeRoot }
        if (-not $process.CommandLine -or -not $process.CommandLine.Contains($scope)) { throw "Port $port is not owned by this knowledge runtime." }
        $managed = Get-Process -Id $listener.OwningProcess
        $records += [pscustomobject]@{ port=$port; pid=$managed.Id; executable=$process.ExecutablePath; startedUtc=$managed.StartTime.ToUniversalTime().ToString('o') }
    }
    $json = ConvertTo-Json -InputObject @($records) -Depth 4
    $null = $json | ConvertFrom-Json
    Write-KnowledgeAtomicText (Join-Path $knowledgeRoot 'run/processes.json') $json
}
