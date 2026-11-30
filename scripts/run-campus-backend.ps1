param([string]$JavaHome='E:\jdk-21',[string]$MavenPath='E:\maven\apache-maven-3.9.9\bin\mvn.cmd',[switch]$SkipKnowledgeRuntime)
$ErrorActionPreference='Stop'
$projectRoot=Split-Path -Parent $PSScriptRoot
if(-not $SkipKnowledgeRuntime -and (Test-Path -LiteralPath (Join-Path $projectRoot 'services/knowledge-runtime/.venv/Scripts/python.exe'))){
    try { & (Join-Path $PSScriptRoot 'start-knowledge-runtime.ps1') }
    catch { Write-Warning 'Knowledge runtime could not start. Business backend will continue; knowledge retrieval reports unavailable.' }
}
if(-not(Test-Path -LiteralPath (Join-Path $JavaHome 'bin/java.exe'))){throw 'Java 21 not found. Supply -JavaHome.'}
if(-not(Test-Path -LiteralPath $MavenPath)){throw 'Maven not found. Supply -MavenPath.'}
$env:JAVA_HOME=$JavaHome
$env:Path=(Join-Path $JavaHome 'bin')+';'+$env:Path
Set-Location -LiteralPath (Join-Path $projectRoot 'backend')
& $MavenPath spring-boot:run '-Dspring-boot.run.profiles=dev,mysql' '-Dspring-boot.run.jvmArguments=-Dspring.devtools.restart.enabled=false' '-Dmaven.test.skip=true'
exit $LASTEXITCODE
