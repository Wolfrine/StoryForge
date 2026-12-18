param([Parameter(Mandatory=$true)][string]$GameDirectory)
# An event probe, never a poll. Check only the two Steam executables in the verified PoE2 directory.
$ErrorActionPreference='Stop'
$folder = [IO.Path]::GetFullPath($GameDirectory).TrimEnd('\')
$started = $false
while ($true) {
    $matched = Get-Process -Name PathOfExileSteam,PathOfExile_x64Steam -ErrorAction SilentlyContinue |
        Where-Object { $_.Path -and [IO.Path]::GetDirectoryName($_.Path) -eq $folder } |
        Sort-Object StartTime | Select-Object -First 1
    if (-not $matched) { break }
    if (-not $started) {
        $ms = ([DateTimeOffset]$matched.StartTime).ToUnixTimeMilliseconds()
        [Console]::Out.WriteLine("START $ms")
        [Console]::Out.Flush()
        $started=$true
    }
    try { $matched.WaitForExit() } catch [System.InvalidOperationException] { if (-not $matched.HasExited) { throw } }
    $matched.Dispose()
}
if ($started) {
    [Console]::Out.WriteLine("STOP $([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())")
}
# An empty output is a broken probe, never evidence of an idle machine.
[Console]::Out.WriteLine("IDLE")
