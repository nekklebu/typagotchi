# Reports the foreground window: handle, rectangle, minimised flag, title.
# One line per change. Title text only — no process contents, no keystrokes,
# nothing written to disk.
#
# The rectangle is what lets the companion hop into whichever window you are
# using. It is read with GetWindowRect, the same call the window manager uses
# to draw the frame; nothing is read from inside the window.
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public struct TBRect { public int Left, Top, Right, Bottom; }
public class TBWin {
  [DllImport("user32.dll")]
  public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  public static extern int GetWindowTextW(IntPtr hWnd, StringBuilder lpString, int nMaxCount);
  [DllImport("user32.dll")]
  public static extern bool GetWindowRect(IntPtr hWnd, out TBRect lpRect);
  [DllImport("user32.dll")]
  public static extern bool IsIconic(IntPtr hWnd);
  [DllImport("user32.dll", SetLastError = true)]
  public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);
}
"@

$last = ''
$lastH = [IntPtr]::Zero
$proc = ''
while ($true) {
  $h = [TBWin]::GetForegroundWindow()
  $sb = New-Object System.Text.StringBuilder 512
  [void][TBWin]::GetWindowTextW($h, $sb, 512)
  $t = $sb.ToString()

  $r = New-Object TBRect
  $ok = [TBWin]::GetWindowRect($h, [ref]$r)
  $min = [TBWin]::IsIconic($h)

  # The process name is the stable identity of an app — window titles change
  # constantly and are far too specific to key anything on. Only looked up when
  # the window handle actually changes; GetProcessById is not free.
  if ($h -ne $lastH) {
    $lastH = $h
    $proc = ''
    try {
      $procId = 0
      [void][TBWin]::GetWindowThreadProcessId($h, [ref]$procId)
      if ($procId -ne 0) { $proc = (Get-Process -Id $procId -ErrorAction Stop).ProcessName }
    } catch { $proc = '' }
  }

  # handle|x|y|w|h|minimised|process|title
  # title last: it is the only field that can contain a pipe
  if ($ok) {
    $line = '{0}|{1}|{2}|{3}|{4}|{5}|{6}|{7}' -f `
      $h.ToInt64(), $r.Left, $r.Top, ($r.Right - $r.Left), ($r.Bottom - $r.Top),
      $(if ($min) { 1 } else { 0 }), $proc, $t
  } else {
    $line = '{0}|0|0|0|0|1|{1}|{2}' -f $h.ToInt64(), $proc, $t
  }

  if ($line -ne $last) {
    $last = $line
    [Console]::Out.WriteLine($line)
    [Console]::Out.Flush()
  }
  # Fast enough that hopping between windows feels like a reaction rather than
  # a delay. Two cheap syscalls in an already-running process.
  Start-Sleep -Milliseconds 150
}
