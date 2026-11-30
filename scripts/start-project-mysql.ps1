param(
    [string]$MySqlHome = 'E:\mysql\mysql-9.4.0-winx64',
    [string]$RuntimePath = 'E:\mysql\campus-marketplace-runtime',
    [int]$Port = 3307
)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path $PSScriptRoot -Parent
$localConfig = Join-Path $projectRoot 'backend\.runtime\mysql'
$dataPath = Join-Path $RuntimePath 'data'
$credentialPath = Join-Path $localConfig 'credentials.json'
$mysql = Join-Path $MySqlHome 'bin\mysql.exe'
$mysqld = Join-Path $MySqlHome 'bin\mysqld.exe'
if (-not (Test-Path -LiteralPath $mysqld)) { throw "MySQL server not found: $mysqld" }
if ((Test-Path -LiteralPath $dataPath) -and -not (Test-Path -LiteralPath $credentialPath)) {
    throw 'Existing data directory has no project credentials. Refusing to initialize or overwrite it.'
}
function Write-AtomicText([string]$Path, [string]$Content) {
    [IO.File]::WriteAllText($Path + '.tmp', $Content, [Text.UTF8Encoding]::new($false))
    if ((Get-Content -LiteralPath ($Path + '.tmp') -Raw) -ne $Content) { throw 'Atomic content validation failed' }
    Move-Item -LiteralPath ($Path + '.tmp') -Destination $Path -Force
}
$null = New-Item -ItemType Directory -Path $RuntimePath,$localConfig -Force
if (Test-Path -LiteralPath $credentialPath) {
    $credentials = Get-Content -LiteralPath $credentialPath -Raw | ConvertFrom-Json
} else {
    $credentials = [pscustomobject]@{
        rootPassword = 'Campus!' + [Guid]::NewGuid().ToString('N') + [Guid]::NewGuid().ToString('N')
        appPassword = 'Campus!' + [Guid]::NewGuid().ToString('N')
        initialized = $false
        port = $Port
        runtimePath = $RuntimePath
    }
    $serialized = $credentials | ConvertTo-Json
    $null = $serialized | ConvertFrom-Json
    Write-AtomicText $credentialPath $serialized
}
if ($credentials.port -ne $Port -or $credentials.runtimePath -ne $RuntimePath) {
    throw 'Requested instance differs from saved project configuration.'
}
$iniPath = Join-Path $RuntimePath 'my.ini'
$logPath = Join-Path $RuntimePath 'mysql-error.log'
$config = @"
[mysqld]
basedir=$($MySqlHome.Replace('\','/'))
datadir=$($dataPath.Replace('\','/'))
port=$Port
bind-address=127.0.0.1
mysqlx=0
character-set-server=utf8mb4
collation-server=utf8mb4_0900_ai_ci
default-time-zone=+08:00
max_connections=60
innodb_buffer_pool_size=134217728
log-error=$($logPath.Replace('\','/'))
pid-file=$($RuntimePath.Replace('\','/'))/mysqld.pid
"@
Write-AtomicText $iniPath $config
if (-not (Test-Path -LiteralPath $dataPath)) {
    $init = Start-Process -FilePath $mysqld -ArgumentList @('--defaults-file="' + $iniPath + '"','--initialize') -WindowStyle Hidden -PassThru -Wait
    if ($init.ExitCode -ne 0) { throw "MySQL initialization failed. Inspect $logPath locally; it may contain the temporary password." }
}
$listener = Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue | Select-Object -First 1
if ($listener) {
    $owner = Get-CimInstance Win32_Process -Filter "ProcessId = $($listener.OwningProcess)"
    if ($owner.Name -ne 'mysqld.exe' -or -not $owner.CommandLine.Contains($iniPath)) {
        throw 'Requested port belongs to another process. Refusing to connect to it.'
    }
} else {
    $server = Start-Process -FilePath $mysqld -ArgumentList ('--defaults-file="' + $iniPath + '"') -WindowStyle Hidden -PassThru
    $deadline = (Get-Date).AddSeconds(40)
    do {
        Start-Sleep -Milliseconds 500
        $listener = Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($server.HasExited) { throw "Project MySQL exited; inspect $logPath" }
    } while (-not $listener -and (Get-Date) -lt $deadline)
    if (-not $listener) { throw 'Project MySQL startup timed out.' }
}
$savedPassword = $env:MYSQL_PWD
try {
    if (-not $credentials.initialized) {
        $matches = Select-String -LiteralPath $logPath -Pattern 'temporary password is generated for root@localhost: (.+)$'
        if (-not $matches) { throw 'No initial MySQL password found; refusing to reset existing credentials.' }
        $env:MYSQL_PWD = $matches[-1].Matches[0].Groups[1].Value.Trim()
        $sql = "ALTER USER 'root'@'localhost' IDENTIFIED BY '$($credentials.rootPassword)'; CREATE DATABASE IF NOT EXISTS campus_marketplace CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci; CREATE USER IF NOT EXISTS 'campus_app'@'localhost' IDENTIFIED BY '$($credentials.appPassword)'; GRANT ALL PRIVILEGES ON campus_marketplace.* TO 'campus_app'@'localhost';"
        $sql | & $mysql --protocol=TCP -h 127.0.0.1 -P $Port -u root --connect-expired-password --batch
        if ($LASTEXITCODE -ne 0) { throw 'Project database bootstrap failed; credentials were not printed.' }
        $credentials.initialized = $true
        Write-AtomicText $credentialPath ($credentials | ConvertTo-Json)
    }
    $env:MYSQL_PWD = $credentials.appPassword
    & $mysql --protocol=TCP -h 127.0.0.1 -P $Port -u campus_app --batch --skip-column-names --execute='SELECT VERSION(), DATABASE();' campus_marketplace
    if ($LASTEXITCODE -ne 0) { throw 'Project database login verification failed.' }
} finally {
    $env:MYSQL_PWD = $savedPassword
}
$properties = @"
spring.datasource.url=jdbc:mysql://127.0.0.1:$Port/campus_marketplace?useUnicode=true&characterEncoding=UTF-8&serverTimezone=Asia/Shanghai&allowPublicKeyRetrieval=true&useSSL=false
spring.datasource.username=campus_app
spring.datasource.password=$($credentials.appPassword)
"@
Write-AtomicText (Join-Path $localConfig 'application-local.properties') $properties
Write-Output "Project MySQL ready on 127.0.0.1:$Port; existing MySQL and PostgreSQL databases were preserved."
