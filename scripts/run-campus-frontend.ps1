param([ValidateSet('mobile','admin','web')][string]$App='mobile',[string]$PnpmPath='E:\npm-global\pnpm.ps1')
$ErrorActionPreference='Stop'
$projectRoot=Split-Path -Parent $PSScriptRoot
if(-not(Test-Path -LiteralPath $PnpmPath)){throw 'pnpm not found. Supply -PnpmPath.'}
Set-Location -LiteralPath (Join-Path $projectRoot 'frontend')
if($App -eq 'mobile'){& $PnpmPath --filter '@campus/mobile' dev:h5}
elseif($App -eq 'web'){& $PnpmPath --filter '@campus/mobile' dev:web}
else {& $PnpmPath --filter '@campus/admin-vue' exec vite --host 127.0.0.1 --port 8210}
exit $LASTEXITCODE