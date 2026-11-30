$pgBin = "C:\Program Files\PostgreSQL\17\bin"
$pgData = "$PSScriptRoot\..\.local\pgdata"

if (-not (Test-Path $pgData)) {
  New-Item -ItemType Directory -Force -Path "$PSScriptRoot\..\.local" | Out-Null
  $pwFile = "$PSScriptRoot\..\.local\pgpass.tmp"
  [System.IO.File]::WriteAllText($pwFile, "vyapaarmitra_dev")
  & "$pgBin\initdb.exe" -D $pgData -U vyapaarmitra --pwfile=$pwFile -E UTF8 --auth=scram-sha-256
  Remove-Item $pwFile -Force
}

Write-Host "Starting VyapaarMitra local PostgreSQL 17 on port 5433..."
& "$pgBin\postgres.exe" -D $pgData -p 5433
