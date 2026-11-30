// TODO: replace these with your own Supabase project's URL and anon/public key
const SUPABASE_URL = "https://pnwxqyjxjzepbfyhrdpo.supabase.co";
const SUPABASE_KEY = "sb_publishable_TtfzT97UwdAoPAcN3uxReA_Cbo7wzHe";

const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

let myColor = null;
let myName = "";
let lobbyCode = "";
let lobbyRowId = null;
let isSpectating = false;

// Premium features: Conquest Mode + Replay viewer session flags
let inCampaignMode = false;
let currentCampaignLevel = null;
let inReplayMode = false;

let matchChannel = null;
let leaderboardChannel = null;
let activeGamesChannel = null;

let replaySnapshots = [];
let replayIndex = 0;
let replayTimer = null;

function cleanupMatchSubscriptions() {
    if (matchChannel) {
        supabaseClient.removeChannel(matchChannel);
        matchChannel = null;
    }
    if (leaderboardChannel) {
        supabaseClient.removeChannel(leaderboardChannel);
        leaderboardChannel = null;
    }
}

// Called at the top of every "enter a game/viewer" flow so stale state from
// a previous session (spectating, a campaign level, a replay) never bleeds
// into the next one.
function resetSessionFlags() {
    cleanupMatchSubscriptions();
    isSpectating = false;
    inCampaignMode = false;
    inReplayMode = false;
    stopReplayPlayback();
    const rc = document.getElementById("replay_controls");
    if (rc) rc.classList.add("hidden");
}

async function joinGame() {
    const name = document.getElementById("username_input").value.trim().toUpperCase();
    const lobby = document.getElementById("lobby_input").value.trim().toUpperCase();
    if (!name || !lobby) return alert("Ruler Name and Lobby Match Code are required fields!");

    if (!window.pyCreateInitialState) {
        return alert("Game engine still loading. Please wait a moment and try again.");
    }

    resetSessionFlags();

    const mapId = document.getElementById("mp_map_select") ? document.getElementById("mp_map_select").value : "classic";
    const premium = typeof isPremium === "function" ? isPremium() : false;
    const colorHex = premium && document.getElementById("mp_color_input") ? document.getElementById("mp_color_input").value : null;
    const avatar = premium && document.getElementById("mp_avatar_input") ? (document.getElementById("mp_avatar_input").value || null) : null;

    const { data: rows, error: selErr } = await supabaseClient
        .from('castle_go_matches')
        .select('*')
        .eq('lobby_code', lobby);

    if (selErr) return alert("Supabase error (no tables?): " + selErr.message);

    let row;

    if (!rows || rows.length === 0) {
        const initialStateJson = window.pyCreateInitialState(name, mapId, colorHex, avatar);
        const { data, error } = await supabaseClient
            .from('castle_go_matches')
            .insert([{ lobby_code: lobby, state: JSON.parse(initialStateJson) }])
            .select();
        if (error) return alert("Supabase pipeline rejection: " + error.message);
        if (!data || data.length === 0) return alert("Could not create the lobby. Please try again.");
        row = data[0];
        myColor = 'B';
    } else {
        row = rows[0];
        const state = row.state;
        if (state.players.B.name === name) {
            myColor = 'B';
        } else if (state.players.W.name === name) {
            myColor = 'W';
        } else if (!state.players.W.name) {
            state.players.W.name = name;
            state.players.W.color = colorHex;
            state.players.W.avatar = avatar;
            // Only write if the row hasn't changed since we read it (updated_at is
            // bumped on every write), so two people joining at once can't both
            // take the White seat and overwrite each other.
            const { data, error } = await supabaseClient
                .from('castle_go_matches')
                .update({ state: state })
                .eq('id', row.id)
                .eq('updated_at', row.updated_at)
                .select();
            if (error) return alert("Supabase pipeline rejection: " + error.message);
            if (!data || data.length === 0) {
                return alert("Someone else just joined or moved in that lobby. Please press Join again.");
            }
            row = data[0];
            myColor = 'W';
        } else {
            return alert("That lobby already has two rulers on the throne! Try a different lobby code.");
        }
    }

    myName = name;
    lobbyCode = lobby;
    lobbyRowId = row.id;

    document.getElementById("display_name_prefix").innerText = "Ruling as";
    document.getElementById("display_name").innerText = name;
    document.getElementById("display_room").innerText = lobby;
    document.getElementById("setup_screen").classList.add("hidden");
    document.getElementById("game_screen").classList.remove("hidden");

    window.pyRenderState(JSON.stringify(row.state), myColor, name);
    listenToMatch();
    fetchLeaderboard();
    listenToLeaderboard();
}

