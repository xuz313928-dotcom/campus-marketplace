param([string]$PythonPath='D:\ooooo\python.exe',[string]$UvPath=(Join-Path $env:USERPROFILE '.local/bin/uv.exe'))
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
$runtimeRoot=Join-Path (Split-Path $PSScriptRoot -Parent) 'services/knowledge-runtime'
. (Join-Path $runtimeRoot 'runtime-common.ps1')
if(-not(Test-Path -LiteralPath $PythonPath)){throw 'Python executable not found; supply -PythonPath.'}
if(-not(Test-Path -LiteralPath $UvPath)){throw 'uv executable not found; supply -UvPath.'}
foreach($directory in @('downloads','bin','models','data','logs','run')){New-Item -ItemType Directory -Path (Join-Path $runtimeRoot $directory) -Force | Out-Null}
$version='1.20.0'
$archive=Join-Path $runtimeRoot 'downloads/qdrant-1.20.0-windows.zip'
$expected='6d13553584fd0411f00637519e293331ff0aa1fb79bd9e30db45839bb75de2be'
if(-not(Test-Path -LiteralPath $archive) -or (Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant() -ne $expected){
    Invoke-WebRequest -UseBasicParsing -Uri "https://github.com/qdrant/qdrant/releases/download/v$version/qdrant-x86_64-pc-windows-msvc.zip" -OutFile ($archive+'.tmp')
    if((Get-FileHash -LiteralPath ($archive+'.tmp') -Algorithm SHA256).Hash.ToLowerInvariant() -ne $expected){throw 'Qdrant official binary SHA256 verification failed.'}
    Move-Item -LiteralPath ($archive+'.tmp') -Destination $archive -Force
}
$binaryDirectory=Join-Path $runtimeRoot 'bin/qdrant-1.20.0'
$binary=Join-Path $binaryDirectory 'qdrant.exe'
if(-not(Test-Path -LiteralPath $binary)){
    Expand-Archive -LiteralPath $archive -DestinationPath $binaryDirectory -Force
    if(-not(Test-Path -LiteralPath $binary)){throw 'Official archive did not contain qdrant.exe at the expected path.'}
}
$venv=Join-Path $runtimeRoot '.venv'
$python=Join-Path $venv 'Scripts/python.exe'
if(-not(Test-Path -LiteralPath $python)){& $UvPath venv --python $PythonPath $venv; if($LASTEXITCODE -ne 0){throw 'Isolated Python environment creation failed.'}}
$requirements=Join-Path $runtimeRoot 'requirements-windows.lock'
if(-not(Test-Path -LiteralPath $requirements)){$requirements=Join-Path $runtimeRoot 'requirements-dev.txt'}
& $UvPath pip install --python $python --link-mode copy -r $requirements
if($LASTEXITCODE -ne 0){throw 'Knowledge dependency installation failed.'}
& $python (Join-Path $runtimeRoot 'download_model.py')
if($LASTEXITCODE -ne 0){throw 'Pinned offline model installation failed.'}
$null=Get-KnowledgeToken -Create
Write-Output 'Knowledge runtime installed. Official binary verified; pinned Chinese model ready; token stored without printing.'
