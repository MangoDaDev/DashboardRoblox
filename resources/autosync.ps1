# AutoSync-Version: 9
# AutoSync - commits, pulls and pushes every git repo in your projects folder,
# and clones any GitHub repo you own that isn't in the folder yet.
#
#   autosync.ps1                 full sync: commit -> pull -> push -> clone new repos
#   autosync.ps1 -Shutdown       fast mode for shutdown: commit + push only, no pulls/clones
#   autosync.ps1 -Only "Name"    sync just that one project folder
#   autosync.ps1 -Mode commit    only commit (no pull/push/clone)
#   autosync.ps1 -Mode pull      only pull (no commit/push/clone)
#
# Built to keep going on its own:
#   - every git command has a time limit, so one stuck push can't freeze the run
#   - git output is read straight from the process (works even if the hidden console is gone)
#   - each project is isolated: an error in one never stops the others
#   - stale lock files from crashed runs are cleaned up automatically
#   - network steps (fetch/pull/push/repo list) retry once
#   - it only pulls when GitHub has something new, so in-progress edits are left alone
#   - on a pull conflict your commits are still pushed to a backup branch, so they're safe on GitHub
#   - what it's doing right now is written to status.json, so Project Hub can show it live
#
# Settings: config.json next to this script (Project Hub edits it for you).
# Log:      autosync.log next to this script.
# Live:     status.json next to this script (only while a sync is running).

param([switch]$Shutdown, [string]$Only = "", [ValidateSet("full", "commit", "pull")][string]$Mode = "full")

$ErrorActionPreference = "Continue"
$LogFile    = Join-Path $PSScriptRoot "autosync.log"
$LockFile   = Join-Path $PSScriptRoot "autosync.lock"
$ConfigFile = Join-Path $PSScriptRoot "config.json"
$StatusFile = Join-Path $PSScriptRoot "status.json"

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
$Exclude = @($cfg.exclude | ForEach-Object { "$_".ToLower() })

function Write-Log($msg) {
    $line = "{0}  {1}" -f (Get-Date -Format "yyyy-MM-dd HH:mm:ss"), $msg
    for ($i = 0; $i -lt 5; $i++) {   # the app may be reading the log at the same moment
        try { [System.IO.File]::AppendAllText($LogFile, $line + "`r`n", [System.Text.Encoding]::UTF8); return } catch { Start-Sleep -Milliseconds 200 }
    }
}

# Keep the log from growing forever (keep last 3000 lines)
try {
    if ((Test-Path $LogFile) -and (Get-Item $LogFile).Length -gt 800KB) {
        $tail = Get-Content $LogFile -Tail 3000
        Set-Content $LogFile $tail -Encoding utf8
    }
} catch { }

# ---- one run at a time. The lock is refreshed after every project ("heartbeat"), so it only counts as
# stale when a run has made no progress for 30 minutes; then that stuck run is stopped and we take over.
$label = if ($Shutdown) { "shutdown" } elseif ($Mode -ne "full") { $Mode } elseif ($Only) { "project" } else { "full" }
$LockText = "$PID $label"
# Project Hub reads the lock while we run. Set-Content fails if anyone has the file open, which used to end the
# whole sync, so share the file, retry briefly, and never throw: a missed heartbeat is harmless.
function Write-Lock {
    $bytes = [System.Text.Encoding]::ASCII.GetBytes($LockText + "`r`n")
    for ($i = 0; $i -lt 10; $i++) {
        $fs = $null
        try {
            $fs = New-Object System.IO.FileStream($LockFile, [System.IO.FileMode]::Create, [System.IO.FileAccess]::Write, [System.IO.FileShare]"ReadWrite, Delete")
            $fs.Write($bytes, 0, $bytes.Length)
            return
        } catch { Start-Sleep -Milliseconds 50 } finally { if ($fs) { $fs.Dispose() } }
    }
}