function listenToMatch() {
    matchChannel = supabaseClient.channel('match-' + lobbyRowId)
        .on('postgres_changes', {
            event: 'UPDATE',
            schema: 'public',
            table: 'castle_go_matches',
            filter: `id=eq.${lobbyRowId}`
        }, (payload) => {
            if (isSpectating) {
                window.pyWatchMatch(JSON.stringify(payload.new.state));
            } else {
                window.pyRenderState(JSON.stringify(payload.new.state), myColor, myName);
            }
        }).subscribe();
}

async function pushState(stateJson) {
    if (!lobbyRowId) return;
    const { error } = await supabaseClient.from('castle_go_matches').update({ state: JSON.parse(stateJson) }).eq('id', lobbyRowId);
    if (error) console.error("Could not sync move:", error.message);
}

// Saves the match result to the leaderboard, ships the recorded replay to
// the replays table (Premium: Replays feature), and — if this was a
// Conquest Mode battle the human player won — marks that level complete.
async function recordResult(resultJson) {
    const payload = JSON.parse(resultJson);
    payload.lobby_code = lobbyCode || (inCampaignMode ? "CONQUEST" : "AI PRACTICE");

    const replay = payload.replay;
    const mapId = payload.map_id;
    delete payload.replay;
    delete payload.map_id;

    const { error } = await supabaseClient.from('castle_go_results').insert([payload]);
    if (error) console.error("Could not record result:", error.message);

    if (replay && replay.length > 0) {
        const { error: replayErr } = await supabaseClient.from('castle_go_replays').insert([{
            lobby_code: payload.lobby_code,
            black_name: payload.black_name,
            white_name: payload.white_name,
            winner_name: payload.winner_name,
            map_id: mapId || "classic",
            snapshots: replay,
        }]);
        if (replayErr) console.error("Could not save replay (has the castle_go_replays table been created?):", replayErr.message);
    }

    if (inCampaignMode && currentCampaignLevel && payload.winner_name === myName) {
        markCampaignLevelComplete(currentCampaignLevel);
    }
}

async function fetchLeaderboard() {
    const { data, error } = await supabaseClient
        .from('castle_go_results')
        .select('*')
        .order('finished_at', { ascending: false });

    if (error) return;

    const stats = {};
    const touch = (name) => {
        if (!name) return;
        if (!stats[name]) stats[name] = { wins: 0, played: 0 };
    };

    data.forEach(row => {
        touch(row.black_name);
        touch(row.white_name);
        if (row.black_name) stats[row.black_name].played += 1;
        if (row.white_name) stats[row.white_name].played += 1;
        if (row.winner_name && row.winner_name !== 'draw' && stats[row.winner_name]) {
            stats[row.winner_name].wins += 1;
        }
    });

    const ranked = Object.entries(stats).sort((a, b) => b[1].wins - a[1].wins);

    const list = document.getElementById("leaderboard_list");
    if (ranked.length === 0) {
        list.innerHTML = '<div class="text-gray-500 py-3 text-center">No completed matches yet.</div>';
        return;
    }

    // Player names are user input: build the rows with textContent, never innerHTML.
    list.innerHTML = "";
    ranked.forEach(([name, s], i) => {
        const medal = i === 0 ? "🥇" : i === 1 ? "🥈" : i === 2 ? "🥉" : "·";
        const rowEl = document.createElement("div");
        rowEl.className = "grid grid-cols-3 py-2 text-xs items-center border-b border-gray-800/40";

        const nameEl = document.createElement("span");
        nameEl.className = "text-gray-300 truncate";
        nameEl.textContent = `${medal} ${name}`;

        const winsEl = document.createElement("span");
        winsEl.className = "text-emerald-400 font-black text-right";
        winsEl.textContent = s.wins;

        const playedEl = document.createElement("span");
        playedEl.className = "text-gray-500 text-right";
        playedEl.textContent = s.played;

        rowEl.appendChild(nameEl);
        rowEl.appendChild(winsEl);
        rowEl.appendChild(playedEl);
        list.appendChild(rowEl);
    });
}

