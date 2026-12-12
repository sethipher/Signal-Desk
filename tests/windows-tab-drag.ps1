param([long]$Window, [int]$FromX, [int]$FromY, [int]$ToX, [int]$ToY)
$ErrorActionPreference = "Stop"
Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class TabDragInput {
  [StructLayout(LayoutKind.Sequential)]
  public struct Point { public int X; public int Y; }
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out Point point);
  [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(Point point);
  [DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr window, uint flags);
  [DllImport("user32.dll")] public static extern void mouse_event(uint flags, uint x, uint y, uint data, UIntPtr extra);
}
'@
$original = New-Object TabDragInput+Point
if (![TabDragInput]::GetCursorPos([ref]$original)) { throw "Could not read test cursor position." }
$held = $false
try {
  $start = New-Object TabDragInput+Point
  $start.X = $FromX
  $start.Y = $FromY
  $actual = [TabDragInput]::GetAncestor([TabDragInput]::WindowFromPoint($start), 2).ToInt64()
  if ($actual -ne $Window) {
    throw "The drag start is covered by another window (expected $Window, found $actual)."
  }
  [void][TabDragInput]::SetCursorPos($FromX, $FromY)
  Start-Sleep -Milliseconds 60
  if ([TabDragInput]::GetAncestor([TabDragInput]::WindowFromPoint($start), 2).ToInt64() -ne $Window) {
    throw "The test window lost the drag start before the mouse press."
  }
  [TabDragInput]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero)
  $held = $true
  for ($step = 1; $step -le 10; $step++) {
    Start-Sleep -Milliseconds 20
    [void][TabDragInput]::SetCursorPos(
      [int]($FromX + ($ToX - $FromX) * $step / 10),
      [int]($FromY + ($ToY - $FromY) * $step / 10)
    )
  }
  Start-Sleep -Milliseconds 40
} finally {
  if ($held) { [TabDragInput]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero) }
  Start-Sleep -Milliseconds 80
  [void][TabDragInput]::SetCursorPos($original.X, $original.Y)
}
