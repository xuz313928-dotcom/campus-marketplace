$ErrorActionPreference='Stop'
$runtimeRoot=Join-Path (Split-Path $PSScriptRoot -Parent) 'services/knowledge-runtime'
. (Join-Path $runtimeRoot 'runtime-common.ps1')
$token=Get-KnowledgeToken
$python=Join-Path $runtimeRoot '.venv/Scripts/python.exe'
$qdrant=Join-Path $runtimeRoot 'bin/qdrant-1.20.0/qdrant.exe'
if(-not(Test-Path -LiteralPath $python) -or -not(Test-Path -LiteralPath $qdrant)){throw 'Knowledge runtime is not installed. Run install-knowledge-runtime.ps1 first.'}
foreach($directory in @('logs','run')){New-Item -ItemType Directory -Path (Join-Path $runtimeRoot $directory) -Force | Out-Null}
$savedToken=$env:KNOWLEDGE_RUNTIME_TOKEN
$savedQdrantToken=$env:QDRANT__SERVICE__API_KEY
$savedOffline=$env:HF_HUB_OFFLINE
$savedTelemetry=$env:HF_HUB_DISABLE_TELEMETRY
$savedStorage=$env:QDRANT__STORAGE__STORAGE_PATH
$savedSnapshots=$env:QDRANT__STORAGE__SNAPSHOTS_PATH
$savedHttpsProxy=$env:HTTPS_PROXY
$savedNoProxy=$env:NO_PROXY
try{
    $env:KNOWLEDGE_RUNTIME_TOKEN=$token
    $env:QDRANT__SERVICE__API_KEY=$token
    # Python does not inherit the Windows user proxy; reuse it for public catalog image downloads only.
    if(-not $env:HTTPS_PROXY){
        $catalogUri=[uri]'https://images.unsplash.com'
        $catalogProxy=[System.Net.WebRequest]::DefaultWebProxy.GetProxy($catalogUri)
        if($catalogProxy -and $catalogProxy.Host -ne $catalogUri.Host -and -not $catalogProxy.UserInfo){$env:HTTPS_PROXY=$catalogProxy.AbsoluteUri}
    }
    $env:NO_PROXY=(@($savedNoProxy,'127.0.0.1','localhost','::1') | Where-Object {$_}) -join ','
    $env:HF_HUB_OFFLINE='1' 
    $env:HF_HUB_DISABLE_TELEMETRY='1'
    New-Item -ItemType Directory -Path $knowledgeDataRoot -Force | Out-Null
    $env:QDRANT__STORAGE__STORAGE_PATH=Join-Path $knowledgeDataRoot 'storage'
    $env:QDRANT__STORAGE__SNAPSHOTS_PATH=Join-Path $knowledgeDataRoot 'snapshots'
    $listener=Get-KnowledgeListener 6333
    if($listener){
        $owner=Get-CimInstance Win32_Process -Filter "ProcessId = $($listener.OwningProcess)"
        if(-not $owner.CommandLine.Contains((Join-Path $runtimeRoot 'qdrant.yaml'))){throw 'Port 6333 belongs to another process.'}
    }else{
        $null=Start-Process -FilePath $qdrant -ArgumentList @('--config-path',('"'+(Join-Path $runtimeRoot 'qdrant.yaml')+'"')) -WorkingDirectory $runtimeRoot -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $runtimeRoot 'logs/qdrant.stdout.log') -RedirectStandardError (Join-Path $runtimeRoot 'logs/qdrant.stderr.log')
    }
    $deadline=(Get-Date).AddSeconds(40);$ready=$false
    do{try{$null=Invoke-RestMethod -Uri 'http://127.0.0.1:6333/readyz' -Headers @{'api-key'=$token} -TimeoutSec 2;$ready=$true}catch{Start-Sleep -Milliseconds 500}}while(-not $ready -and (Get-Date) -lt $deadline)
    if(-not $ready){throw 'Native Qdrant did not become ready; inspect local runtime logs. No Local Mode fallback was started.'}
    $listener=Get-KnowledgeListener 8230
    if($listener){
        $owner=Get-CimInstance Win32_Process -Filter "ProcessId = $($listener.OwningProcess)"
        if(-not $owner.CommandLine.Contains($runtimeRoot)){throw 'Port 8230 belongs to another process.'}
    }else{
        $null=Start-Process -FilePath $python -ArgumentList @('-m','uvicorn','app:create_app','--factory','--app-dir',('"'+$runtimeRoot+'"'),'--host','127.0.0.1','--port','8230','--workers','1','--no-access-log') -WorkingDirectory $runtimeRoot -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $runtimeRoot 'logs/runtime.stdout.log') -RedirectStandardError (Join-Path $runtimeRoot 'logs/runtime.stderr.log')
    }
    Save-KnowledgeProcesses
    $deadline=(Get-Date).AddSeconds(90);$ready=$false
    do{try{$health=Invoke-RestMethod -Uri 'http://127.0.0.1:8230/health' -Headers @{'X-Knowledge-Token'=$token} -TimeoutSec 3;$ready=$health.ready;if(-not $ready){Start-Sleep -Milliseconds 500}}catch{Start-Sleep -Milliseconds 500}}while(-not $ready -and (Get-Date) -lt $deadline)
    Save-KnowledgeProcesses
    if(-not $ready){throw 'Knowledge runtime is unavailable; inspect local logs. No fabricated retrieval will be used.'}
    Write-Output "Knowledge ready: http://127.0.0.1:8230; Qdrant 127.0.0.1:6333; model=$($health.model); dimensions=$($health.dimensions); points=$($health.pointCount)"
}finally{
    $env:KNOWLEDGE_RUNTIME_TOKEN=$savedToken
    $env:QDRANT__SERVICE__API_KEY=$savedQdrantToken
    $env:HF_HUB_OFFLINE=$savedOffline
    $env:HF_HUB_DISABLE_TELEMETRY=$savedTelemetry
    $env:QDRANT__STORAGE__STORAGE_PATH=$savedStorage
    $env:QDRANT__STORAGE__SNAPSHOTS_PATH=$savedSnapshots
    $env:HTTPS_PROXY=$savedHttpsProxy
    $env:NO_PROXY=$savedNoProxy
}