function listenToLeaderboard() {
    leaderboardChannel = supabaseClient.channel('leaderboard-updates')
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'castle_go_results' }, () => {
            fetchLeaderboard();
        }).subscribe();
}

function leaveGame() {
    cleanupMatchSubscriptions();
    if (window.pyLeaveGame) window.pyLeaveGame();

    stopReplayPlayback();
    const rc = document.getElementById("replay_controls");
    if (rc) rc.classList.add("hidden");

    isSpectating = false;
    myColor = null;
    myName = "";
    lobbyCode = "";
    lobbyRowId = null;

    document.getElementById("game_screen").classList.add("hidden");

    if (inReplayMode) {
        inReplayMode = false;
        document.getElementById("replay_list_screen").classList.remove("hidden");
    } else if (inCampaignMode) {
        inCampaignMode = false;
        currentCampaignLevel = null;
        document.getElementById("campaign_screen").classList.remove("hidden");
        if (typeof renderCampaignLevels === "function") renderCampaignLevels();
    } else {
        showSetupCards();
        fetchActiveGames();
    }
}

function showSetupCards() {
    document.getElementById("setup_screen").classList.remove("hidden");
    document.getElementById("premium_card").classList.remove("hidden");
    document.getElementById("live_games_card").classList.remove("hidden");
    if (typeof applyPremiumUI === "function") applyPremiumUI();
}

async function watchGame(row) {
    if (!window.pyWatchMatch) {
        return alert("Game engine still loading. Please wait a moment and try again.");
    }

    // The row passed in is whatever the live-games list last rendered, which can
    // be several moves old. Fetch the current state so the viewer starts in sync.
    const { data: fresh, error: freshErr } = await supabaseClient
        .from('castle_go_matches')
        .select('*')
        .eq('id', row.id)
        .maybeSingle();
    if (freshErr) console.error("Could not refresh match before watching:", freshErr.message);
    if (fresh) row = fresh;

    resetSessionFlags();
    isSpectating = true;
    myColor = null;
    myName = "Spectator";
    lobbyCode = row.lobby_code;
    lobbyRowId = row.id;

    document.getElementById("display_name_prefix").innerText = "Spectating as";
    document.getElementById("display_name").innerText = "Spectator";
    document.getElementById("display_room").innerText = row.lobby_code;
    document.getElementById("setup_screen").classList.add("hidden");
    document.getElementById("game_screen").classList.remove("hidden");

    window.pyWatchMatch(JSON.stringify(row.state));
    listenToMatch();
    fetchLeaderboard();
    listenToLeaderboard();
}

// Every move in any match triggers a refetch, so responses can arrive out of
// order. Only the newest request is allowed to render.
let activeGamesRequestId = 0;

async function fetchActiveGames() {
    const container = document.getElementById("active_games_list");
    if (!container) return;
    const requestId = ++activeGamesRequestId;

    // Hide games nobody has touched recently (updated_at is bumped by a DB trigger on every move).
    const STALE_MINUTES = 30;
    const cutoff = new Date(Date.now() - STALE_MINUTES * 60 * 1000).toISOString();

    const { data, error } = await supabaseClient
        .from('castle_go_matches')
        .select('*')
        .gt('updated_at', cutoff)
        .order('updated_at', { ascending: false })
        .limit(30);

    if (requestId !== activeGamesRequestId) return;

    if (error) {
        container.innerHTML = '<div class="text-gray-500 text-xs py-3 text-center">Could not load live games.</div>';
        return;
    }

    const ongoing = (data || []).filter(row => row.state && !row.state.winner).slice(0, 12);

    if (ongoing.length === 0) {
        container.innerHTML = '<div class="text-gray-500 text-xs py-3 text-center">No live games right now.</div>';
        return;
    }

    container.innerHTML = "";
    ongoing.forEach(row => container.appendChild(buildGamePreviewCard(row)));
}

