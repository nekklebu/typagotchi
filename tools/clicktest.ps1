# =============================================================
#  clicktest.ps1 — drive the real UI with real OS mouse events.
#
#  This exists because -webkit-app-region bugs are invisible to
#  every other kind of test: the region is resolved by Chromium at
#  the native window level, so the DOM looks perfectly fine while
#  the window silently refuses every click. Only an actual
#  SetCursorPos + mouse_event can catch it.
#
#  Run from the project root:
#     powershell -ExecutionPolicy Bypass -File tools\clicktest.ps1
# =============================================================
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)

Get-Process electron -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Seconds 1

$log = 'clicktest.log'
Start-Process -FilePath 'node_modules\.bin\electron.cmd' -ArgumentList '.','--buddy-debug' `
  -RedirectStandardOutput $log -RedirectStandardError 'clicktest.err' -NoNewWindow | Out-Null
Start-Sleep -Seconds 12

Add-Type @"
using System; using System.Runtime.InteropServices;
public class TBMouse {
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint dx, uint dy, uint d, IntPtr e);
}
"@

function Get-WinPos {
  $l = Get-Content $log -Raw
  $m = [regex]::Matches($l, 'window (-?[0-9]+),(-?[0-9]+) ')
  if (-not $m.Count) { throw 'window bounds never logged - is --buddy-debug on?' }
  $x = $m[$m.Count - 1]
  return @([int]$x.Groups[1].Value, [int]$x.Groups[2].Value)
}
function Invoke-Click($cx, $cy, $times) {
  $w = Get-WinPos
  [void][TBMouse]::SetCursorPos($w[0] + $cx, $w[1] + $cy)
  Start-Sleep -Milliseconds 220
  for ($i = 0; $i -lt $times; $i++) {
    [TBMouse]::mouse_event(0x0002, 0, 0, 0, [IntPtr]::Zero); Start-Sleep -Milliseconds 70
    [TBMouse]::mouse_event(0x0004, 0, 0, 0, [IntPtr]::Zero); Start-Sleep -Milliseconds 320
  }
}

$pass = 0; $fail = 0
function Check($name, $cond) {
  if ($cond) { Write-Host "  ok   $name"; $script:pass++ }
  else { Write-Host "  FAIL $name"; $script:fail++ }
}

# --- open the menu (twice: the first click activates an unfocused window) ---
$mb = [regex]::Match((Get-Content $log -Raw), 'menuBtn ([0-9]+),([0-9]+)')
Check 'menu button geometry reported' $mb.Success
Invoke-Click ([int]$mb.Groups[1].Value) ([int]$mb.Groups[2].Value) 2
Start-Sleep -Seconds 2
Check 'menu opens on click' ((Get-Content $log -Raw) -match 'menu tab:')

# --- click every tab ---
$tabs = [regex]::Match((Get-Content $log -Raw), 'tabs (.+)')
Check 'tab geometry reported' $tabs.Success
if ($tabs.Success) {
  foreach ($t in ($tabs.Groups[1].Value.Trim() -split ' ')) {
    $p = $t -split '@'
    if ($p.Count -lt 2 -or $p[0] -eq 'close') { continue }
    $xy = $p[1] -split ','
    Invoke-Click ([int]$xy[0]) ([int]$xy[1]) 1
  }
  Start-Sleep -Seconds 1
  $seen = ([regex]::Matches((Get-Content $log -Raw), 'menu tab: (\w+)') | ForEach-Object { $_.Groups[1].Value } | Sort-Object -Unique)
  foreach ($want in @('friends', 'wardrobe', 'crates', 'stats', 'sound', 'settings')) {
    Check "tab '$want' responds to a real click" ($seen -contains $want)
  }
}

Get-Process electron -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Write-Host ''
if ($fail -eq 0) { Write-Host "  ALL GREEN - $pass interaction checks passed" }
else { Write-Host "  $pass passed, $fail FAILED" }
exit $fail
