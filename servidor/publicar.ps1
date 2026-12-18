# Atalho para o PowerShell: roda servidor/publicar.sh no Git Bash.
# Uso, na pasta do projeto:  .\servidor\publicar.ps1
$bash = @(
  "$env:ProgramFiles\Git\bin\bash.exe",
  "${env:ProgramFiles(x86)}\Git\bin\bash.exe",
  "$env:LOCALAPPDATA\Programs\Git\bin\bash.exe"
) | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
if (-not $bash) { Write-Error "Git Bash não encontrado. Instale o Git para Windows."; exit 1 }
& $bash "$PSScriptRoot/publicar.sh" @args
exit $LASTEXITCODE