function buildGamePreviewCard(row) {
    const state = row.state;

    const wrap = document.createElement("div");
    wrap.className = "flex items-center gap-3 p-2 rounded-lg bg-gray-950 border border-gray-800 hover:border-cyan-500/50 transition cursor-pointer";
    wrap.onclick = () => watchGame(row);

    // Low-resolution 9x9 preview of the board — a quick colored-dot readout, not the full interactive board
    const grid = document.createElement("div");
    grid.className = "grid grid-cols-9 gap-[1px] bg-gray-900 p-1 rounded flex-shrink-0";
    grid.style.width = "54px";
    grid.style.height = "54px";
    for (let r = 0; r < 9; r++) {
        for (let c = 0; c < 9; c++) {
            const px = document.createElement("div");
            const owner = state.board[r][c];
            const blocked = (state.blocked || []).some(cell => cell[0] === r && cell[1] === c);
            px.style.backgroundColor = blocked ? "#334155"
                : owner === "B" ? (state.players.B.color || "#f59e0b")
                : owner === "W" ? (state.players.W.color || "#22d3ee")
                : "#1f2937";
            grid.appendChild(px);
        }
    }

    const info = document.createElement("div");
    info.className = "min-w-0 flex-1";

    const codeLine = document.createElement("div");
    codeLine.className = "text-xs font-mono text-cyan-400 font-bold truncate";
    codeLine.textContent = row.lobby_code;

    const bLine = document.createElement("div");
    bLine.className = "text-[11px] text-amber-300 truncate";
    bLine.textContent = (state.players.B.avatar || "🟠") + " " + (state.players.B.name || "waiting...");

    const wLine = document.createElement("div");
    wLine.className = "text-[11px] text-cyan-300 truncate";
    wLine.textContent = (state.players.W.avatar || "🟦") + " " + (state.players.W.name || "waiting...");

    const phaseLine = document.createElement("div");
    phaseLine.className = "text-[10px] text-gray-500 uppercase tracking-wide";
    phaseLine.textContent = state.phase === 1 ? "Phase 1: Maneuvers" : "Phase 2: Battle";

    info.appendChild(codeLine);
    info.appendChild(bLine);
    info.appendChild(wLine);
    info.appendChild(phaseLine);

    const watchBtn = document.createElement("div");
    watchBtn.className = "text-[10px] font-bold text-gray-500 uppercase tracking-wider flex-shrink-0";
    watchBtn.textContent = "Watch →";

    wrap.appendChild(grid);
    wrap.appendChild(info);
    wrap.appendChild(watchBtn);
    return wrap;
}

function listenToActiveGames() {
    activeGamesChannel = supabaseClient.channel('active-games-updates')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'castle_go_matches' }, () => {
            fetchActiveGames();
        }).subscribe();
}

// ============================================================
// Premium: Replays
// ============================================================

async function openReplayList() {
    document.getElementById("setup_screen").classList.add("hidden");
    document.getElementById("premium_card").classList.add("hidden");
    document.getElementById("live_games_card").classList.add("hidden");
    document.getElementById("replay_list_screen").classList.remove("hidden");
    await fetchReplayList();
}

function closeReplayListScreen() {
    document.getElementById("replay_list_screen").classList.add("hidden");
    showSetupCards();
}

async function fetchReplayList() {
    const container = document.getElementById("replay_list");
    container.innerHTML = '<div class="text-gray-500 text-xs py-3 text-center">Loading replays...</div>';

    const { data, error } = await supabaseClient
        .from('castle_go_replays')
        .select('*')
        .order('finished_at', { ascending: false })
        .limit(30);

    if (error) {
        container.innerHTML = '<div class="text-gray-500 text-xs py-3 text-center">Could not load replays. (Has the castle_go_replays table been created?)</div>';
        return;
    }
    if (!data || data.length === 0) {
        container.innerHTML = '<div class="text-gray-500 text-xs py-3 text-center">No replays saved yet. Finish a match to record one.</div>';
        return;
    }

    container.innerHTML = "";
    data.forEach(row => container.appendChild(buildReplayCard(row)));
}

