# Writes a copy of a PNG small enough to send inline (under 2,000,000 bytes): at most 960 px on its
# long side, smaller again until it fits. Usage: shrink.ps1 <src> <dest>
param([string]$src, [string]$dest)
if (Test-Path -LiteralPath $dest) { return }
Add-Type -AssemblyName System.Drawing
New-Item -ItemType Directory -Force -Path (Split-Path $dest) | Out-Null
$img = [System.Drawing.Image]::FromFile($src)
try {
  $long = [Math]::Min(960, [Math]::Max($img.Width, $img.Height))
  while ($true) {
    $scale = $long / [Math]::Max($img.Width, $img.Height)
    $w = [int][Math]::Max(1, $img.Width * $scale); $h = [int][Math]::Max(1, $img.Height * $scale)
    $bmp = New-Object System.Drawing.Bitmap $w, $h, ([System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.DrawImage($img, 0, 0, $w, $h)
    $g.Dispose()
    $bmp.Save($dest, [System.Drawing.Imaging.ImageFormat]::Png)
    $bmp.Dispose()
    if ((Get-Item -LiteralPath $dest).Length -lt 2000000 -or $long -le 64) { break }
    $long = [int]($long * 0.75)
  }
} finally { $img.Dispose() }
