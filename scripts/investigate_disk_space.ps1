# ==============================================================================
# READ-ONLY DISK SPACE INVESTIGATION SCRIPT
# Mandate: Zero deletion, zero modification, read-only calculation.
# ==============================================================================

$ErrorActionPreference = 'SilentlyContinue'

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host " STARTING READ-ONLY DISK USAGE INVESTIGATION" -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan

# 1. Drive Overview
Write-Host "`n[1/7] Checking Drive Capacities..." -ForegroundColor Yellow
$drives = Get-PSDrive -PSProvider FileSystem | Select-Object Name, 
    @{Name="Used_GB"; Expression={[math]::Round(($_.Used / 1GB), 2)}}, 
    @{Name="Free_GB"; Expression={[math]::Round(($_.Free / 1GB), 2)}}, 
    @{Name="Total_GB"; Expression={[math]::Round((($_.Used + $_.Free) / 1GB), 2)}},
    @{Name="Free_Percent"; Expression={[math]::Round(($_.Free / ($_.Used + $_.Free) * 100), 1)}}

$drives | Format-Table -AutoSize

# Helper function to get folder size safely and fast
function Get-FolderSizeFast {
    param ([string]$Path)
    if (-not (Test-Path -LiteralPath $Path)) { return 0 }
    try {
        $size = (Get-ChildItem -LiteralPath $Path -Recurse -Force -File -ErrorAction SilentlyContinue | 
                 Measure-Object -Property Length -Sum -ErrorAction SilentlyContinue).Sum
        if ($size) { return $size } else { return 0 }
    } catch {
        return 0
    }
}

function Format-Bytes {
    param ([double]$Bytes)
    if ($Bytes -ge 1GB) { return "{0:N2} GB" -f ($Bytes / 1GB) }
    if ($Bytes -ge 1MB) { return "{0:N2} MB" -f ($Bytes / 1MB) }
    if ($Bytes -ge 1KB) { return "{0:N2} KB" -f ($Bytes / 1KB) }
    return "$Bytes B"
}

# 2. Known High-Impact Target Directories
Write-Host "`n[2/7] Analyzing Known High-Impact Developer & AI Caches..." -ForegroundColor Yellow

$userProfile = $env:USERPROFILE
$targets = @(
    # Antigravity & AI Agents
    @{ Category="Antigravity / AI"; Path="$userProfile\.gemini\antigravity"; Description="Antigravity App Data & Logs" },
    @{ Category="Antigravity / AI"; Path="$userProfile\.gemini\antigravity\brain"; Description="Antigravity Brain Transcripts & Media" },
    @{ Category="Antigravity / AI"; Path="$userProfile\.gemini\config"; Description="Antigravity Global Config & Plugins" },
    @{ Category="Antigravity / AI"; Path="$userProfile\AppData\Local\Programs\Antigravity"; Description="Antigravity App Binaries" },
    @{ Category="Antigravity / AI"; Path="$userProfile\AppData\Roaming\Antigravity"; Description="Antigravity Roaming State" },
    @{ Category="Antigravity / AI"; Path="$userProfile\AppData\Local\antigravity"; Description="Antigravity Local State" },

    # ML & AI Model Caches
    @{ Category="ML / AI Cache"; Path="$userProfile\.cache\huggingface"; Description="Hugging Face Models & Datasets" },
    @{ Category="ML / AI Cache"; Path="$userProfile\.cache\torch"; Description="PyTorch Hub Models" },
    @{ Category="ML / AI Cache"; Path="$userProfile\.ollama\models"; Description="Ollama Local LLM Models" },
    @{ Category="ML / AI Cache"; Path="$userProfile\.cache"; Description="General User Cache" },

    # Package Manager Caches
    @{ Category="Package Manager"; Path="$userProfile\AppData\Local\npm-cache"; Description="NPM Cache" },
    @{ Category="Package Manager"; Path="$userProfile\AppData\Local\pnpm"; Description="PNPM Global Store" },
    @{ Category="Package Manager"; Path="$userProfile\AppData\Local\Yarn"; Description="Yarn Cache" },
    @{ Category="Package Manager"; Path="$userProfile\AppData\Local\pip\cache"; Description="Pip Cache" },
    @{ Category="Package Manager"; Path="$userProfile\AppData\Local\uv"; Description="UV Python Tool Cache" },
    @{ Category="Package Manager"; Path="$userProfile\.nuget\packages"; Description="NuGet Global Packages" },
    @{ Category="Package Manager"; Path="$userProfile\.gradle\caches"; Description="Gradle Caches" },
    @{ Category="Package Manager"; Path="$userProfile\.m2\repository"; Description="Maven Repository" },
    @{ Category="Package Manager"; Path="$userProfile\.cargo"; Description="Rust / Cargo Cache" },

    # Python Environments
    @{ Category="Python / Conda"; Path="$userProfile\.conda"; Description="Conda Environments & Packages" },
    @{ Category="Python / Conda"; Path="$userProfile\anaconda3"; Description="Anaconda Installation" },
    @{ Category="Python / Conda"; Path="$userProfile\miniconda3"; Description="Miniconda Installation" },

    # Containers / Virtualization
    @{ Category="Containers / WSL"; Path="$userProfile\AppData\Local\Docker"; Description="Docker Desktop Data" },
    @{ Category="Containers / WSL"; Path="$userProfile\AppData\Local\Docker\wsl"; Description="Docker WSL Virtual Disks (ext4.vhdx)" },

    # Browsers & System Temp
    @{ Category="System Temp"; Path="$env:TEMP"; Description="User Local Temp Directory" },
    @{ Category="System Temp"; Path="C:\Windows\Temp"; Description="Windows System Temp" },
    @{ Category="System Temp"; Path="C:\Windows\SoftwareDistribution\Download"; Description="Windows Update Download Cache" },
    @{ Category="Browser Cache"; Path="$userProfile\AppData\Local\Google\Chrome\User Data\Default\Cache"; Description="Google Chrome Web Cache" },
    @{ Category="Browser Cache"; Path="$userProfile\AppData\Local\Google\Chrome\User Data\Default\Media Cache"; Description="Google Chrome Media Cache" },
    @{ Category="Browser Cache"; Path="$userProfile\AppData\Local\BraveSoftware\Brave-Browser\User Data\Default\Cache"; Description="Brave Cache" },
    @{ Category="Browser Cache"; Path="$userProfile\AppData\Local\Microsoft\Edge\User Data\Default\Cache"; Description="Edge Cache" },

    # Workspace & Dev Folders
    @{ Category="Development"; Path="$userProfile\Samsung"; Description="Samsung Development Workspace" },
    @{ Category="Development"; Path="$userProfile\Samsung\assignment"; Description="Current Assignment Project" },
    @{ Category="Development"; Path="$userProfile\Samsung\assignment\node_modules"; Description="Current Project node_modules" },
    @{ Category="Development"; Path="$userProfile\Samsung\assignment\.next"; Description="Next.js Build Output Cache" }
)

