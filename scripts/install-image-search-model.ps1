$ErrorActionPreference='Stop'
$projectRoot=Split-Path $PSScriptRoot -Parent
$runtimeRoot=Join-Path $projectRoot 'services/knowledge-runtime'
$python=Join-Path $runtimeRoot '.venv/Scripts/python.exe'
if(-not(Test-Path -LiteralPath $python)){throw 'Install the existing knowledge runtime first.'}
$savedProxy=$env:HTTPS_PROXY
try{
    if(-not $env:HTTPS_PROXY){
        $uri=[uri]'https://huggingface.co'
        $proxy=[System.Net.WebRequest]::DefaultWebProxy.GetProxy($uri)
        if($proxy -and $proxy.Host -ne $uri.Host -and -not $proxy.UserInfo){$env:HTTPS_PROXY=$proxy.AbsoluteUri}
    }
    & $python (Join-Path $runtimeRoot 'download_image_model.py')
    if($LASTEXITCODE -ne 0){throw 'Image model installation failed; existing model files were preserved.'}
}finally{$env:HTTPS_PROXY=$savedProxy}