# ---- live status for Project Hub: what this run is doing right now. Never allowed to break the sync.
$RunStart = Get-Date
$script:StIndex = 0; $script:StTotal = 0; $script:StProject = ""; $script:StStep = "start"; $script:StDetail = ""
$Utf8NoBom = New-Object System.Text.UTF8Encoding $false
function Set-Status([string]$step, [string]$project = $script:StProject, [string]$detail = "") {
    $script:StStep = $step; $script:StProject = $project; $script:StDetail = $detail
    try {
        $o = [ordered]@{ pid = $PID; mode = $label; only = $Only; startedAt = $RunStart.ToString("o"); updatedAt = (Get-Date).ToString("o")
                         index = $script:StIndex; total = $script:StTotal; project = $project; step = $step; detail = $detail }
        [System.IO.File]::WriteAllText($StatusFile, ($o | ConvertTo-Json -Compress), $Utf8NoBom)
    } catch { }
}
if (Test-Path $LockFile) {
    $age = (Get-Date) - (Get-Item $LockFile).LastWriteTime
    $parts = "$(Get-Content $LockFile -ErrorAction SilentlyContinue | Select-Object -First 1)" -split ' '
    $oldPid = 0; [void][int]::TryParse($parts[0], [ref]$oldPid)
    $oldLabel = if ($parts.Count -gt 1) { $parts[1] } else { "" }
    $oldAlive = $oldPid -and $oldPid -ne $PID -and (Get-Process -Id $oldPid -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -match 'powershell|pwsh' })
    if ($oldAlive -and $Shutdown) {
        # Project Hub and the shutdown task can both start a shutdown sync; one is enough.
        # If the other run IS a shutdown sync, wait for it to finish so whoever started us knows it's done.
        if ($oldLabel -eq "shutdown") {
            for ($i = 0; $i -lt 96 -and (Get-Process -Id $oldPid -ErrorAction SilentlyContinue); $i++) { Start-Sleep -Seconds 5 }
            exit 0
        }
        # A normal sync is mid-way: let it finish (up to 4 minutes), then do the shutdown sync.
        for ($i = 0; $i -lt 48 -and (Get-Process -Id $oldPid -ErrorAction SilentlyContinue); $i++) { Start-Sleep -Seconds 5 }
    } elseif ($oldAlive -and $age -lt [TimeSpan]::FromMinutes(30)) {
        exit 0   # another sync is running fine
    } elseif ($oldAlive) {
        try { Stop-Process -Id $oldPid -Force -ErrorAction Stop; Write-Log "[autosync] stopped a stuck sync that made no progress for 30 minutes" } catch { }
    }
}
Write-Lock

