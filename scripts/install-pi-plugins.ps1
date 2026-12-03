<#
.SYNOPSIS
    以「短名」方式把本仓库的 Pi 插件安装到 ~/.pi/agent。

.DESCRIPTION
    为什么需要这个脚本：

    `pi install <path>` 会把来源路径写进 settings.json 的 packages 数组，
    而 pi-web / `pi list` 直接显示这个字符串。

      - 用相对路径安装  -> 写入 "plugins\pi\lab" 这类相对路径，
                          从别的目录再装就变成 "plugin-src\agent-plugins\..." 长串
      - 用绝对路径安装  -> Pi 会把它规范成「相对 agentDir 的路径」，仍然是长串
      - 在 agentDir 下建同名的目录联接（Junction），再按名字安装
                        -> 写入的就是干净的短名，例如 "pi-lab"

    本脚本采用第三种方式：在 <agentDir> 下建立 Junction 指向仓库里的插件目录，
    然后按短名安装。插件升级只需在仓库里 git pull，Junction 不需要重建。

.PARAMETER Plugins
    要安装的插件短名，默认安装全部 Pi 插件。可用 -Plugins pi-lab,pi-remote 只装部分。

.PARAMETER Personas
    从仓库的 personas/ 目录把人设文件复制到 <agentDir>/personas/。
    人设文件名就是人设名，已存在且内容不同的文件会先备份再覆盖。