$targetResults = @()
foreach ($item in $targets) {
    if (Test-Path -LiteralPath $item.Path) {
        $bytes = Get-FolderSizeFast -Path $item.Path
        $formatted = Format-Bytes -Bytes $bytes
        $targetResults += [PSCustomObject]@{
            Category    = $item.Category
            Description = $item.Description
            Path        = $item.Path
            SizeBytes   = $bytes
            SizeDisplay = $formatted
        }
        Write-Host "  -> Checked: $($item.Description) ($formatted)" -ForegroundColor Gray
    }
}

# 3. Dedicated Scan for All node_modules across Development Folders
Write-Host "`n[3/7] Scanning for node_modules directories across C:\Users\$env:USERNAME..." -ForegroundColor Yellow
$nodeModulesFound = @()
try {
    $searchRoots = @("$userProfile\Samsung", "$userProfile\Projects", "$userProfile\source", "$userProfile\Desktop", "$userProfile\Documents")
    foreach ($root in $searchRoots) {
        if (Test-Path -LiteralPath $root) {
            $nmDirs = Get-ChildItem -LiteralPath $root -Recurse -Directory -Filter "node_modules" -ErrorAction SilentlyContinue
            foreach ($dir in $nmDirs) {
                $bytes = Get-FolderSizeFast -Path $dir.FullName
                $nodeModulesFound += [PSCustomObject]@{
                    Category    = "node_modules"
                    Description = "Node Dependencies"
                    Path        = $dir.FullName
                    SizeBytes   = $bytes
                    SizeDisplay = Format-Bytes -Bytes $bytes
                }
                Write-Host "  -> Found node_modules: $($dir.FullName) ($(Format-Bytes -Bytes $bytes))" -ForegroundColor Gray
            }
        }
    }
} catch {
    Write-Host "  Notice: Skipped some directories due to access restrictions." -ForegroundColor DarkGray
}

# 4. Dedicated Scan for Python Virtual Environments (.venv, venv, env)
Write-Host "`n[4/7] Scanning for Python Virtual Environments..." -ForegroundColor Yellow
$venvFound = @()
try {
    foreach ($root in $searchRoots) {
        if (Test-Path -LiteralPath $root) {
            $venvDirs = Get-ChildItem -LiteralPath $root -Recurse -Directory -ErrorAction SilentlyContinue | 
                Where-Object { $_.Name -in @('.venv', 'venv', 'env', '.env_py') }
            foreach ($dir in $venvDirs) {
                # Verify if it has Scripts or bin or pyvenv.cfg
                if ((Test-Path "$($dir.FullName)\pyvenv.cfg") -or (Test-Path "$($dir.FullName)\Scripts")) {
                    $bytes = Get-FolderSizeFast -Path $dir.FullName
                    $venvFound += [PSCustomObject]@{
                        Category    = "Python Virtual Env"
                        Description = "Python Virtual Environment"
                        Path        = $dir.FullName
                        SizeBytes   = $bytes
                        SizeDisplay = Format-Bytes -Bytes $bytes
                    }
                    Write-Host "  -> Found venv: $($dir.FullName) ($(Format-Bytes -Bytes $bytes))" -ForegroundColor Gray
                }
            }
        }
    }
} catch {
    Write-Host "  Notice: Skipped some directories during venv scan." -ForegroundColor DarkGray
}

