param(
 [Parameter(Mandatory=$true)][string]$InputPath,
 [Parameter(Mandatory=$true)][string]$OutputPath,
 [string]$PythonPath='C:\Users\徐正义\.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe',
 [switch]$Scenario
)
$ErrorActionPreference='Stop'
$arguments=@((Join-Path $PSScriptRoot 'evaluate-algorithms.py'),'--input',$InputPath)
if($Scenario){$arguments+='--scenario'}
$report=& $PythonPath @arguments
if($LASTEXITCODE -ne 0){throw 'Evaluation rejected the dataset; no report was replaced'}
$parsed=($report -join [Environment]::NewLine)|ConvertFrom-Json
if(-not $parsed.datasetType){throw 'Invalid evaluation output'}
$target=[IO.Path]::GetFullPath($OutputPath)
if(-not(Test-Path -LiteralPath (Split-Path -Parent $target))){throw 'Output parent must exist'}
$report|Set-Content -LiteralPath ($target+'.tmp') -Encoding utf8
[void](Get-Content -LiteralPath ($target+'.tmp') -Raw|ConvertFrom-Json)
Move-Item -LiteralPath ($target+'.tmp') -Destination $target -Force
Write-Output 'Evaluation report saved; absent comparisons remain explicitly unavailable.'
