param([int]$Port = 8765, [switch]$NoBrowser)
$ErrorActionPreference = 'Stop'
$siteRoot = [System.IO.Path]::GetFullPath($PSScriptRoot)
$sitePrefix = $siteRoot + [System.IO.Path]::DirectorySeparatorChar
$listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $Port)
$utf8 = New-Object System.Text.UTF8Encoding($false)
try {
    $listener.Start()
    $address = "http://127.0.0.1:$Port/"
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
            $relative = $route.TrimStart('/').Replace('/', [System.IO.Path]::DirectorySeparatorChar)
            if (-not $relative) { $relative = 'index.html' }
            $target = [System.IO.Path]::GetFullPath([System.IO.Path]::Combine($siteRoot, $relative))
            $status = '200 OK'
            $mime = 'application/octet-stream'
            if ($method -ne 'GET' -and $method -ne 'HEAD') {
                $status = '405 Method Not Allowed'; $bytes = $utf8.GetBytes('Method not allowed')
            } elseif (-not $target.StartsWith($sitePrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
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
