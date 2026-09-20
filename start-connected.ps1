[CmdletBinding()]
param(
    [switch]$Restart,
    [switch]$DebugMode
)

$ErrorActionPreference = "Stop"
$projectDirectory = Split-Path -Parent $MyInvocation.MyCommand.Path
$connectorPath = Join-Path $projectDirectory "scripts\trading212_connector.py"
$applicationUrl = "http://127.0.0.1:8000/"
$statusUrl = "http://127.0.0.1:8000/api/trading212/status"

function Get-CompatiblePython {
    $candidates = @(
        @{ Command = "py"; Prefix = @("-3") },
        @{ Command = "python"; Prefix = @() },
        @{ Command = "python3"; Prefix = @() }
    )

    foreach ($candidate in $candidates) {
        if (-not (Get-Command $candidate.Command -ErrorAction SilentlyContinue)) {
            continue
        }

        $versionArguments = @($candidate.Prefix) + @(
            "-c",
            "import sys; print(int(sys.version_info >= (3, 10)))"
        )
        try {
            $supported = & $candidate.Command @versionArguments 2>$null
        }
        catch {
            continue
        }
        if ($LASTEXITCODE -eq 0 -and $supported -eq "1") {
            return $candidate
        }
    }

    return $null
}

function Test-PortfolioStudio {
    try {
        Invoke-WebRequest -UseBasicParsing -Uri $statusUrl -TimeoutSec 1 | Out-Null
        return $true
    }
    catch {
        return $false
    }
}

function Stop-PortfolioStudio {
    $escapedConnectorPath = [regex]::Escape($connectorPath)
    $processes = Get-CimInstance Win32_Process -Filter "Name = 'python.exe' OR Name = 'pythonw.exe'" |
        Where-Object { $_.CommandLine -and $_.CommandLine -match $escapedConnectorPath }

    foreach ($process in $processes) {
        Stop-Process -Id $process.ProcessId -Force
    }

    for ($attempt = 0; $attempt -lt 20 -and (Test-PortfolioStudio); $attempt++) {
        Start-Sleep -Milliseconds 100
    }

    if (Test-PortfolioStudio) {
        throw "Impossible d'arreter l'ancien connecteur Portfolio Studio."
    }
}

$python = Get-CompatiblePython
if ($null -eq $python) {
    Write-Host "Portfolio Studio necessite Python 3.10 ou une version plus recente." -ForegroundColor Red
    Write-Host "Installez Python depuis https://www.python.org/downloads/windows/ puis relancez ce fichier."
    Write-Host "Pendant l'installation, cochez 'Add python.exe to PATH'."
    exit 1
}

if ($Restart) {
    Stop-PortfolioStudio
}

if (Test-PortfolioStudio) {
    Start-Process $applicationUrl
    exit 0
}

$connectorArguments = @($python.Prefix) + @("-u", $connectorPath)
if ($DebugMode) {
    $connectorArguments += "--debug"
}

Set-Location $projectDirectory
Write-Host "Portfolio Studio demarre sur $applicationUrl" -ForegroundColor Green
Write-Host "Laissez cette fenetre ouverte. Utilisez Ctrl+C pour arreter le connecteur."
$pythonCommand = $python.Command
& $pythonCommand @connectorArguments
exit $LASTEXITCODE
