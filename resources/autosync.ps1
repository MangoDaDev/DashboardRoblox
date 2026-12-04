# AutoSync-Version: 4
# AutoSync - commits, pulls and pushes every git repo in your projects folder,
# and clones any GitHub repo you own that isn't in the folder yet.
#
#   autosync.ps1                 full sync: commit -> pull -> push -> clone new repos
#   autosync.ps1 -Shutdown       fast mode for shutdown: commit + push only, no pulls/clones
#   autosync.ps1 -Only "Name"    sync just that one project folder
#   autosync.ps1 -Mode commit    only commit (no pull/push/clone)
#   autosync.ps1 -Mode pull      only pull (no commit/push/clone)
#
# Settings: config.json next to this script (Project Hub edits it for you).
# Log:      autosync.log next to this script.

param([switch]$Shutdown, [string]$Only = "", [ValidateSet("full", "commit", "pull")][string]$Mode = "full")

$LogFile    = Join-Path $PSScriptRoot "autosync.log"
$LockFile   = Join-Path $PSScriptRoot "autosync.lock"
$ConfigFile = Join-Path $PSScriptRoot "config.json"

# ---- settings (defaults, overridden by config.json)
$cfg = [ordered]@{
    projectsDir  = Join-Path $env:USERPROFILE "Roblox Projects"
    githubUser   = ""   # empty = whoever is logged in to the GitHub CLI
    pull         = $true
    push         = $true
    cloneNew     = $true
    maxFileMB    = 50
    commitPrefix = "auto"
    exclude      = @()
}
if (Test-Path $ConfigFile) {
    try {
        $j = Get-Content $ConfigFile -Raw | ConvertFrom-Json
        foreach ($k in @($cfg.Keys)) { if ($null -ne $j.$k) { $cfg[$k] = $j.$k } }
    } catch { }
}
$ProjectsDir = $cfg.projectsDir
if (-not (Test-Path $ProjectsDir)) { New-Item -ItemType Directory -Path $ProjectsDir -Force | Out-Null }
$Exclude = @($cfg.exclude | ForEach-Object { "$_".ToLower() })

function Write-Log($msg) {
    $line = "{0}  {1}" -f (Get-Date -Format "yyyy-MM-dd HH:mm:ss"), $msg
    Add-Content -Path $LogFile -Value $line -Encoding utf8
}

# Keep the log from growing forever (keep last 2000 lines)
if ((Test-Path $LogFile) -and (Get-Item $LogFile).Length -gt 500KB) {
    $tail = Get-Content $LogFile -Tail 2000
    Set-Content $LogFile $tail -Encoding utf8
}

# Only one run at a time. The lock is refreshed after every project, so it only counts as stale
# (a crashed run) when nothing has happened for 30 minutes, even if a sync runs much longer than that.
if (Test-Path $LockFile) {
    if ((Get-Date) - (Get-Item $LockFile).LastWriteTime -lt [TimeSpan]::FromMinutes(30)) {
        if (-not $Shutdown) { exit 0 }   # shutdown run goes ahead regardless
    }
}
Set-Content $LockFile $PID

$env:GIT_TERMINAL_PROMPT = "0"   # never hang waiting for a password prompt

function Invoke-Git($repo, [string[]]$gitArgs) {
    $out = & git -C $repo @gitArgs 2>&1 | ForEach-Object { "$_" } | Out-String
    return @{ Ok = ($LASTEXITCODE -eq 0); Out = $out.Trim() }
}