# ---- find git and gh once
$GitExe = (Get-Command git -ErrorAction SilentlyContinue).Source
if (-not $GitExe) {
    $GitExe = @("$env:LOCALAPPDATA\Programs\Git\cmd\git.exe", "$env:ProgramFiles\Git\cmd\git.exe", "${env:ProgramFiles(x86)}\Git\cmd\git.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
}
$GhExe = (Get-Command gh -ErrorAction SilentlyContinue).Source
if (-not $GhExe -and (Test-Path "$env:ProgramFiles\GitHub CLI\gh.exe")) { $GhExe = "$env:ProgramFiles\GitHub CLI\gh.exe" }

# Runs a program with a time limit and reads its output directly (no console needed).
function Invoke-Proc([string]$exe, [string[]]$argv, [int]$TimeoutSec = 300) {
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $exe
    $psi.Arguments = ($argv | ForEach-Object {
        $a = "$_"
        if ($a -eq "") { '""' }
        elseif ($a -notmatch '[\s"]') { $a }
        else { '"' + (($a -replace '(\\*)"', '$1$1\"') -replace '(\\+)$', '$1$1') + '"' }
    }) -join ' '
    $psi.UseShellExecute = $false
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $psi.CreateNoWindow = $true
    $psi.StandardOutputEncoding = [System.Text.Encoding]::UTF8
    $psi.StandardErrorEncoding = [System.Text.Encoding]::UTF8
    $psi.EnvironmentVariables["GIT_TERMINAL_PROMPT"] = "0"   # never wait for a password prompt
    $psi.EnvironmentVariables["GCM_INTERACTIVE"] = "never"
    try { $p = [System.Diagnostics.Process]::Start($psi) } catch { return @{ Ok = $false; Out = ""; Err = "could not start $exe"; All = "could not start $exe" } }
    $o = $p.StandardOutput.ReadToEndAsync()
    $e = $p.StandardError.ReadToEndAsync()
    if (-not $p.WaitForExit($TimeoutSec * 1000)) {
        try { $p.Kill() } catch { }
        return @{ Ok = $false; Out = ""; Err = "timed out after $TimeoutSec seconds"; All = "timed out after $TimeoutSec seconds"; TimedOut = $true }
    }
    $p.WaitForExit()
    $out = $o.Result.Trim(); $err = $e.Result.Trim()
    return @{ Ok = ($p.ExitCode -eq 0); Out = $out; Err = $err; All = ("$out`n$err").Trim() }
}
function Invoke-Git($repo, [string[]]$gitArgs, [int]$TimeoutSec = 300) { Invoke-Proc $GitExe (@("-C", $repo) + $gitArgs) $TimeoutSec }
# Network steps get one retry after a short wait.
function Invoke-GitNet($repo, [string[]]$gitArgs) {
    $r = Invoke-Git $repo $gitArgs 900
    if (-not $r.Ok -and $r.All -notmatch 'CONFLICT|could not apply|rejected|non-fast-forward') {
        $was = $script:StStep, $script:StDetail
        Set-Status "retry" $script:StProject $was[0]
        Start-Sleep -Seconds 20
        Set-Status $was[0] $script:StProject $was[1]
        $r = Invoke-Git $repo $gitArgs 900
    }
    return $r
}
function Short($s) { ("$s" -split "`n" | Where-Object { $_.Trim() } | Select-Object -Last 2) -join " " }

try {

    Write-Log "---- sync start ($label) ----"
    if (-not $GitExe) { Write-Log "[autosync] STOPPED: git is not installed or can't be found"; return }
    if (-not (Test-Path $ProjectsDir)) { New-Item -ItemType Directory -Path $ProjectsDir -Force | Out-Null }
    $doCommit = $Mode -ne "pull"
    $doPull   = ($Mode -ne "commit") -and -not $Shutdown -and $cfg.pull
    $doPush   = ($Mode -eq "full") -and $cfg.push
    $doClone  = ($Mode -eq "full") -and -not $Shutdown -and -not $Only -and $cfg.cloneNew
    $knownRemotes = @{}
    $machine = ($env:COMPUTERNAME -replace '[^A-Za-z0-9-]', '').ToLower()

    $repoDirs = @(Get-ChildItem $ProjectsDir -Directory | Where-Object { Test-Path (Join-Path $_.FullName ".git") })
    # How many projects this run will actually work on (for "3 of 12" in Project Hub)
    $script:StTotal = @($repoDirs | Where-Object {
        (Test-Path (Join-Path $_.FullName ".git") -PathType Container) -and (-not $Only -or $_.Name -eq $Only) -and ($Exclude -notcontains $_.Name.ToLower())
    }).Count
    Set-Status "start" ""

    # 0. Check GitHub for every project at once (6 at a time) instead of one by one: that network wait is most
    # of a sync. Fetching never touches your files, so the per-project steps below stay one at a time and only
    # fetch again for a project whose check failed here (with the usual retry).
    $Prefetched = @{}
    if ($doPull) {
        $todo = New-Object System.Collections.Queue
        foreach ($dir in $repoDirs) {
            if ($Only -and $dir.Name -ne $Only) { continue }
            if ($Exclude -contains $dir.Name.ToLower()) { continue }
            if (-not (Test-Path (Join-Path $dir.FullName ".git") -PathType Container)) { continue }
            if ((Invoke-Git $dir.FullName @("remote", "get-url", "origin") 30).Ok) { $todo.Enqueue($dir) }
        }
        if ($todo.Count -gt 1) {
            Set-Status "prefetch" "" "$($todo.Count)"
            $running = @()
            $deadline = (Get-Date).AddMinutes(15)
            $lastBeat = Get-Date
            while (($todo.Count -or $running.Count) -and (Get-Date) -lt $deadline) {
                while ($todo.Count -and $running.Count -lt 6) {
                    $d = $todo.Dequeue()
                    $psi = New-Object System.Diagnostics.ProcessStartInfo
                    $psi.FileName = $GitExe
                    $psi.Arguments = "-C `"$($d.FullName)`" fetch --quiet origin"
                    $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true
                    $psi.RedirectStandardOutput = $true; $psi.RedirectStandardError = $true
                    $psi.EnvironmentVariables["GIT_TERMINAL_PROMPT"] = "0"
                    $psi.EnvironmentVariables["GCM_INTERACTIVE"] = "never"
                    try {
                        $pr = [System.Diagnostics.Process]::Start($psi)
                        $running += ,@{ Name = $d.Name; P = $pr; O = $pr.StandardOutput.ReadToEndAsync(); E = $pr.StandardError.ReadToEndAsync() }
                    } catch { }
                }
                Start-Sleep -Milliseconds 100
                $still = @()
                foreach ($r in $running) {
                    if ($r.P.HasExited) { if ($r.P.ExitCode -eq 0) { $Prefetched[$r.Name] = $true } }
                    else { $still += ,$r }
                }
                $running = $still
                if (((Get-Date) - $lastBeat).TotalSeconds -ge 5) { Write-Lock; $lastBeat = Get-Date }   # heartbeat
            }
            foreach ($r in $running) { try { $r.P.Kill() } catch { } }   # stuck: the per-project step fetches it again
        }
    }

    foreach ($dir in $repoDirs) {
        $repo = $dir.FullName
        $name = $dir.Name
        Write-Lock   # heartbeat: this run is still making progress

        try {
            # Leave git worktrees alone (tools/other sessions use them for in-progress work)
            $gd = Invoke-Git $repo @("rev-parse", "--git-dir")
            if (-not $gd.Ok) { Write-Log "[$name] SKIPPED: git could not read this repo ($(Short $gd.All))"; continue }
            if ($gd.Out -match "/worktrees/") { continue }

            $rr = Invoke-Git $repo @("remote", "get-url", "origin")
            $remote = if ($rr.Ok) { $rr.Out } else { "" }
            if ($remote -match "github\.com[/:]([^/]+)/(.+?)(\.git)?$") { $knownRemotes[$Matches[2].ToLower()] = $true }

            if ($Only -and $name -ne $Only) { continue }
            if ($Exclude -contains $name.ToLower()) { continue }
            $script:StIndex++
            Set-Status "check" $name

            $gitDir = (Resolve-Path (Join-Path $repo $gd.Out)).Path

            # A git lock file left behind by a crash blocks every commit; clear it if it's old.
            $idxLock = Join-Path $gitDir "index.lock"
            if ((Test-Path $idxLock) -and ((Get-Date) - (Get-Item $idxLock).LastWriteTime -gt [TimeSpan]::FromMinutes(10))) {
                Remove-Item $idxLock -Force -ErrorAction SilentlyContinue
                Write-Log "[$name] cleared a leftover git lock file"
            }

            if ((Test-Path "$gitDir\MERGE_HEAD") -or (Test-Path "$gitDir\rebase-merge") -or (Test-Path "$gitDir\rebase-apply")) {
                Write-Log "[$name] SKIPPED: merge/rebase in progress - fix by hand"
                continue
            }
            # Only call it "detached" when git positively says so.
            $head = Invoke-Git $repo @("rev-parse", "--abbrev-ref", "HEAD")
            if ($head.Ok -and $head.Out -eq "HEAD") { Write-Log "[$name] SKIPPED: detached HEAD"; continue }
            $branch = if ($head.Ok) { $head.Out } else { (Invoke-Git $repo @("branch", "--show-current")).Out }   # brand-new repo with no commits
            if (-not $branch) { Write-Log "[$name] SKIPPED: git could not read this repo ($(Short $head.All))"; continue }

            # 1. Commit local changes
            $status = if ($doCommit) { Invoke-Git $repo @("status", "--porcelain") 600 } else { @{ Ok = $true; Out = "" } }
            if (-not $status.Ok) { Write-Log "[$name] SKIPPED: git status failed ($(Short $status.All))"; continue }
            if ($status.Out) {
                Set-Status "commit" $name "$(@($status.Out -split "`n" | Where-Object { $_.Trim() }).Count)"
                $add = Invoke-Git $repo @("add", "-A") 900
                if (-not $add.Ok) { Write-Log "[$name] COMMIT FAILED: $(Short $add.All)"; continue }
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
                    $c = Invoke-Git $repo @("commit", "-q", "-m", $msg) 900
                    if ($c.Ok) { Write-Log "[$name] committed" } else { Write-Log "[$name] COMMIT FAILED: $(Short $c.All)"; continue }
                }
            }

            if (-not $remote) { continue }   # local-only repo, nothing more to do
            if (-not (Invoke-Git $repo @("rev-parse", "--verify", "-q", "HEAD")).Ok) { continue }   # empty repo, nothing to push yet

            # 2. Pull (rebase our local commits on top of GitHub's)
            $upstream = (Invoke-Git $repo @("rev-parse", "--abbrev-ref", "@{u}")).Ok
            if ($doPull -and $upstream) {
                # Only pull when GitHub actually has something new. Pulling when nothing changed would set your
                # in-progress edits aside and put them back for no reason, which can clash if a file is mid-save.
                Set-Status "fetch" $name
                $f = if ($Prefetched.ContainsKey($name)) { @{ Ok = $true } } else { Invoke-GitNet $repo @("fetch", "--quiet", "origin") }
                if (-not $f.Ok) { Write-Log "[$name] PULL FAILED (will retry next sync): $(Short $f.All)"; continue }
                $behind = 0; [void][int]::TryParse((Invoke-Git $repo @("rev-list", "--count", "HEAD..@{u}")).Out, [ref]$behind)
                if ($behind -gt 0) { Set-Status "pull" $name "$behind" }
                $p = if ($behind -gt 0) { Invoke-GitNet $repo @("pull", "--rebase", "--autostash") } else { @{ Ok = $true; All = "up to date" } }
                $rebasing = (Test-Path "$gitDir\rebase-merge") -or (Test-Path "$gitDir\rebase-apply")
                if (-not $p.Ok -and -not $rebasing -and $p.All -match 'autostash') {
                    # The pull worked; only putting your unsaved edits back clashed. Git keeps them safe in its stash.
                    Write-Log "[$name] pulled, but your unsaved edits clashed with the new changes; they're kept in git stash (nothing lost)"
                    $p = @{ Ok = $true; All = "pulled" }
                }
                if (-not $p.Ok) {
                    Invoke-Git $repo @("rebase", "--abort") | Out-Null
                    if ($rebasing -or $p.All -match 'CONFLICT|could not apply') {
                        # Keep your commits safe on GitHub even though they can't be merged automatically.
                        $bk = "autosync-backup/$machine-$(Get-Date -Format 'yyyy-MM-dd')"
                        Set-Status "backup" $name $bk
                        $b = Invoke-GitNet $repo @("push", "--force", "origin", "HEAD:refs/heads/$bk")
                        $safe = if ($b.Ok) { "your commits are backed up on GitHub branch $bk" } else { "backup push failed too" }
                        Write-Log "[$name] PULL CONFLICT - not merged, $safe. Fix by hand. $(Short $p.All)"
                    } else {
                        Write-Log "[$name] PULL FAILED (will retry next sync): $(Short $p.All)"
                    }
                    continue
                }
                if ($p.All -notmatch "up to date") { Write-Log "[$name] pulled" }
            }

            # 3. Push if we have commits GitHub doesn't
            if (-not $doPush) { continue }
            if ($upstream) {
                $ahead = 0; [void][int]::TryParse((Invoke-Git $repo @("rev-list", "--count", "@{u}..HEAD")).Out, [ref]$ahead)
                if ($ahead -gt 0) {
                    Set-Status "push" $name "$ahead"
                    $ps = Invoke-GitNet $repo @("push")
                    if ($ps.Ok) { Write-Log "[$name] pushed $ahead commit(s)" } else { Write-Log "[$name] PUSH FAILED: $(Short $ps.All)" }
                }
            } else {
                Set-Status "pushbranch" $name $branch
                $ps = Invoke-GitNet $repo @("push", "-u", "origin", $branch)
                if ($ps.Ok) { Write-Log "[$name] pushed new branch $branch" } else { Write-Log "[$name] PUSH FAILED: $(Short $ps.All)" }
            }
        } catch {
            Write-Log "[$name] ERROR: $($_.Exception.Message) - skipped this project, the rest of the sync carried on"
        }
    }

    # 4. Clone GitHub repos you own that aren't in the folder yet (needs: gh auth login)
    if ($doClone) {
        Write-Lock
        Set-Status "listrepos" ""
        if ($GhExe) {
            $ghArgs = @("repo", "list")
            if ($cfg.githubUser) { $ghArgs += $cfg.githubUser }
            $ghArgs += @("--limit", "500", "--json", "name,url,isArchived,isFork")
            $list = Invoke-Proc $GhExe $ghArgs 120
            if (-not $list.Ok) { Start-Sleep -Seconds 20; $list = Invoke-Proc $GhExe $ghArgs 120 }   # one retry for network blips
            if ($list.Ok) {
                foreach ($r in ($list.Out | ConvertFrom-Json)) {
                    if ($r.isArchived -or $r.isFork) { continue }
                    if ($knownRemotes.ContainsKey($r.name.ToLower())) { continue }
                    if ($Exclude -contains $r.name.ToLower()) { continue }
                    $target = Join-Path $ProjectsDir $r.name
                    if (Test-Path $target) { Write-Log "[clone] SKIPPED $($r.name): folder already exists"; continue }
                    Write-Lock
                    Set-Status "clone" $r.name
                    $cl = Invoke-Proc $GitExe @("clone", "$($r.url).git", $target) 3600
                    if ($cl.Ok) { Write-Log "[clone] cloned new repo $($r.name)" } else { Write-Log "[clone] FAILED $($r.name): $(Short $cl.All)" }
                }
            } else {
                Write-Log "[clone] gh repo list failed (run 'gh auth login'): $(Short $list.All)"
            }
        } else {
            Write-Log "[clone] skipped: GitHub CLI (gh) not installed"
        }
    }

    Write-Log "---- sync done ----"
}
catch {
    Write-Log "[autosync] ERROR: $($_.Exception.Message)"
    Write-Log "---- sync done ----"
}
finally {
    $mine = (Get-Content $LockFile -ErrorAction SilentlyContinue | Select-Object -First 1)
    if (("$mine" -split " ")[0] -eq "$PID") {
        Remove-Item $StatusFile -ErrorAction SilentlyContinue
        Remove-Item $LockFile -ErrorAction SilentlyContinue
    }
}
