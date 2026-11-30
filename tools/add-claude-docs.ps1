# Run from the project root:
#   powershell -ExecutionPolicy Bypass -File .\add-claude-docs.ps1
# Creates .claude-local/ (notes for Claude, never committed) and gitignores it.
# Do NOT put secrets (Stripe secret keys, Supabase service keys) in these files.

$ErrorActionPreference = "Stop"
$Root = (Get-Location).Path
$Utf8NoBom = New-Object System.Text.UTF8Encoding($false)
$Dir = Join-Path $Root ".claude-local"
New-Item -ItemType Directory -Path $Dir -Force | Out-Null

function Write-Doc($name, $content) {
    $path = Join-Path $Dir $name
    if (Test-Path $path) { Write-Host "  skipped (exists)  $name" -ForegroundColor Yellow; return }
    [System.IO.File]::WriteAllText($path, ($content -replace "`r`n","`n"), $Utf8NoBom)
    Write-Host "  created           $name" -ForegroundColor Green
}

Write-Doc "PROJECT.md" @'
# Castle Go: project overview (local notes for Claude)

Working copy: C:\Users\danyl\Downloads\Castle-Go-main\Castle-Go-main
Remote: https://github.com/OperationsResearchBit/Castle-Go  (branch: main)
Shell: Windows PowerShell 5.1 (not git bash). Python 3.10.

## Layout
- web/     browser game: index.html, js/ (database, stripe-config, payment-widget, premium, battle), py/ (game-engine, ai_easy, ai_medium) loaded by PyScript
- server/  FastAPI WebSocket matchmaking server (config, players, engine, bots, matchmaker, rooms, main), tests/test_flow.py
- mobile/  Capacitor + Android (package.json, capacitor.config.json with webDir ../web, android/)
- docs/    DEPLOYMENT.md, CHANGELOG.md
- tools/   setup-server.ps1, reorganize.ps1
- .github/workflows/pages.yml  publishes web/ to GitHub Pages
- Root should contain only README.md (plus hidden dotfiles).

## Stack
- Client: Tailwind CDN, PyScript 2024.11.1, Supabase JS (lobby-code multiplayer), Stripe pricing table
- Payments: separate PaymentsCart repo (payment-widget.js loaded from github.io), Firebase/Stripe backend (code not yet shared)
- Mobile: Capacitor 8, appId com.operationsresearchbit.castlego

## Commands (from repo root)
  .\server\.venv\Scripts\Activate.ps1
  uvicorn server.main:app --host 0.0.0.0 --port 8000
  python server\tests\test_flow.py        # second window, venv active
  git add -A; git commit -m "msg"; git push origin main
Use 127.0.0.1, not localhost, in ws URLs (avoids a ~2s IPv6 delay on Windows).
'@

Write-Doc "RULES.md" @'
# Castle Go rules (from web/py/game-engine.py)

Board 9x9. Each player: 3 knights. Seat 0 = Amber (B) moves first, seat 1 = Cyan (W).
Classic start: B knights (0,1)(1,0)(1,2); W knights (8,7)(7,8)(7,6).

Phase 1 (Maneuvers): alternate; move a knight (chess knight move) onto an EMPTY unblocked cell, which becomes your ringfort.
  A player with no legal move passes. When neither can move, Phase 2 begins (current_turn stays with the last mover).
Phase 2 (Battle): turn = (1) knight move (not onto own knight; may capture an enemy knight or take an enemy fort),
  then (2) a mandatory bridge between two ADJACENT cells you own with no existing bridge. If no bridge is possible the turn ends.
Win: capture all enemy knights (immediate), or when neither side has any action, fewer kingdoms wins (kingdom = group of own cells linked by bridges; equal = draw).
Premium maps: twin_rivers, highland_siege (blocked cells). Online matchmaking = classic only for now.

Known issues / planned fixes
- Games can run forever (knights almost always can move): add a Phase 2 turn cap (150) -> kingdom count.
- Rules are duplicated in ai_easy.py / ai_medium.py: move to shared pure functions (planned web/py/castle_rules.py).
- replay_log inside to_dict() grows every sync.
- Check file encoding: pasted text showed mojibake (a-circumflex sequences) where em dash and knight symbol should be.
'@

Write-Doc "STATUS.md" @'
# Status

Done
- Matchmaking server works: Battle -> match with humans or bot backfill after 3.0s (test_flow.py passes: ~3.3s solo, ~0.2s pair).
- Repo reorganized into web/ server/ mobile/ docs/ tools/ and pushed (commit 560c16a).
- Working folder is the Downloads clone with .git (clean).

Next
1. Real CastleGoEngine on the server (server-validated actions; 1v1 only, classic map, 150-turn cap).
2. Battle button in web/index.html wired to web/js/battle.js (online mode sends actions, redraws from server state).
3. Settings -> Pages -> Source = GitHub Actions (one-time) and verify live site.
4. Firebase: user has code there but has not shared it; unknown whether it holds payments only or game logic.
5. Deploy server to a public wss:// host before the Android build.
'@

Write-Doc "DECISIONS.md" @'
# Decisions and defaults

- 1v1 only for online play; 2v2 needs new rules (not designed).
- Server is authoritative; clients send actions, never state.
- Actions: {"kind":"move","knight":i,"to":[r,c]} and {"kind":"bridge","a":[r,c],"b":[r,c]}.
- winner_team: 0 = Amber, 1 = Cyan, -1 = draw.
- Single uvicorn worker (rooms are in memory). Move to Redis only when scaling.
- Android needs wss:// (cleartext blocked in release builds).
- Never edit these files with Get-Content | Set-Content on PowerShell 5.1 (encoding damage); use VS Code or UTF-8 aware tools.
'@

# ---- .gitignore --------------------------------------------------------------
$gitignore = Join-Path $Root ".gitignore"
$wanted = @(".claude-local/", "CLAUDE.local.md")
$existing = @()
if (Test-Path $gitignore) { $existing = Get-Content $gitignore }
$missing = $wanted | Where-Object { $existing -notcontains $_ }
if ($missing) {
    Add-Content -Path $gitignore -Value $missing
    Write-Host "  updated           .gitignore" -ForegroundColor Green
}

Write-Host "`nDone. Check with:  git status   (.claude-local should NOT appear)`n" -ForegroundColor Cyan
