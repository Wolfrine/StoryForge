[CmdletBinding()]
param([Parameter(Mandatory)][string]$Runtime)
$ErrorActionPreference = 'Stop'
$runtimePath = (Resolve-Path -LiteralPath $Runtime).Path
if ($runtimePath -notlike 'H:\*') { throw 'Choose the installed runtime on H:' }
$env:FLORA_RUNTIME = $runtimePath
$env:TEMP = $runtimePath
$env:TMP = $runtimePath
if (-not $env:FLORA_CODEX) {
  $installed = Join-Path (npm.cmd root -g) '@openai\codex\node_modules\@openai\codex-win32-x64\vendor\x86_64-pc-windows-msvc\bin\codex.exe'
  $env:FLORA_CODEX = (Resolve-Path -LiteralPath $installed).Path
}
$worker = Join-Path $PSScriptRoot 'worker.mjs'
$stem = Join-Path $runtimePath ('session-' + [Guid]::NewGuid().ToString('N'))
$node = (Get-Command node.exe).Source
$process = Start-Process -FilePath $node -ArgumentList ('"' + $worker + '" listen') -WindowStyle Hidden -WorkingDirectory $runtimePath -PassThru -RedirectStandardOutput ($stem + '.log') -RedirectStandardError ($stem + '.err')
[PSCustomObject]@{ Id=$process.Id; Receipt=$stem + '.log'; Errors=$stem + '.err' } | ConvertTo-Json