try {
    $label = if ($Shutdown) { "shutdown" } elseif ($Mode -ne "full") { $Mode } elseif ($Only) { "project" } else { "full" }
    Write-Log "---- sync start ($label) ----"
    $doCommit = $Mode -ne "pull"
    $doPull   = ($Mode -ne "commit") -and -not $Shutdown -and $cfg.pull
    $doPush   = ($Mode -eq "full") -and $cfg.push
    $doClone  = ($Mode -eq "full") -and -not $Shutdown -and -not $Only -and $cfg.cloneNew
    $knownRemotes = @{}

    foreach ($dir in Get-ChildItem $ProjectsDir -Directory) {
        $repo = $dir.FullName
        $name = $dir.Name
        if (-not (Test-Path (Join-Path $repo ".git"))) { continue }
        Set-Content $LockFile $PID   # heartbeat: this run is still alive

        # If git itself stops answering (e.g. the run's hidden console was closed), stop cleanly
        # instead of mislabelling every remaining project.
        if (-not (Invoke-Git $repo @("--version")).Out) {
            Write-Log "[$name] STOPPED: git stopped responding, the rest of this sync was skipped. The next sync will retry."
            break
        }

        # Leave git worktrees alone (tools/other sessions use them for in-progress work)
        if ((Invoke-Git $repo @("rev-parse", "--git-dir")).Out -match "/worktrees/") { continue }

        $rr = Invoke-Git $repo @("remote", "get-url", "origin")
        $remote = if ($rr.Ok) { $rr.Out } else { "" }
        if ($remote -match "github\.com[/:]([^/]+)/(.+?)(\.git)?$") { $knownRemotes[$Matches[2].ToLower()] = $true }

        if ($Only -and $name -ne $Only) { continue }
        if ($Exclude -contains $name.ToLower()) { continue }

        # Skip repos that are mid-merge/rebase or on a detached HEAD
        $gitDir = (Resolve-Path (Join-Path $repo (Invoke-Git $repo @("rev-parse", "--git-dir")).Out)).Path
        if ((Test-Path "$gitDir\MERGE_HEAD") -or (Test-Path "$gitDir\rebase-merge") -or (Test-Path "$gitDir\rebase-apply")) {
            Write-Log "[$name] SKIPPED: merge/rebase in progress - fix by hand"
            continue
        }
        # Only call it "detached" when git positively says so ("HEAD"); an empty answer means git failed.
        $head = Invoke-Git $repo @("rev-parse", "--abbrev-ref", "HEAD")
        if ($head.Ok -and $head.Out -eq "HEAD") { Write-Log "[$name] SKIPPED: detached HEAD"; continue }
        $branch = if ($head.Ok) { $head.Out } else { (Invoke-Git $repo @("branch", "--show-current")).Out }  # brand-new repo with no commits
        if (-not $branch) { Write-Log "[$name] SKIPPED: git could not read this repo ($($head.Out))"; continue }

        # 1. Commit local changes
        $status = if ($doCommit) { (Invoke-Git $repo @("status", "--porcelain")).Out } else { "" }
        if ($status) {
            Invoke-Git $repo @("add", "-A") | Out-Null
            # Never commit very big files (GitHub rejects >100 MB, and big pushes time out)
            $limit = [double]$cfg.maxFileMB * 1MB
            $staged = (Invoke-Git $repo @("diff", "--cached", "--name-only", "--diff-filter=AM", "-z")).Out -split "`0"
            foreach ($f in $staged) {
                if (-not $f) { continue }
                $full = Join-Path $repo $f
                if ((Test-Path -LiteralPath $full -PathType Leaf) -and (Get-Item -LiteralPath $full).Length -gt $limit) {
                    Invoke-Git $repo @("reset", "-q", "--", $f) | Out-Null
                    Write-Log ("[$name] NOT COMMITTED (too big, {0} MB): $f" -f [int]((Get-Item -LiteralPath $full).Length / 1MB))
                }
            }
            if ((Invoke-Git $repo @("diff", "--cached", "--name-only")).Out) {
                $msg = "{0}: {1}" -f $cfg.commitPrefix, (Get-Date -Format "yyyy-MM-dd HH:mm")
                $c = Invoke-Git $repo @("commit", "-m", $msg)
                if ($c.Ok) { Write-Log "[$name] committed" } else { Write-Log "[$name] COMMIT FAILED: $($c.Out)"; continue }
            }
        }

        if (-not $remote) { continue }   # local-only repo, nothing more to do
        if (-not (Invoke-Git $repo @("rev-parse", "--verify", "-q", "HEAD")).Ok) { continue }   # empty repo, nothing to push yet

        # 2. Pull (rebase our local commits on top of GitHub's)
        $upstream = (Invoke-Git $repo @("rev-parse", "--abbrev-ref", "@{u}")).Ok
        if ($doPull -and $upstream) {
            $p = Invoke-Git $repo @("pull", "--rebase", "--autostash")
            if (-not $p.Ok) {
                Invoke-Git $repo @("rebase", "--abort") | Out-Null
                Write-Log "[$name] PULL CONFLICT - left as is, not pushed. Fix by hand. $($p.Out)"
                continue
            }
            if ($p.Out -notmatch "up to date") { Write-Log "[$name] pulled" }
        }

        # 3. Push if we have commits GitHub doesn't
        if (-not $doPush) { continue }
        if ($upstream) {
            $ahead = (Invoke-Git $repo @("rev-list", "--count", "@{u}..HEAD")).Out
            if ([int]$ahead -gt 0) {
                $ps = Invoke-Git $repo @("push")
                if ($ps.Ok) { Write-Log "[$name] pushed $ahead commit(s)" } else { Write-Log "[$name] PUSH FAILED: $($ps.Out)" }
            }
        } else {
            $ps = Invoke-Git $repo @("push", "-u", "origin", $branch)
            if ($ps.Ok) { Write-Log "[$name] pushed new branch $branch" } else { Write-Log "[$name] PUSH FAILED: $($ps.Out)" }
        }
    }

    # 4. Clone GitHub repos you own that aren't in the folder yet (needs: gh auth login)
    if ($doClone) {
        $gh = (Get-Command gh -ErrorAction SilentlyContinue).Source
        if (-not $gh -and (Test-Path "C:\Program Files\GitHub CLI\gh.exe")) { $gh = "C:\Program Files\GitHub CLI\gh.exe" }
        if ($gh) {
            $ghArgs = @("repo", "list")
            if ($cfg.githubUser) { $ghArgs += $cfg.githubUser }
            $json = & $gh @ghArgs --limit 500 --json name,url,isArchived,isFork 2>&1
            if ($LASTEXITCODE -eq 0) {
                foreach ($r in ($json | ConvertFrom-Json)) {
                    if ($r.isArchived -or $r.isFork) { continue }
                    if ($knownRemotes.ContainsKey($r.name.ToLower())) { continue }
                    if ($Exclude -contains $r.name.ToLower()) { continue }
                    $target = Join-Path $ProjectsDir $r.name
                    if (Test-Path $target) { Write-Log "[clone] SKIPPED $($r.name): folder already exists"; continue }
                    $out = & git clone "$($r.url).git" $target 2>&1 | Out-String
                    if ($LASTEXITCODE -eq 0) { Write-Log "[clone] cloned new repo $($r.name)" } else { Write-Log "[clone] FAILED $($r.name): $out" }
                }
            } else {
                Write-Log "[clone] gh repo list failed (run 'gh auth login'): $json"
            }
        } else {
            Write-Log "[clone] skipped: GitHub CLI (gh) not installed"
        }
    }

    Write-Log "---- sync done ----"
}
finally {
    Remove-Item $LockFile -ErrorAction SilentlyContinue
}
