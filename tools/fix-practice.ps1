# Run from the project ROOT:
#   powershell -ExecutionPolicy Bypass -File .\fix-practice.ps1
# Restores startAIGame() (deleted in commit 0b6afc5) as web/js/practice.js
# and loads it from web/index.html right after database.js.

$ErrorActionPreference = "Stop"
$Root = (Get-Location).Path
$Utf8NoBom = New-Object System.Text.UTF8Encoding($false)

$indexPath = Join-Path $Root "web\index.html"
if (-not (Test-Path $indexPath)) { Write-Host "web\index.html not found. Run from the project root." -ForegroundColor Red; exit 1 }

$practice = @'
// practice.js
// Restores startAIGame(), which was lost when index.html was rewritten.
// Elements that no longer exist on the page are treated as optional.

function startAIGame() {
  var nameInput = document.getElementById("ai_player_name");
  var playerName = nameInput ? nameInput.value.trim().toUpperCase() : "";
  if (!playerName) { alert("Please enter your name!"); return; }

  // The Python engine (PyScript) can take a moment to load.
  if (!window.pyInitAIGame) {
    var retryBtn = document.querySelector('button[onclick="startAIGame()"]');
    var originalText = retryBtn ? retryBtn.textContent : "";
    if (retryBtn) { retryBtn.textContent = "Loading... (wait 2 seconds)"; retryBtn.disabled = true; }

    setTimeout(function () {
      if (retryBtn) { retryBtn.textContent = originalText; retryBtn.disabled = false; }
      if (window.pyInitAIGame) {
        startAIGame();
      } else {
        alert("Game engine failed to load. Please refresh the page.");
      }
    }, 2000);
    return;
  }

  if (typeof resetSessionFlags === "function") resetSessionFlags();
  if (typeof myName !== "undefined") myName = playerName;

  var mapSelect = document.getElementById("ai_map_select");
  var mapId = mapSelect ? mapSelect.value : "classic";
  var mode = (typeof selectedAIMode !== "undefined") ? selectedAIMode : "easy";
  var color = (typeof selectedAIColor !== "undefined") ? selectedAIColor : "B";

  var premium = (typeof isPremium === "function") ? isPremium() : false;
  var colorInput = document.getElementById("ai_color_input");
  var avatarInput = document.getElementById("ai_avatar_input");
  var colorHex = (premium && colorInput) ? colorInput.value : null;
  var avatar = (premium && avatarInput) ? (avatarInput.value || null) : null;

  var prefix = document.getElementById("display_name_prefix");
  if (prefix) prefix.innerText = "Ruling as";
  var nameLabel = document.getElementById("display_name");
  if (nameLabel) nameLabel.innerText = playerName;
  var roomLabel = document.getElementById("display_room");
  if (roomLabel) roomLabel.innerText = "AI PRACTICE";

  document.getElementById("setup_screen").classList.add("hidden");
  document.getElementById("game_screen").classList.remove("hidden");

  try {
    window.pyInitAIGame(playerName, color, mode, mapId, colorHex, avatar);
  } catch (e) {
    alert("Failed to start game: " + e.message);
    document.getElementById("setup_screen").classList.remove("hidden");
    document.getElementById("game_screen").classList.add("hidden");
    return;
  }

  // The leaderboard is a nice-to-have; never let it break the match.
  try {
    if (typeof fetchLeaderboard === "function") fetchLeaderboard();
    if (typeof listenToLeaderboard === "function") listenToLeaderboard();
  } catch (e) {
    console.warn("Leaderboard unavailable:", e);
  }
}
'@

$practicePath = Join-Path $Root "web\js\practice.js"
[System.IO.File]::WriteAllText($practicePath, ($practice -replace "`r`n", "`n"), $Utf8NoBom)
Write-Host "  created  web\js\practice.js" -ForegroundColor Green

$html = [System.IO.File]::ReadAllText($indexPath)
$anchor = '<script src="js/database.js"></script>'
$addition = $anchor + "`n    " + '<script src="js/practice.js"></script>'

if ($html.Contains('js/practice.js')) {
    Write-Host "  index.html already loads practice.js" -ForegroundColor Yellow
} elseif (-not $html.Contains($anchor)) {
    Write-Host "  Could not find the database.js script tag in index.html" -ForegroundColor Red
    exit 1
} else {
    $html = $html.Replace($anchor, $addition)
    [System.IO.File]::WriteAllText($indexPath, $html, $Utf8NoBom)
    Write-Host "  patched  web\index.html" -ForegroundColor Green
}

Write-Host "`nTest locally:" -ForegroundColor Cyan
Write-Host "  cd web; python -m http.server 5500   then open http://127.0.0.1:5500 (Ctrl+F5)"
