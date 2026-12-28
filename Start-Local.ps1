param([int]$Port = 8765, [switch]$NoBrowser, [string]$AppearanceRoot)
$ErrorActionPreference = 'Stop'
$siteRoot = [System.IO.Path]::GetFullPath($PSScriptRoot)
$sitePrefix = $siteRoot + [System.IO.Path]::DirectorySeparatorChar
if (-not $AppearanceRoot) {
    $AppearanceRoot = Join-Path (Split-Path $siteRoot -Parent) '解析/gourmet-appearance-parts/render/catalogue'
}
$appearancePrefix = [System.IO.Path]::GetFullPath($AppearanceRoot).TrimEnd([char[]]@('/', '\')) + [System.IO.Path]::DirectorySeparatorChar
$appearanceRoute = '/admin/appearance/'
$appearanceFiles = @(
    'index\.html|catalogue\.(?:css|js|json)|(?:part-samples|looks|equipped-looks)\.json|(?:equipped-renderer|mix-preview)\.js'
    '(?:icons|looks|equipped|part-images|part-samples)/[a-z0-9-]+\.webp'
    'render-assets/(?:spine-webgl\.js|plan\.json|SPINE-LICENSE\.txt)'
    'render-assets/(?:female|male|primary|secondary)/(?:[a-z0-9_]+\.png|character\.(?:atlas|skel))'
)
$appearancePattern = '\A(?:' + ($appearanceFiles -join '|') + ')\z'
$listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $Port)
$utf8 = New-Object System.Text.UTF8Encoding($false)
$address = "http://127.0.0.1:$Port/"
try {
    try {
        $listener.Start()
    } catch [System.Net.Sockets.SocketException] {
        if ($_.Exception.SocketErrorCode -ne [System.Net.Sockets.SocketError]::AddressAlreadyInUse) { throw }
        $siteAlreadyRunning = $false
        try {
            $existing = Invoke-WebRequest -Uri $address -UseBasicParsing -TimeoutSec 2
            $homepage = [System.IO.File]::ReadAllText((Join-Path $siteRoot 'index.html'), $utf8)
            $siteAlreadyRunning = $existing.StatusCode -eq 200 -and $existing.Content -ceq $homepage
        } catch {
            Write-Verbose $_.Exception.Message
        }
        if (-not $siteAlreadyRunning) { throw }
        Write-Host "Hanataba is already running: $address"
        if (-not $NoBrowser) { Start-Process $address }
        return
    }
    Write-Host "Hanataba: $address"
    Write-Host 'Keep this window open. Press Ctrl+C to stop.'
    if (-not $NoBrowser) { Start-Process $address }
    while ($true) {
        $client = $listener.AcceptTcpClient()
        try {
            $client.ReceiveTimeout = 5000
            $stream = $client.GetStream()
            $reader = New-Object System.IO.StreamReader($stream, $utf8, $false, 1024, $true)
            $request = $reader.ReadLine()
            if (-not $request) { continue }
            while ($true) { $line = $reader.ReadLine(); if ([string]::IsNullOrEmpty($line)) { break } }
            $parts = $request.Split(' ')
            $method = $parts[0]
            $route = [System.Uri]::UnescapeDataString(($parts[1] -split '\?')[0])
            $root = $sitePrefix
            $relative = $route.TrimStart('/')
            $allowed = $true
            if ($route.StartsWith($appearanceRoute, [System.StringComparison]::OrdinalIgnoreCase)) {
                $root = $appearancePrefix
                $relative = $route.Substring($appearanceRoute.Length)
                if (-not $relative) { $relative = 'index.html' }
                $allowed = $relative -match $appearancePattern
            }
            if ($root -eq $sitePrefix -and $route.EndsWith('/')) { $relative += 'index.html' }
            $relative = $relative.Replace('/', [System.IO.Path]::DirectorySeparatorChar)
            $target = if ($allowed) { [System.IO.Path]::GetFullPath([System.IO.Path]::Combine($root, $relative)) }
            $status = '200 OK'
            $mime = 'application/octet-stream'
            if ($method -ne 'GET' -and $method -ne 'HEAD') {
                $status = '405 Method Not Allowed'; $bytes = $utf8.GetBytes('Method not allowed')
            } elseif (-not $allowed) {
                $status = '404 Not Found'; $bytes = $utf8.GetBytes('Not found')
            } elseif (-not $target.StartsWith($root, [System.StringComparison]::OrdinalIgnoreCase)) {
                $status = '403 Forbidden'; $bytes = $utf8.GetBytes('Forbidden')
            } elseif (-not [System.IO.File]::Exists($target)) {
                $status = '404 Not Found'; $bytes = $utf8.GetBytes('Not found')
            } else {
                $bytes = [System.IO.File]::ReadAllBytes($target)
                switch ([System.IO.Path]::GetExtension($target).ToLowerInvariant()) {
                    '.html' { $mime = 'text/html; charset=utf-8' }
                    '.js'   { $mime = 'text/javascript; charset=utf-8' }
                    '.json' { $mime = 'application/json; charset=utf-8' }
                    '.css'  { $mime = 'text/css; charset=utf-8' }
                    '.md'   { $mime = 'text/plain; charset=utf-8' }
                    '.txt'  { $mime = 'text/plain; charset=utf-8' }
                    '.png'  { $mime = 'image/png' }
                    '.webp' { $mime = 'image/webp' }
                }
            }
            $headers = "HTTP/1.1 $status`r`nContent-Type: $mime`r`nContent-Length: $($bytes.Length)`r`nCache-Control: no-store`r`nX-Content-Type-Options: nosniff`r`nConnection: close`r`n`r`n"
            $headerBytes = $utf8.GetBytes($headers)
            $stream.Write($headerBytes, 0, $headerBytes.Length)
            if ($method -ne 'HEAD') { $stream.Write($bytes, 0, $bytes.Length) }
            $stream.Flush()
        } catch {
            Write-Verbose $_.Exception.Message
        } finally {
            $client.Close()
        }
    }
} catch {
    Write-Error "Could not start local server on port $Port. $($_.Exception.Message)"
    exit 1
} finally {
    $listener.Stop()
}