# 5. D: Drive Root Exploration
Write-Host "`n[5/7] Analyzing D: Drive Folders..." -ForegroundColor Yellow
$dDriveResults = @()
if (Test-Path "D:\") {
    $dTopFolders = Get-ChildItem -LiteralPath "D:\" -Directory -Force -ErrorAction SilentlyContinue
    foreach ($folder in $dTopFolders) {
        $bytes = Get-FolderSizeFast -Path $folder.FullName
        $dDriveResults += [PSCustomObject]@{
            Category    = "D: Drive"
            Description = "D: Root Folder"
            Path        = $folder.FullName
            SizeBytes   = $bytes
            SizeDisplay = Format-Bytes -Bytes $bytes
        }
        Write-Host "  -> D:\ folder: $($folder.Name) ($(Format-Bytes -Bytes $bytes))" -ForegroundColor Gray
    }
}

# 6. Deep Scan of User Profile Top-Level Folders (C:\Users\<User>\*)
Write-Host "`n[6/7] Profiling Top-Level User Profile & AppData Subdirectories..." -ForegroundColor Yellow
$profileDirs = Get-ChildItem -LiteralPath $userProfile -Directory -Force -ErrorAction SilentlyContinue
$profileResults = @()
foreach ($dir in $profileDirs) {
    $bytes = Get-FolderSizeFast -Path $dir.FullName
    $profileResults += [PSCustomObject]@{
        Category    = "User Profile Folder"
        Description = "Top-level directory under $userProfile"
        Path        = $dir.FullName
        SizeBytes   = $bytes
        SizeDisplay = Format-Bytes -Bytes $bytes
    }
}

# AppData Local & Roaming Breakdown
$appDataLocal = "$userProfile\AppData\Local"
if (Test-Path $appDataLocal) {
    $localDirs = Get-ChildItem -LiteralPath $appDataLocal -Directory -Force -ErrorAction SilentlyContinue
    foreach ($dir in $localDirs) {
        $bytes = Get-FolderSizeFast -Path $dir.FullName
        if ($bytes -gt 500MB) {
            $profileResults += [PSCustomObject]@{
                Category    = "AppData Local"
                Description = "Local Application Data"
                Path        = $dir.FullName
                SizeBytes   = $bytes
                SizeDisplay = Format-Bytes -Bytes $bytes
            }
        }
    }
}

$appDataRoaming = "$userProfile\AppData\Roaming"
if (Test-Path $appDataRoaming) {
    $roamingDirs = Get-ChildItem -LiteralPath $appDataRoaming -Directory -Force -ErrorAction SilentlyContinue
    foreach ($dir in $roamingDirs) {
        $bytes = Get-FolderSizeFast -Path $dir.FullName
        if ($bytes -gt 500MB) {
            $profileResults += [PSCustomObject]@{
                Category    = "AppData Roaming"
                Description = "Roaming Application Data"
                Path        = $dir.FullName
                SizeBytes   = $bytes
                SizeDisplay = Format-Bytes -Bytes $bytes
            }
        }
    }
}

# 7. Aggregate and Determine TOP 30 Largest Folders
Write-Host "`n[7/7] Compiling Complete Audit Report..." -ForegroundColor Yellow

$allEntries = @($targetResults + $nodeModulesFound + $venvFound + $dDriveResults + $profileResults) |
    Sort-Object -Property SizeBytes -Descending -Unique

$top30 = $allEntries | Select-Object -First 30

# Output Table
Write-Host "`n==========================================================" -ForegroundColor Cyan
Write-Host " TOP 30 LARGEST FOLDERS ON YOUR SYSTEM (READ-ONLY AUDIT)" -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan

$top30 | Format-Table -Property @{Label="Rank"; Expression={$script:i++; $script:i}}, SizeDisplay, Category, Path -AutoSize

# Export Results to JSON for Antigravity Analysis
$outDir = "$userProfile\Samsung\assignment\docs\disk-audit"
if (-not (Test-Path $outDir)) { New-Item -ItemType Directory -Path $outDir -Force | Out-Null }

$exportData = @{
    AuditTimestamp = (Get-Date).ToString("yyyy-MM-dd HH:mm:ss")
    DriveSummary   = $drives
    Top30Folders   = $top30
    Antigravity    = ($targetResults | Where-Object { $_.Category -like "*Antigravity*" })
    Caches         = ($targetResults | Where-Object { $_.Category -like "*Cache*" -or $_.Category -like "*Package*" })
    NodeModules    = $nodeModulesFound
    VirtualEnvs    = $venvFound
    DDrive         = $dDriveResults
}

$jsonPath = "$outDir\disk_usage_report.json"
$exportData | ConvertTo-Json -Depth 6 | Set-Content -Path $jsonPath -Encoding UTF8

Write-Host "`n✓ Full structured audit report saved to:" -ForegroundColor Green
Write-Host "  $jsonPath" -ForegroundColor White
Write-Host "==========================================================" -ForegroundColor Cyan
