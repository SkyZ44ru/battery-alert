param(
  [Parameter(Mandatory = $true)][string]$Path,
  [int]$Volume = 100
)

# Fallback player for formats Chromium does not decode (WMA and whatever codecs Windows has).
# Uses Windows Media Foundation through WPF's MediaPlayer. Started hidden by sound.js.

$ErrorActionPreference = 'Stop'
try {
  Add-Type -AssemblyName PresentationCore
  $full = [System.IO.Path]::GetFullPath($Path)
  if (-not (Test-Path -LiteralPath $full)) { exit 3 }
  $player = New-Object System.Windows.Media.MediaPlayer
  $player.Volume = [Math]::Max(0.0, [Math]::Min(1.0, $Volume / 100.0))
  $player.Open((New-Object System.Uri($full)))
  # MediaOpened / MediaFailed are delivered on the dispatcher; pump it while waiting.
  $script:opened = $false
  $script:failed = $false
  $player.add_MediaOpened({ $script:opened = $true })
  $player.add_MediaFailed({ $script:failed = $true })
  $frame = New-Object System.Windows.Threading.DispatcherFrame
  $timer = New-Object System.Windows.Threading.DispatcherTimer
  $timer.Interval = [TimeSpan]::FromMilliseconds(80)
  $timer.add_Tick({
    if ($script:opened -or $script:failed) { $timer.Stop(); $frame.Continue = $false }
  })
  $timer.Start()
  [System.Windows.Threading.Dispatcher]::PushFrame($frame)
  if ($script:failed -or -not $script:opened) { $player.Close(); exit 4 }
  $duration = $player.NaturalDuration.TimeSpan
  $ms = [Math]::Min(60000, [Math]::Max(250, [int]$duration.TotalMilliseconds + 150))
  $player.Play()
  $wait = New-Object System.Windows.Threading.DispatcherFrame
  $stop = New-Object System.Windows.Threading.DispatcherTimer
  $stop.Interval = [TimeSpan]::FromMilliseconds($ms)
  $stop.add_Tick({ $stop.Stop(); $wait.Continue = $false })
  $stop.Start()
  [System.Windows.Threading.Dispatcher]::PushFrame($wait)
  $player.Stop()
  $player.Close()
  exit 0
} catch {
  exit 5
}
