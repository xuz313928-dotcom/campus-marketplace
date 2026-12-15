$ErrorActionPreference='Stop'
$runtimeRoot=Join-Path (Split-Path $PSScriptRoot -Parent) 'services/knowledge-runtime'
. (Join-Path $runtimeRoot 'runtime-common.ps1')
$recordPath=Join-Path $runtimeRoot 'run/processes.json'
if(-not(Test-Path -LiteralPath $recordPath)){Write-Output 'No managed knowledge processes recorded.';exit 0}
$records=@([IO.File]::ReadAllText($recordPath) | ConvertFrom-Json)
foreach($record in ($records | Sort-Object port -Descending)){
    $process=Get-Process -Id $record.pid -ErrorAction SilentlyContinue
    if(-not $process){continue}
    $owner=Get-CimInstance Win32_Process -Filter "ProcessId = $($record.pid)"
    # PowerShell 7.5 converts ISO dates to DateTime when reading JSON. Compare full UTC precision.
    $startedUtc=if($record.startedUtc -is [datetime]){$record.startedUtc.ToUniversalTime().ToString('o')}else{$record.startedUtc}
    if($owner.ExecutablePath -ne $record.executable -or $process.StartTime.ToUniversalTime().ToString('o') -ne $startedUtc -or -not $owner.CommandLine.Contains($runtimeRoot)){throw 'Recorded process identity changed; refusing to stop it.'}
    Stop-Process -Id $record.pid
}
Write-KnowledgeAtomicText $recordPath '[]'
Write-Output 'Managed knowledge services stopped; all model and vector data preserved.'
