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
$native = Join-Path $runtimePath 'native-0.177.4\node_modules\@openai\codex-win32-x64\vendor\x86_64-pc-windows-msvc\bin\codex.exe'
if (-not $env:FLORA_REASON_CODEX -and (Test-Path -LiteralPath $native)) {
  $env:FLORA_REASON_CODEX = $native
}
$worker = Join-Path $PSScriptRoot 'worker.mjs'
$node = (Get-Command node.exe).Source
$mutex = [Threading.Mutex]::new($false, 'Local\FloraAtelier-Lumio-v1')
try { $owned = $mutex.WaitOne(0) } catch [Threading.AbandonedMutexException] { $owned = $true }
if (-not $owned) { $mutex.Dispose(); return }
try {
  $stem = Join-Path $runtimePath ('session-' + [Guid]::NewGuid().ToString('N'))
  # No interval or repeat trigger. Wait for process exit and recover only unexpected failures.
  for ($attempt = 0; $attempt -le 4; $attempt++) {
    if ($attempt -gt 0) {
      $delay = [int](5000 * [Math]::Pow(3,$attempt-1)) + (Get-Random -Minimum 0 -Maximum 2500)
      Start-Sleep -Milliseconds $delay
    }
    $log = "$stem-$attempt"
    $child = Start-Process -FilePath $node -ArgumentList ('"' + $worker + '" listen') -WindowStyle Hidden -WorkingDirectory $runtimePath -PassThru -RedirectStandardOutput ($log + '.log') -RedirectStandardError ($log + '.err')
    $child.WaitForExit()
    if ($child.ExitCode -eq 0) { break }
  }
} finally {
  $mutex.ReleaseMutex()
  $mutex.Dispose()
}