function buildReplayCard(row) {
    const wrap = document.createElement("div");
    wrap.className = "flex items-center justify-between gap-3 p-3 rounded-lg bg-gray-950 border border-gray-800 hover:border-purple-500/50 transition cursor-pointer";
    wrap.onclick = () => openReplayViewer(row);

    const info = document.createElement("div");
    info.className = "min-w-0";
    const title = document.createElement("div");
    title.className = "text-xs font-mono text-purple-300 font-bold truncate";
    title.textContent = row.lobby_code || "Practice";
    const sub = document.createElement("div");
    sub.className = "text-[11px] text-gray-400 truncate";
    sub.textContent = (row.black_name || "?") + " vs " + (row.white_name || "?") + " — winner: " + (row.winner_name || "?");
    const moves = document.createElement("div");
    moves.className = "text-[10px] text-gray-600";
    moves.textContent = ((row.snapshots || []).length) + " moves recorded";
    info.appendChild(title);
    info.appendChild(sub);
    info.appendChild(moves);

    const watchBtn = document.createElement("div");
    watchBtn.className = "text-[10px] font-bold text-purple-400 uppercase tracking-wider flex-shrink-0";
    watchBtn.textContent = "▶ Watch";

    wrap.appendChild(info);
    wrap.appendChild(watchBtn);
    return wrap;
}

function openReplayViewer(row) {
    if (!window.pyWatchMatch) {
        return alert("Game engine still loading. Please wait a moment and try again.");
    }
    replaySnapshots = row.snapshots || [];
    replayIndex = 0;
    inReplayMode = true;

    document.getElementById("replay_list_screen").classList.add("hidden");
    document.getElementById("display_name_prefix").innerText = "Reviewing";
    document.getElementById("display_name").innerText = (row.black_name || "?") + " vs " + (row.white_name || "?");
    document.getElementById("display_room").innerText = row.lobby_code || "REPLAY";
    document.getElementById("game_screen").classList.remove("hidden");
    document.getElementById("replay_controls").classList.remove("hidden");

    renderReplayFrame();
}

function renderReplayFrame() {
    if (!replaySnapshots.length) return;
    replayIndex = Math.max(0, Math.min(replayIndex, replaySnapshots.length - 1));
    window.pyWatchMatch(JSON.stringify(replaySnapshots[replayIndex]));
    document.getElementById("replay_step_label").innerText = `Move ${replayIndex + 1} / ${replaySnapshots.length}`;
}

function replayStep(delta) {
    stopReplayPlayback();
    replayIndex += delta;
    renderReplayFrame();
}

function toggleReplayPlay() {
    const btn = document.getElementById("replay_play_btn");
    if (replayTimer) {
        stopReplayPlayback();
        return;
    }
    if (btn) btn.textContent = "⏸ Pause";
    replayTimer = setInterval(() => {
        if (replayIndex >= replaySnapshots.length - 1) {
            stopReplayPlayback();
            return;
        }
        replayIndex += 1;
        renderReplayFrame();
    }, 900);
}

function stopReplayPlayback() {
    if (replayTimer) {
        clearInterval(replayTimer);
        replayTimer = null;
    }
    const btn = document.getElementById("replay_play_btn");
    if (btn) btn.textContent = "▶ Play";
}

// ============================================================
// Premium: Quality of Life — full-screen play
// ============================================================

function toggleFullscreen() {
    if (typeof isPremium === "function" && !isPremium()) {
        alert("Full-screen play is a Premium feature. Activate Premium to enable it.");
        return;
    }
    if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch(() => {});
    } else {
        document.exitFullscreen().catch(() => {});
    }
}

fetchActiveGames();
listenToActiveGames();