.PARAMETER SkipPersonas
    跳过人设同步。默认只要仓库里有 personas/*.md 就会同步。

.PARAMETER AgentDir
    Pi 的 agent 目录，默认 ~/.pi/agent。DSH 或其他宿主请显式指定。

.PARAMETER List
    只列出可用插件与当前安装状态，不做任何修改。

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File .\scripts\install-pi-plugins.ps1

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File .\scripts\install-pi-plugins.ps1 -Plugins pi-cmd-guard,pi-retry-level

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File .\scripts\install-pi-plugins.ps1 -List

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File .\scripts\install-pi-plugins.ps1 -SkipPersonas
#>
[CmdletBinding()]
param(
    [string[]] $Plugins,
    [string]   $AgentDir,
    [switch]   $List,
    [switch]   $SkipPersonas
)

$ErrorActionPreference = 'Stop'

$repoRoot = Split-Path -Parent $PSScriptRoot
$piSource = Join-Path $repoRoot 'plugins\pi'

if (-not (Test-Path $piSource)) {
    throw "Pi plugin directory not found: $piSource"
}

if (-not $AgentDir) {
    $AgentDir = if ($env:PI_CODING_AGENT_DIR) { $env:PI_CODING_AGENT_DIR } else { Join-Path $HOME '.pi\agent' }
}
$AgentDir = [System.IO.Path]::GetFullPath($AgentDir)

# 目录名 -> 安装短名。persona 与 persona-old 都注册 /persona，只能启用其中一个。
$catalog = [ordered]@{
    'cmd-guard'   = 'pi-cmd-guard'
    'retry-level' = 'pi-retry-level'
    'remote'      = 'pi-remote'
    'lab'         = 'pi-lab'
    'persona'     = 'pi-persona'
    'rewind'      = 'pi-rewind'
    'persona-old' = 'pi-persona-old'
    'relay'       = 'pi-relay'
}

# 默认不装 persona（新版），因为多数用法是与 persona-old 二选一；
# 两个都装会让 /persona 冲突。想装新版请显式 -Plugins pi-persona。
$defaultPlugins = @(
    'pi-cmd-guard',
    'pi-retry-level',
    'pi-remote',
    'pi-lab',
    'pi-rewind'
)
# pi-relay 不在默认列表：它需要配套两个子代理，显式 -Plugins pi-relay 装。

$nameToDir = @{}
foreach ($k in $catalog.Keys) { $nameToDir[$catalog[$k]] = $k }

function Get-InstalledSources {
    param([string] $SettingsPath)
    if (-not (Test-Path $SettingsPath)) { return @() }
    try {
        $json = Get-Content $SettingsPath -Raw -Encoding UTF8 | ConvertFrom-Json
    }
    catch {
        Write-Warning "Cannot parse ${SettingsPath}: $($_.Exception.Message)"
        return @()
    }
    if (-not $json.packages) { return @() }
    return @($json.packages | ForEach-Object {
        if ($_ -is [string]) { $_ } else { $_.source }
    } | Where-Object { $_ })
}

$settingsPath = Join-Path $AgentDir 'settings.json'
$installed = Get-InstalledSources -SettingsPath $settingsPath

# Get-FileHash is missing in some Windows PowerShell 5.1 setups (broken
# Microsoft.PowerShell.Utility module), so hash through .NET directly.
function Get-FileHashText {
    param([string] $Path)
    try {
        $sha = [System.Security.Cryptography.SHA256]::Create()
        try {
            $stream = [System.IO.File]::OpenRead($Path)
            try {
                return [System.BitConverter]::ToString($sha.ComputeHash($stream))
            }
            finally { $stream.Dispose() }
        }
        finally { $sha.Dispose() }
    }
    catch { return $null }
}

if ($List) {
    Write-Host "agentDir: $AgentDir"
    Write-Host ''
    Write-Host ('{0,-18} {1,-14} {2}' -f 'NAME', 'SOURCE', 'STATE')
    Write-Host ('{0,-18} {1,-14} {2}' -f '--------', '------', '----')
    foreach ($k in $catalog.Keys) {
        $name   = $catalog[$k]
        $link   = Join-Path $AgentDir $name
        $target = Join-Path $piSource $k
        $linked = Test-Path $link
        $inSet  = $installed -contains $name
        $state  = if ($inSet -and $linked) { 'installed' }
                  elseif ($inSet)          { 'registered, junction missing' }
                  elseif ($linked)         { 'junction only, not registered' }
                  else                     { 'not installed' }
        Write-Host ('{0,-18} {1,-14} {2}' -f $name, $k, $state)
    }

    # 人设文件状态
    $personaSource = Join-Path $repoRoot 'personas'
    if (Test-Path $personaSource) {
        Write-Host ''
        Write-Host 'Personas:'
        $personaTarget = Join-Path $AgentDir 'personas'
        Get-ChildItem $personaSource -Filter '*.md' -File | ForEach-Object {
            $dest   = Join-Path $personaTarget $_.Name
            $exists = Test-Path $dest
            $state  = if (-not $exists) { 'not installed' }
                      elseif ((Get-FileHashText $_.FullName) -eq (Get-FileHashText $dest)) { 'up to date' }
                      else { 'differs from repo' }
            Write-Host ('  {0,-28} {1}' -f $_.Name, $state)
        }
    }

    Write-Host ''
    $legacy = $installed | Where-Object { $_ -match '\\' -or $_ -match '/plugins/' }
    if ($legacy) {
        Write-Host 'Long-path entries found (should be short names):' -ForegroundColor Yellow
        $legacy | ForEach-Object { Write-Host "  $_" }
    }
    return
}

if (-not $Plugins -or $Plugins.Count -eq 0) {
    $Plugins = $defaultPlugins
}

foreach ($name in $Plugins) {
    if (-not $nameToDir.ContainsKey($name)) {
        throw "Unknown plugin name: $name. Available: $($catalog.Values -join ', ')"
    }
}
if (($Plugins -contains 'pi-persona') -and ($Plugins -contains 'pi-persona-old')) {
    throw 'pi-persona and pi-persona-old both register /persona. Pick only one.'
}

if (-not (Test-Path $AgentDir)) {
    New-Item -ItemType Directory -Path $AgentDir -Force | Out-Null
}

# 先清掉指向同一插件目录的长路径旧条目，避免同一插件被加载两次。
$toRemove = @()
foreach ($entry in $installed) {
    # Registry/git sources can contain slashes but are not filesystem paths.
    if ($entry -match '^(npm|git|github|https?|ssh|builtin):') { continue }
    if ($entry -match '\\' -or $entry -match '/') {
        $resolved = if ([System.IO.Path]::IsPathRooted($entry)) { $entry } else { Join-Path $AgentDir $entry }
        foreach ($name in $Plugins) {
            $target = Join-Path $piSource $nameToDir[$name]
            if ([System.IO.Path]::GetFullPath($resolved).TrimEnd('\') -ieq $target.TrimEnd('\')) {
                $toRemove += $entry
            }
        }
    }
}

$pi = Get-Command pi -ErrorAction SilentlyContinue
if (-not $pi) {
    throw 'pi command not found. Install Pi Coding Agent and make sure it is on PATH.'
}

# pi install reads the agent dir from PI_CODING_AGENT_DIR, so -AgentDir must reach
# the child process too. Otherwise the junctions land in the chosen dir while the
# package entries are written to the default profile.
$previousAgentDir = $env:PI_CODING_AGENT_DIR
$env:PI_CODING_AGENT_DIR = $AgentDir

foreach ($name in $Plugins) {
    $dir    = $nameToDir[$name]
    $target = Join-Path $piSource $dir
    $link   = Join-Path $AgentDir $name

    if (-not (Test-Path $target)) {
        Write-Warning "Skip ${name}: source not found at $target"
        continue
    }

    if (Test-Path $link) {
        $item = Get-Item $link -Force
        if ($item.LinkType -in @('Junction', 'SymbolicLink')) {
            $current = @($item.Target)[0]
            if ($current -and ([System.IO.Path]::GetFullPath($current).TrimEnd('\') -ine $target.TrimEnd('\'))) {
                Write-Host "Rebuild junction: $name -> $target"
                Remove-Item $link -Force
                New-Item -ItemType Junction -Path $link -Target $target | Out-Null
            }
            else {
                Write-Host "Junction ready: $name"
            }
        }
        else {
            Write-Warning "Skip ${name}: $link exists and is not a link."
            continue
        }
    }
    else {
        New-Item -ItemType Junction -Path $link -Target $target | Out-Null
        Write-Host "Create junction: $name -> $target"
    }
}

foreach ($entry in ($toRemove | Select-Object -Unique)) {
    & pi remove $entry 2>&1 | Out-Null
    Write-Host "Remove long-path entry: $entry"
}

foreach ($name in $Plugins) {
    $link = Join-Path $AgentDir $name
    if (-not (Test-Path $link)) { continue }
    # Pass the absolute path so Pi normalizes it to a path relative to agentDir,
    # which is exactly the short name written to settings.json.
    & pi install $link 2>&1 | Out-Null
    if ($LASTEXITCODE -ne 0) {
        throw "Installation failed: $name (exit $LASTEXITCODE)."
    }
    if ($name -eq 'pi-remote') {
        & (Join-Path $PSScriptRoot 'configure-pi-web.ps1')
    }
    Write-Host "Installed: $name"
}

if ($null -eq $previousAgentDir) { Remove-Item Env:PI_CODING_AGENT_DIR -ErrorAction SilentlyContinue }
else { $env:PI_CODING_AGENT_DIR = $previousAgentDir }

# 人设同步：<agentDir>/personas/<name>.md，文件名就是人设名。
# 只在仓库有 personas/*.md 且未指定 -SkipPersonas 时执行。
if (-not $SkipPersonas) {
    $personaSource = Join-Path $repoRoot 'personas'
    if (Test-Path $personaSource) {
        $files = @(Get-ChildItem $personaSource -Filter '*.md' -File)
        if ($files.Count -gt 0) {
            $personaTarget = Join-Path $AgentDir 'personas'
            if (-not (Test-Path $personaTarget)) {
                New-Item -ItemType Directory -Path $personaTarget -Force | Out-Null
            }
            $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
            foreach ($file in $files) {
                $dest = Join-Path $personaTarget $file.Name
                if (Test-Path $dest) {
                    if ((Get-FileHashText $file.FullName) -eq (Get-FileHashText $dest)) {
                        Write-Host "Persona up to date: $($file.Name)"
                        continue
                    }
                    # 内容不同：本地版本先备份，避免直接覆盖丢改动
                    $backup = "$dest.bak-$stamp"
                    Copy-Item $dest $backup -Force
                    Write-Host "Backed up local persona: $(Split-Path $backup -Leaf)"
                }
                Copy-Item $file.FullName $dest -Force
                Write-Host "Persona installed: $($file.Name)"
            }
        }
    }
}

# 子代理拼装（pi-relay 专用）：
#   <agentDir>/agents/<name>.md = agents/<name>.frontmatter.md + 对应破甲词
# 为什么拼：子代理 profile 的正文就是破甲词，职责由转述者派任务时说。
if ($Plugins -contains 'pi-relay') {
    $relayAgents = Join-Path $piSource 'relay\agents'
    if (Test-Path $relayAgents) {
        $agentTarget = Join-Path $AgentDir 'agents'
        if (-not (Test-Path $agentTarget)) {
            New-Item -ItemType Directory -Path $agentTarget -Force | Out-Null
        }

        # 子代理 -> 破甲词文件（在 <agentDir>/personas/ 下，人设同步已放好）
        $agentPersonaMap = [ordered]@{
            'analyzer' = 'GPT_k.md'
            'executor' = 'dp-海鸥.md'
        }
        $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'

        foreach ($agentName in $agentPersonaMap.Keys) {
            $fmPath = Join-Path $relayAgents "$agentName.frontmatter.md"
            $personaName = $agentPersonaMap[$agentName]
            $personaPath = Join-Path (Join-Path $AgentDir 'personas') $personaName

            if (-not (Test-Path $fmPath)) {
                Write-Warning "Missing frontmatter for agent '$agentName': $fmPath"
                continue
            }
            if (-not (Test-Path $personaPath)) {
                Write-Warning "Missing persona for agent '$agentName': $personaPath (run without -SkipPersonas)"
                continue
            }

            $dest = Join-Path $agentTarget "$agentName.md"
            if (Test-Path $dest) {
                $backup = "$dest.bak-$stamp"
                Copy-Item $dest $backup -Force
                Write-Host "Backed up existing agent: $agentName.md"
            }

            # frontmatter + 空行 + 破甲词
            # 统一成 LF + 无 BOM，保证和 Linux 下装出来的字节一致
            $fm = (Get-Content $fmPath -Raw -Encoding UTF8) -replace "`r`n", "`n"
            $pk = (Get-Content $personaPath -Raw -Encoding UTF8) -replace "`r`n", "`n"
            if (-not $fm.EndsWith("`n`n")) { $fm = $fm.TrimEnd("`n") + "`n`n" }
            $utf8NoBom = New-Object System.Text.UTF8Encoding $false
            [System.IO.File]::WriteAllText($dest, ($fm + $pk), $utf8NoBom)
            Write-Host "Sub-agent installed: $agentName.md (frontmatter + $personaName)"
        }
    }
}

Write-Host ''
Write-Host 'Done. Reopen the Pi session, or run /reload in an existing one.' -ForegroundColor Green
Write-Host "Configured packages:"
$final = Get-InstalledSources -SettingsPath $settingsPath
$final | ForEach-Object { Write-Host "  $_" }
