(function () {
  function getOnlineServerUrl() {
    return window.TETRIS_SERVER_URL || localStorage.getItem("tetris:server-url") || "http://localhost:3000";
  }
  const state = {
    user: GameStorage.getUser(),
    settings: GameStorage.getSettings(),
    mode: "home",
    versusRunning: false,
    aiRunning: false
  };

  const p1 = new TetrisEngine();
  const p2 = new TetrisEngine();
  const human = new TetrisEngine();
  const ai = new TetrisEngine();
  let aiPlan = null;
  let aiActionAcc = 0;
  let netSyncAcc = 0;
  let onlineRunning = false;
  let onlineGameplayStarted = false;
  let onlineMatchClosed = false;
  let rematchVoted = false;
  let peerRematchVoted = false;
  let resultCountdownTimer = null;
  let resultCountdownLeft = 20;
  let forceBackHomeTimer = null;
  let lastTime = performance.now();
  let network = null;
  let matchResultShown = false;
  let pauseMenuOpen = false;
  let pauseContext = "versus";
  let finishedBoards = {
    p1: false,
    p2: false,
    human: false,
    ai: false
  };
  let settingsToastTimer = null;
  const BOARD_SIZE_PRESET = {
    small: { cols: 8, rows: 16, block: 30 },
    medium: { cols: 10, rows: 20, block: 30 },
    large: { cols: 14, rows: 28, block: 24 }
  };
  const AUDIO_ASSETS = {
    bgm: "./assets/audio/bgm-loop.mp3",
    blockLand: "./assets/audio/block-land.wav",
    lineClear: "./assets/audio/line-clear.wav",
    buttonHover: "./assets/audio/button-hover.wav",
    buttonClick: "./assets/audio/button-click.wav"
  };
  const audio = {
    enabled: true,
    masterVolume: 0.7,
    bgmVolume: 0.7,
    bgm: null,
    sfxPool: {},
    unlockBound: false
  };

  function initNav() {
    document.querySelectorAll(".nav-btn").forEach((btn) => {
      btn.addEventListener("click", () => switchView(btn.dataset.view));
    });
  }

  function switchView(view) {
    const prevMode = state.mode;
    if (prevMode === "settings" && view !== "settings") {
      syncSettingsFormFromState();
      restoreAudioFromSavedSettings();
    }
    if (prevMode !== view) {
      destroyModeRoom(prevMode);
      setupModeRoom(view);
    }
    state.mode = view;
    document.querySelectorAll(".nav-btn").forEach((b) => b.classList.toggle("active", b.dataset.view === view));
    document.querySelectorAll(".view").forEach((v) => v.classList.remove("active"));
    const section = document.getElementById(`view-${view}`);
    if (section) section.classList.add("active");
    if (view === "settings") syncSettingsFormFromState();
    if (view === "rank") renderRanks();
  }

  function initHome() {
    UI.setText("current-nickname", state.user.nickname);
    document.getElementById("nickname-input").value = state.user.nickname === "游客" ? "" : state.user.nickname;
    document.getElementById("save-nickname").addEventListener("click", () => {
      const name = (document.getElementById("nickname-input").value || "").trim() || "游客";
      state.user.nickname = name;
      GameStorage.setUser(state.user);
      UI.setText("current-nickname", name);
    });

    document.getElementById("quick-versus").addEventListener("click", () => switchView("versus"));
    document.getElementById("quick-ai").addEventListener("click", () => switchView("ai"));
    document.getElementById("quick-online").addEventListener("click", () => {
      switchView("online");
      ensureNetwork();
    });
    document.getElementById("quick-settings").addEventListener("click", () => switchView("settings"));
  }

  function hideCountdown(id) {
    const el = document.getElementById(id);
    if (el) el.classList.add("hidden");
  }

  function resetVersusRoomState() {
    p1.reset(state.settings.speed);
    p2.reset(state.settings.speed);
    p1.paused = false;
    p2.paused = false;
    state.versusRunning = false;
    finishedBoards.p1 = false;
    finishedBoards.p2 = false;
    matchResultShown = false;
    setBoardOverlay("overlay-p1", false);
    setBoardOverlay("overlay-p2", false);
    hideCountdown("countdown-versus");
    updateVersusStartButton(false);
    UI.setText("versus-status", "等待开始");
  }

  function resetAiRoomState() {
    onlineRunning = false;
    onlineGameplayStarted = false;
    onlineMatchClosed = false;
    rematchVoted = false;
    peerRematchVoted = false;
    human.reset(state.settings.speed);
    ai.reset(state.settings.speed);
    human.paused = false;
    ai.paused = false;
    state.aiRunning = false;
    aiPlan = null;
    aiActionAcc = 0;
    netSyncAcc = 0;
    finishedBoards.human = false;
    finishedBoards.ai = false;
    matchResultShown = false;
    setBoardOverlay("overlay-human", false);
    setBoardOverlay("overlay-ai", false);
    hideCountdown("countdown-ai");
    updateAiStartButton();
    UI.setText("ai-status", "等待开始");
  }

  function resetOnlineRoomState() {
    onlineRunning = false;
    onlineGameplayStarted = false;
    onlineMatchClosed = false;
    rematchVoted = false;
    peerRematchVoted = false;
    human.reset(state.settings.speed);
    ai.reset(state.settings.speed);
    human.paused = false;
    ai.paused = false;
    state.aiRunning = false;
    aiPlan = null;
    aiActionAcc = 0;
    netSyncAcc = 0;
    finishedBoards.human = false;
    finishedBoards.ai = false;
    matchResultShown = false;
    setBoardOverlay("overlay-online-human", false);
    setBoardOverlay("overlay-online-peer", false);
    hideCountdown("countdown-online");
    UI.setText("online-status", "等待开始");
  }

  function destroyModeRoom(mode) {
    if (mode === "versus") resetVersusRoomState();
    if (mode === "ai") resetAiRoomState();
    if (mode === "online") {
      if (network) network.leaveRoom();
      resetOnlineRoomState();
    }
    setPauseModal(false);
    setResultModal(false);
  }

  function setupModeRoom(mode) {
    if (mode === "versus") resetVersusRoomState();
    if (mode === "ai") resetAiRoomState();
    if (mode === "online") {
      resetOnlineRoomState();
      ensureNetwork();
    }
  }

  function initSettings() {
    const masterVolumeEl = document.getElementById("setting-master-volume");
    const masterVolumeValueEl = document.getElementById("setting-master-volume-value");
    const bgmVolumeEl = document.getElementById("setting-bgm-volume");
    const bgmVolumeValueEl = document.getElementById("setting-bgm-volume-value");
    if (masterVolumeEl && masterVolumeValueEl) {
      masterVolumeEl.addEventListener("input", () => {
        masterVolumeValueEl.textContent = masterVolumeEl.value;
        applyLiveAudioFromSettingsForm();
      });
    }
    if (bgmVolumeEl && bgmVolumeValueEl) {
      bgmVolumeEl.addEventListener("input", () => {
        bgmVolumeValueEl.textContent = bgmVolumeEl.value;
        applyLiveAudioFromSettingsForm();
      });
    }
    const soundEl = document.getElementById("setting-sound");
    if (soundEl) {
      soundEl.addEventListener("change", () => {
        applyLiveAudioFromSettingsForm();
      });
    }
    syncSettingsFormFromState();
    restoreAudioFromSavedSettings();
    applyBoardSize();
    applyTheme();
    document.getElementById("save-settings").addEventListener("click", () => {
      const themeEl = document.getElementById("setting-theme");
      const speedEl = document.getElementById("setting-speed");
      const boardSizeEl = document.getElementById("setting-board-size");
      const masterVolumeEl2 = document.getElementById("setting-master-volume");
      const bgmVolumeEl2 = document.getElementById("setting-bgm-volume");
      state.settings.sound = soundEl.checked;
      state.settings.masterVolume = Math.max(0, Math.min(100, Number(masterVolumeEl2.value) || 0));
      state.settings.bgmVolume = Math.max(0, Math.min(100, Number(bgmVolumeEl2.value) || 0));
      state.settings.theme = themeEl.value;
      state.settings.speed = Math.min(20, Math.max(1, Number(speedEl.value) || 1));
      state.settings.boardSize = boardSizeEl.value || "medium";
      GameStorage.setSettings(state.settings);
      restoreAudioFromSavedSettings();
      applyBoardSize();
      applyTheme();
      showSettingsSavedToast();
      switchView("home");
    });
  }

  function applyLiveAudioFromSettingsForm() {
    const soundEl = document.getElementById("setting-sound");
    const masterVolumeEl = document.getElementById("setting-master-volume");
    const bgmVolumeEl = document.getElementById("setting-bgm-volume");
    if (!soundEl || !masterVolumeEl || !bgmVolumeEl) return;
    audio.enabled = !!soundEl.checked;
    audio.masterVolume = (Number(masterVolumeEl.value) || 0) / 100;
    audio.bgmVolume = (Number(bgmVolumeEl.value) || 0) / 100;
    applySoundSetting();
    applyVolumeSetting();
  }

  function restoreAudioFromSavedSettings() {
    audio.enabled = !!state.settings.sound;
    audio.masterVolume = (Number(state.settings.masterVolume ?? 70) || 0) / 100;
    audio.bgmVolume = (Number(state.settings.bgmVolume ?? 70) || 0) / 100;
    applySoundSetting();
    applyVolumeSetting();
  }

  function syncSettingsFormFromState() {
    const soundEl = document.getElementById("setting-sound");
    const masterVolumeEl = document.getElementById("setting-master-volume");
    const masterVolumeValueEl = document.getElementById("setting-master-volume-value");
    const bgmVolumeEl = document.getElementById("setting-bgm-volume");
    const bgmVolumeValueEl = document.getElementById("setting-bgm-volume-value");
    const themeEl = document.getElementById("setting-theme");
    const speedEl = document.getElementById("setting-speed");
    const boardSizeEl = document.getElementById("setting-board-size");
    if (!soundEl || !masterVolumeEl || !bgmVolumeEl || !themeEl || !speedEl || !boardSizeEl) return;
    if (state.settings.masterVolume == null && state.settings.volume != null) state.settings.masterVolume = state.settings.volume;
    if (state.settings.masterVolume == null) state.settings.masterVolume = 70;
    if (state.settings.bgmVolume == null) state.settings.bgmVolume = 70;
    if (state.settings.theme === "dark" || state.settings.theme === "white") state.settings.theme = "black";
    soundEl.checked = !!state.settings.sound;
    masterVolumeEl.value = String(Math.max(0, Math.min(100, Number(state.settings.masterVolume))));
    bgmVolumeEl.value = String(Math.max(0, Math.min(100, Number(state.settings.bgmVolume))));
    if (masterVolumeValueEl) masterVolumeValueEl.textContent = masterVolumeEl.value;
    if (bgmVolumeValueEl) bgmVolumeValueEl.textContent = bgmVolumeEl.value;
    themeEl.value = state.settings.theme || "neon";
    speedEl.value = state.settings.speed || 1;
    boardSizeEl.value = state.settings.boardSize || "medium";
  }

  function applyTheme() {
    document.body.classList.remove(
      "theme-dark",
      "theme-white",
      "theme-black",
      "theme-purple",
      "theme-green",
      "theme-red"
    );
    const t = state.settings.theme || "neon";
    if (t === "black") document.body.classList.add("theme-black");
    if (t === "purple") document.body.classList.add("theme-purple");
    if (t === "green") document.body.classList.add("theme-green");
    if (t === "red") document.body.classList.add("theme-red");
  }

  function applyBoardSize() {
    const sizeKey = state.settings.boardSize || "medium";
    const preset = BOARD_SIZE_PRESET[sizeKey] || BOARD_SIZE_PRESET.medium;
    const C = window.TETRIS_CONFIG;
    C.COLS = preset.cols;
    C.ROWS = preset.rows;
    C.BLOCK = preset.block;
    const width = C.COLS * C.BLOCK;
    const height = C.ROWS * C.BLOCK;
    const boardIds = [
      "board-p1",
      "board-p2",
      "board-human",
      "board-ai",
      "board-online-human",
      "board-online-peer"
    ];
    boardIds.forEach((id) => {
      const canvas = document.getElementById(id);
      if (!canvas) return;
      canvas.width = width;
      canvas.height = height;
    });
    resetVersusRoomState();
    resetAiRoomState();
    resetOnlineRoomState();
  }

  function showSettingsSavedToast() {
    const toast = document.getElementById("settings-toast");
    if (!toast) return;
    toast.classList.remove("hidden");
    if (settingsToastTimer) clearTimeout(settingsToastTimer);
    settingsToastTimer = setTimeout(() => {
      toast.classList.add("hidden");
      settingsToastTimer = null;
    }, 2000);
  }

  function initAudioSystem() {
    audio.bgm = new Audio(AUDIO_ASSETS.bgm);
    audio.bgm.loop = true;
    audio.bgm.volume = 0.28 * audio.masterVolume * audio.bgmVolume;
    audio.bgm.preload = "auto";
    audio.sfxPool.blockLand = new Audio(AUDIO_ASSETS.blockLand);
    audio.sfxPool.lineClear = new Audio(AUDIO_ASSETS.lineClear);
    audio.sfxPool.buttonHover = new Audio(AUDIO_ASSETS.buttonHover);
    audio.sfxPool.buttonClick = new Audio(AUDIO_ASSETS.buttonClick);
    Object.values(audio.sfxPool).forEach((s) => {
      s.preload = "auto";
      s.volume = 0.72 * audio.masterVolume;
    });
    bindButtonAudio();
    bindAudioUnlock();
    window.GameAudio = {
      play: (name) => playSfx(name)
    };
  }

  function bindButtonAudio() {
    document.querySelectorAll("button").forEach((btn) => {
      btn.addEventListener("mouseenter", () => playSfx("buttonHover"));
      btn.addEventListener("click", () => playSfx("buttonClick"));
    });
  }

  function bindAudioUnlock() {
    if (audio.unlockBound) return;
    audio.unlockBound = true;
    const unlock = () => {
      if (audio.enabled) {
        const p = audio.bgm.play();
        if (p && typeof p.catch === "function") p.catch(() => {});
      }
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
  }

  function applySoundSetting() {
    if (!audio.bgm) return;
    if (!audio.enabled) {
      audio.bgm.pause();
      audio.bgm.currentTime = 0;
      return;
    }
    const p = audio.bgm.play();
    if (p && typeof p.catch === "function") p.catch(() => {});
  }

  function applyVolumeSetting() {
    if (!audio.bgm) return;
    audio.bgm.volume = 0.28 * audio.masterVolume * audio.bgmVolume;
    Object.values(audio.sfxPool).forEach((s) => {
      s.volume = 0.72 * audio.masterVolume;
    });
  }

  function playSfx(name) {
    if (!audio.enabled) return;
    const base = audio.sfxPool[name];
    if (!base) return;
    const inst = base.cloneNode();
    inst.volume = base.volume;
    const p = inst.play();
    if (p && typeof p.catch === "function") p.catch(() => {});
  }

  function startVersus() {
    updateVersusStartButton(true);
    p1.reset(state.settings.speed);
    p2.reset(state.settings.speed);
    finishedBoards.p1 = false;
    finishedBoards.p2 = false;
    matchResultShown = false;
    setBoardOverlay("overlay-p1", false);
    setBoardOverlay("overlay-p2", false);
    setResultModal(false);
    setPauseModal(false);
    p1.paused = false;
    p2.paused = false;
    state.versusRunning = false;
    UI.setText("versus-status", "准备中...");
    UI.showCountdown("countdown-versus", 3, () => {
      state.versusRunning = true;
      UI.setText("versus-status", "进行中");
    });
  }

  function initVersus() {
    document.getElementById("start-versus").addEventListener("click", startVersus);
    document.getElementById("pause-versus").addEventListener("click", () => openPauseMenu("versus"));
    document.getElementById("restart-versus").addEventListener("click", startVersus);
    updateVersusStartButton(false);
  }

  function startAiMode() {
    onlineRunning = false;
    onlineMatchClosed = false;
    rematchVoted = false;
    peerRematchVoted = false;
    updateAiPanelHeader();
    human.reset(state.settings.speed);
    ai.reset(state.settings.speed);
    aiPlan = null;
    aiActionAcc = 0;
    finishedBoards.human = false;
    finishedBoards.ai = false;
    matchResultShown = false;
    setBoardOverlay("overlay-human", false);
    setBoardOverlay("overlay-ai", false);
    setResultModal(false);
    setPauseModal(false);
    human.paused = false;
    ai.paused = false;
    state.aiRunning = false;
    updateAiStartButton();
    UI.setText("ai-status", "准备中...");
    UI.showCountdown("countdown-ai", 3, () => {
      state.aiRunning = true;
      updateAiStartButton();
      UI.setText("ai-status", "进行中");
    });
  }

  function startOnlineMatch() {
    switchView("online");
    onlineRunning = true;
    onlineGameplayStarted = false;
    onlineMatchClosed = false;
    rematchVoted = false;
    peerRematchVoted = false;
    updateAiPanelHeader();
    human.reset(state.settings.speed);
    ai.reset(state.settings.speed);
    aiPlan = null;
    aiActionAcc = 0;
    netSyncAcc = 0;
    finishedBoards.human = false;
    finishedBoards.ai = false;
    matchResultShown = false;
    setBoardOverlay("overlay-online-human", false);
    setBoardOverlay("overlay-online-peer", false);
    setResultModal(false);
    setPauseModal(false);
    human.paused = false;
    ai.paused = false;
    state.aiRunning = false;
    updateAiStartButton();
    UI.setText("online-status", "联机准备中...");
    UI.showCountdown("countdown-online", 3, () => {
      onlineGameplayStarted = true;
      UI.setText("online-status", "联机中（左侧是你，右侧是对手）");
      sendOnlineState();
    });
  }

  function initAi() {
    document.getElementById("start-ai").addEventListener("click", startAiMode);
    document.getElementById("pause-ai").addEventListener("click", () => openPauseMenu("ai"));
    document.getElementById("restart-ai").addEventListener("click", () => {
      startAiMode();
    });
    document.getElementById("surrender-online").addEventListener("click", () => {
      if (!onlineRunning || onlineMatchClosed) return;
      const ok = window.confirm("确定投降吗？投降后对方将立即获胜。");
      if (!ok) return;
      if (network) network.sendSurrender();
      handleOnlineMatchEnded({
        reason: "surrender",
        winnerId: "",
        loserId: network && network.socket ? network.socket.id : ""
      });
    });
    updateAiPanelHeader();
  }

  function updateAiPanelHeader() {
    const titleEl = document.getElementById("ai-panel-title");
    const levelWrap = document.getElementById("ai-level-wrap");
    const restartBtn = document.getElementById("restart-ai");
    if (titleEl) titleEl.textContent = "AI 人机对战";
    if (levelWrap) levelWrap.classList.remove("hidden");
    if (restartBtn) restartBtn.textContent = "重开";
    updateAiStartButton();
  }

  function updateAiStartButton() {
    const startBtn = document.getElementById("start-ai");
    if (!startBtn) return;
    startBtn.classList.toggle("hidden", state.aiRunning);
  }

  function updateVersusStartButton(hidden) {
    const startBtn = document.getElementById("start-versus");
    if (!startBtn) return;
    startBtn.classList.toggle("hidden", hidden);
    startBtn.style.display = hidden ? "none" : "";
    startBtn.disabled = !!hidden;
  }

  function initResultModal() {
    document.getElementById("result-replay").addEventListener("click", () => {
      if (onlineRunning && onlineMatchClosed) {
        if (rematchVoted) return;
        rematchVoted = true;
        updateRematchWaitingText(true);
        if (network) network.sendRematchVote();
        if (network) network.sendAction({ type: "rematch-vote" });
        tryStartRematchFromVotes();
        return;
      }
      setResultModal(false);
      if (state.mode === "versus") startVersus();
      if (state.mode === "ai") startAiMode();
    });
    document.getElementById("result-home").addEventListener("click", () => {
      if (onlineRunning && network) network.leaveRoom();
      leaveToHome();
    });
  }

  function leaveToHome() {
    stopResultCountdown();
    if (forceBackHomeTimer) {
      clearTimeout(forceBackHomeTimer);
      forceBackHomeTimer = null;
    }
    setResultModal(false);
    setPauseModal(false);
    state.versusRunning = false;
    state.aiRunning = false;
    updateAiStartButton();
    onlineRunning = false;
    onlineGameplayStarted = false;
    onlineMatchClosed = false;
    rematchVoted = false;
    peerRematchVoted = false;
    updateAiPanelHeader();
    updateVersusStartButton(false);
    switchView("home");
  }

  function setPauseModal(show) {
    const modal = document.getElementById("pause-modal");
    if (!modal) return;
    pauseMenuOpen = show;
    modal.classList.toggle("hidden", !show);
  }

  function openPauseMenu(context) {
    if (pauseMenuOpen || matchResultShown) return;
    pauseContext = context;
    if (context === "versus") {
      if (!state.versusRunning) return;
      p1.paused = true;
      p2.paused = true;
      UI.setText("versus-status", "已暂停");
    } else {
      if (!state.aiRunning) return;
      human.paused = true;
      ai.paused = true;
      UI.setText("ai-status", "已暂停");
    }
    setPauseModal(true);
  }

  function continueFromPause() {
    if (pauseContext === "versus") {
      p1.paused = false;
      p2.paused = false;
      UI.setText("versus-status", "进行中");
    } else {
      human.paused = false;
      ai.paused = false;
      UI.setText("ai-status", "进行中");
    }
    setPauseModal(false);
  }

  function initPauseModal() {
    document.getElementById("pause-continue").addEventListener("click", continueFromPause);
    document.getElementById("pause-home").addEventListener("click", () => {
      leaveToHome();
    });
  }

  function ensureNetwork() {
    if (network) return;
    let connectedServerUrl = getOnlineServerUrl();
    let connectedServerId = "";
    network = new NetworkClient((type, payload) => {
      if (type === "connected") {
        connectedServerUrl = payload.serverUrl || connectedServerUrl;
        UI.setText("room-status", `已连接 ${connectedServerUrl}，会话 ${payload.id.slice(0, 8)}`);
      }
      if (type === "welcome") {
        connectedServerId = payload.serverId || "";
        UI.setText("room-status", `已连接 ${connectedServerUrl}，服务器 ${connectedServerId}`);
      }
      if (type === "room-created") UI.setText("room-status", `房间创建成功：${payload.roomId}`);
      if (type === "room-joined") {
        UI.setText("room-status", `已加入房间：${payload.roomId}（${payload.players.length}/2） 服务器 ${connectedServerId || "-"}`);
        if (payload.players.length === 2) startOnlineMatch();
      }
      if (type === "online-match-ended") {
        handleOnlineMatchEnded(payload);
      }
      if (type === "rematch-status") {
        if (onlineRunning && onlineMatchClosed && rematchVoted && payload.count < payload.total) {
          updateRematchWaitingText(false);
        }
      }
      if (type === "rematch-start") {
        if (state.mode === "ai" || state.mode === "online") {
          rematchVoted = false;
          peerRematchVoted = false;
          stopResultCountdown();
          setResultModal(false);
          startOnlineMatch();
        }
      }
      if (type === "peer-left") {
        handlePeerExitAndBackHome();
      }
      if (type === "peer-action") {
        if (payload.type === "attack" && onlineRunning && !human.over) {
          human.addGarbage(payload.lines || 0);
        }
        if (payload.type === "force-peer-exit") {
          handlePeerExitAndBackHome();
        }
        if (payload.type === "rematch-vote") {
          peerRematchVoted = true;
          tryStartRematchFromVotes();
        }
        if (payload.type === "surrender") {
          handleOnlineMatchEnded({
            reason: "surrender",
            loserId: payload.loserId,
            winnerId: payload.winnerId
          });
        }
      }
      if (type === "state-sync") {
        if (onlineRunning) applyRemoteState(payload);
      }
      if (type === "disconnected") UI.setText("room-status", "连接断开");
    });
    const ok = network.connect(getOnlineServerUrl());
    if (!ok) UI.setText("room-status", "未加载 Socket.io");
  }

  function initRoomButtons() {
    const serverUrlInput = document.getElementById("server-url-input");
    const savedUrl = getOnlineServerUrl();
    if (serverUrlInput) serverUrlInput.value = savedUrl;
    const saveServerBtn = document.getElementById("save-server-url");
    if (saveServerBtn) {
      saveServerBtn.addEventListener("click", () => {
        const raw = (serverUrlInput ? serverUrlInput.value : "").trim();
        if (!raw) return;
        localStorage.setItem("tetris:server-url", raw);
        window.TETRIS_SERVER_URL = raw;
        if (network && network.socket) {
          try { network.socket.disconnect(); } catch {}
        }
        network = null;
        UI.setText("room-status", `已保存服务器地址：${raw}`);
      });
    }
    document.getElementById("create-room").addEventListener("click", () => {
      ensureNetwork();
      if (network) network.createRoom(state.user.nickname);
    });
    document.getElementById("join-room").addEventListener("click", () => {
      ensureNetwork();
      const roomId = document.getElementById("room-id-input").value.trim();
      if (!roomId) return;
      if (network) network.joinRoom(roomId, state.user.nickname);
    });
  }

  function renderStats() {
    UI.setText("p1-stats", `分数 ${p1.score} | 等级 ${p1.level} | 消除 ${p1.lines}`);
    UI.setText("p2-stats", `分数 ${p2.score} | 等级 ${p2.level} | 消除 ${p2.lines}`);
    UI.setText("human-stats", `分数 ${human.score} | 等级 ${human.level} | 消除 ${human.lines}`);
    UI.setText("ai-stats", `分数 ${ai.score} | 等级 ${ai.level} | 消除 ${ai.lines}`);
    UI.setText("online-human-stats", `分数 ${human.score} | 等级 ${human.level} | 消除 ${human.lines}`);
    UI.setText("online-peer-stats", `分数 ${ai.score} | 等级 ${ai.level} | 消除 ${ai.lines}`);
  }

  function renderRanks() {
    const { scoreRank, winRateRank } = GameStorage.getLeaderboard();
    UI.renderRankList("score-rank", scoreRank, (x) => `${x.nickname} - ${x.maxScore}`);
    UI.renderRankList("winrate-rank", winRateRank, (x) => {
      const r = (x.winRate * 100).toFixed(1);
      return `${x.nickname} - ${r}% (${x.wins}/${x.matches})`;
    });
  }

  function getAiActionInterval(level) {
    if (level === "easy") return 420;
    if (level === "hell") return 55;
    if (level === "hard") return 110;
    return 220;
  }

  function scaleAiAttack(level, attack) {
    if (attack <= 0) return 0;
    if (level === "hell") return attack;
    if (level === "hard") return attack;
    if (level === "medium") return Math.max(0, attack - 1);
    return 0;
  }

  function setBoardOverlay(id, show) {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.toggle("hidden", !show);
  }

  function setResultModal(show, title = "", detail = "") {
    const modal = document.getElementById("result-modal");
    if (!modal) return;
    const replayBtn = document.getElementById("result-replay");
    const homeBtn = document.getElementById("result-home");
    const countEl = document.getElementById("result-countdown");
    let options = arguments[3] || {};
    modal.classList.toggle("hidden", !show);
    if (show) {
      UI.setText("result-title", title);
      UI.setText("result-detail", detail);
      if (replayBtn) replayBtn.classList.toggle("hidden", options.interactive === false);
      if (homeBtn) homeBtn.classList.toggle("hidden", options.interactive === false);
      if (countEl) countEl.classList.toggle("hidden", !options.withCountdown && !options.autoBackSeconds);
      if (options.withCountdown) startResultCountdown(options.seconds || 20);
      else if (options.autoBackSeconds) startResultCountdown(options.autoBackSeconds, true);
      else stopResultCountdown();
    } else {
      stopResultCountdown();
      if (replayBtn) replayBtn.classList.remove("hidden");
      if (homeBtn) homeBtn.classList.remove("hidden");
      if (countEl) countEl.classList.add("hidden");
    }
  }

  function startResultCountdown(seconds, autoBackOnly = false) {
    stopResultCountdown();
    resultCountdownLeft = seconds;
    const countEl = document.getElementById("result-countdown");
    if (countEl) countEl.textContent = `窗口剩余 ${resultCountdownLeft} 秒`;
    resultCountdownTimer = setInterval(() => {
      resultCountdownLeft -= 1;
      if (countEl) countEl.textContent = `窗口剩余 ${Math.max(0, resultCountdownLeft)} 秒`;
      if (resultCountdownLeft <= 0) {
        stopResultCountdown();
        leaveToHome();
      } else if (autoBackOnly && resultCountdownLeft <= 0) {
        leaveToHome();
      }
    }, 1000);
  }

  function stopResultCountdown() {
    if (resultCountdownTimer) {
      clearInterval(resultCountdownTimer);
      resultCountdownTimer = null;
    }
  }

  function updateRematchWaitingText(startCountdown) {
    const modal = document.getElementById("result-modal");
    if (!modal) return;
    modal.classList.remove("hidden");
    UI.setText("result-title", "等待对手确认");
    UI.setText("result-detail", "已确认再来一局，请耐心等待对方操作");
    const replayBtn = document.getElementById("result-replay");
    if (replayBtn) replayBtn.classList.add("hidden");
    const homeBtn = document.getElementById("result-home");
    if (homeBtn) homeBtn.classList.remove("hidden");
    const countEl = document.getElementById("result-countdown");
    if (countEl) countEl.classList.remove("hidden");
    if (startCountdown && !resultCountdownTimer) startResultCountdown(20);
  }

  function handlePeerExitAndBackHome() {
    UI.setText("online-status", "您的对手已退出房间");
    setResultModal(true, "您的对手已退出房间", "正在返回主页...", { interactive: false });
    if (forceBackHomeTimer) clearTimeout(forceBackHomeTimer);
    forceBackHomeTimer = setTimeout(() => {
      leaveToHome();
    }, 2000);
  }

  function handleOnlineMatchEnded(payload) {
    if (onlineMatchClosed) return;
    if (!onlineRunning) onlineRunning = true;
    onlineMatchClosed = true;
    onlineGameplayStarted = false;
    state.aiRunning = false;
    updateAiStartButton();
    peerRematchVoted = false;
    human.paused = true;
    ai.paused = true;
    const myId = network && network.socket ? network.socket.id : "";
    let isWinner = false;
    if (payload.winnerId) isWinner = payload.winnerId === myId;
    else if (payload.loserId) isWinner = payload.loserId !== myId;
    const title = isWinner ? "你获胜" : "你失败";
    const detail = payload.reason === "surrender"
      ? (isWinner ? "对方已投降" : "你已投降")
      : "对局结束";
    UI.setText("online-status", `对局结束：${title}`);
    setResultModal(true, title, detail, { withCountdown: true, seconds: 20, interactive: true });
  }

  function tryStartRematchFromVotes() {
    if (!onlineRunning || !onlineMatchClosed) return;
    if (!rematchVoted || !peerRematchVoted) return;
    rematchVoted = false;
    peerRematchVoted = false;
    stopResultCountdown();
    setResultModal(false);
    startOnlineMatch();
  }

  function announceVersusWinner() {
    if (matchResultShown || !finishedBoards.p1 || !finishedBoards.p2) return;
    matchResultShown = true;
    state.versusRunning = false;
    updateVersusStartButton(false);
    const p1Score = p1.score;
    const p2Score = p2.score;
    const winnerText = p1Score === p2Score ? "平局" : p1Score > p2Score ? "玩家 1 获胜" : "玩家 2 获胜";
    UI.setText("versus-status", `对局结束：${winnerText}`);
    setResultModal(true, winnerText, `玩家1：${p1Score} 分 | 玩家2：${p2Score} 分`);
    GameStorage.saveMatch(state.user.nickname, {
      win: p1Score >= p2Score,
      score: p1Score,
      combo: p1.combo
    });
  }

  function announceAiWinner() {
    if (matchResultShown || !finishedBoards.human || !finishedBoards.ai) return;
    matchResultShown = true;
    state.aiRunning = false;
    updateAiStartButton();
    const humanScore = human.score;
    const aiScore = ai.score;
    const winnerText = humanScore === aiScore ? "平局" : humanScore > aiScore ? "你获胜" : (onlineRunning ? "对手获胜" : "AI 获胜");
    UI.setText("ai-status", `对局结束：${winnerText}`);
    if (onlineRunning) {
      onlineMatchClosed = true;
      setResultModal(true, winnerText, `你：${humanScore} 分 | 对手：${aiScore} 分`, { withCountdown: true, seconds: 20, interactive: true });
    } else {
      setResultModal(true, winnerText, `你：${humanScore} 分 | AI：${aiScore} 分`);
    }
    GameStorage.saveMatch(state.user.nickname, {
      win: humanScore >= aiScore,
      score: humanScore,
      combo: human.combo
    });
  }

  function handleAiStep(dt) {
    if (!state.aiRunning || ai.over || onlineRunning || pauseMenuOpen || ai.paused || human.paused) return;
    const level = document.getElementById("ai-level").value;
    aiActionAcc += dt;
    if (aiActionAcc < getAiActionInterval(level)) {
      ai.tick(dt);
      return;
    }
    aiActionAcc = 0;

    if (!aiPlan || aiPlan.doneForPiece !== ai.current.type + "-" + ai.current.y) {
      aiPlan = {
        ...TetrisAI.chooseMove(ai, level),
        doneForPiece: ai.current.type + "-" + ai.current.y
      };
    }

    if (aiPlan.rotates > 0) {
      ai.rotate();
      aiPlan.rotates--;
    } else if (ai.current.x < aiPlan.targetX) {
      ai.move(1, 0);
    } else if (ai.current.x > aiPlan.targetX) {
      ai.move(-1, 0);
    } else {
      if (level === "hell") {
        const res = ai.hardDrop();
        const scaledAttack = scaleAiAttack(level, res.attack);
        if (scaledAttack > 0) human.addGarbage(scaledAttack);
        aiPlan = null;
      } else {
        // AI 到位后改为软下落，避免瞬间硬落地导致节奏过快
        if (!ai.move(0, 1)) {
          const res = ai.lock();
          const scaledAttack = scaleAiAttack(level, res.attack);
          if (scaledAttack > 0) human.addGarbage(scaledAttack);
          aiPlan = null;
        }
      }
    }
  }

  function canControlDuringCurrentMode() {
    if (pauseMenuOpen) return false;
    if (state.mode === "versus") return state.versusRunning;
    if (state.mode === "ai") return state.aiRunning;
    if (state.mode === "online") return onlineRunning && onlineGameplayStarted && !onlineMatchClosed;
    return false;
  }

  function bindKeyboard() {
    window.addEventListener("keydown", (e) => {
      const key = e.key.toLowerCase();
      if (state.mode !== "versus" && state.mode !== "ai" && state.mode !== "online") return;
      if (
        e.key === "ArrowLeft" ||
        e.key === "ArrowRight" ||
        e.key === "ArrowUp" ||
        e.key === "ArrowDown" ||
        e.code === "Space"
      ) {
        e.preventDefault();
      }
      if (!canControlDuringCurrentMode()) return;
      if (key === "r") {
        if (state.mode === "versus") startVersus();
        if (state.mode === "ai") startAiMode();
        return;
      }

      if (key === "p") {
        openPauseMenu(state.mode === "versus" ? "versus" : "ai");
        return;
      }

      if (state.mode === "ai" || state.mode === "online") {
        if (state.mode === "online" && onlineMatchClosed) return;
        if (human.over) return;
        if (e.key === "ArrowLeft") human.move(-1, 0);
        if (e.key === "ArrowRight") human.move(1, 0);
        if (e.key === "ArrowDown") human.move(0, 1);
        if (e.key === "ArrowUp") human.rotate();
        if (e.code === "Space") {
          e.preventDefault();
          const r = human.hardDrop();
          if (state.mode === "online" && onlineRunning) {
            if (r.attack > 0 && network) network.sendAction({ type: "attack", lines: r.attack });
          } else if (r.attack > 0) {
            ai.addGarbage(r.attack);
          }
          if (state.mode === "online" && onlineRunning) sendOnlineState();
        }
        if (state.mode === "online" && onlineRunning) sendOnlineState();
        return;
      }

      if (state.mode === "versus") {
        // 玩家一（左）: W旋转 S软下落 A左移 D右移，F硬落地
        if (!p1.over) {
          if (key === "a") p1.move(-1, 0);
          if (key === "d") p1.move(1, 0);
          if (key === "s") p1.move(0, 1);
          if (key === "w") p1.rotate();
          if (e.code === "Space") {
            e.preventDefault();
            const r1 = p1.hardDrop();
            if (!p2.over && r1.attack > 0) p2.addGarbage(r1.attack);
          }
        }

        // 玩家二（右）: 方向键旋转/移动/下落，Space硬落地
        if (!p2.over) {
          if (e.key === "ArrowLeft") p2.move(-1, 0);
          if (e.key === "ArrowRight") p2.move(1, 0);
          if (e.key === "ArrowDown") p2.move(0, 1);
          if (e.key === "ArrowUp") p2.rotate();
          if (e.code === "Numpad0" || key === "0") {
            const r2 = p2.hardDrop();
            if (!p1.over && r2.attack > 0) p1.addGarbage(r2.attack);
          }
        }
      }
    });
  }

  function loop(now) {
    const dt = now - lastTime;
    lastTime = now;
    if (state.versusRunning) {
      const r1 = p1.over ? { attack: 0 } : p1.tick(dt);
      const r2 = p2.over ? { attack: 0 } : p2.tick(dt);
      if (!p1.over && !p2.over && r1.attack) p2.addGarbage(r1.attack);
      if (!p1.over && !p2.over && r2.attack) p1.addGarbage(r2.attack);

      if (p1.over && !finishedBoards.p1) {
        finishedBoards.p1 = true;
        setBoardOverlay("overlay-p1", true);
      }
      if (p2.over && !finishedBoards.p2) {
        finishedBoards.p2 = true;
        setBoardOverlay("overlay-p2", true);
      }
      announceVersusWinner();
    }

    if (state.aiRunning) {
      const hr = human.over ? { attack: 0 } : human.tick(dt);
      if (!human.over && hr.attack && !ai.over) ai.addGarbage(hr.attack);
      handleAiStep(dt);

      if (human.over && !finishedBoards.human) {
        finishedBoards.human = true;
        setBoardOverlay("overlay-human", true);
      }
      if (ai.over && !finishedBoards.ai) {
        finishedBoards.ai = true;
        setBoardOverlay("overlay-ai", true);
      }
      announceAiWinner();
    }

    if (onlineRunning && onlineGameplayStarted && !onlineMatchClosed) {
      const hrOnline = human.over ? { attack: 0 } : human.tick(dt);
      if (!human.over && hrOnline.attack && network) {
        network.sendAction({ type: "attack", lines: hrOnline.attack });
      }
      netSyncAcc += dt;
      if (netSyncAcc >= 120) {
        netSyncAcc = 0;
        sendOnlineState();
      }
      if (human.over && !finishedBoards.human) {
        finishedBoards.human = true;
        setBoardOverlay("overlay-online-human", true);
      }
      if (ai.over && !finishedBoards.ai) {
        finishedBoards.ai = true;
        setBoardOverlay("overlay-online-peer", true);
      }
      announceAiWinner();
    }

    drawBoard(document.getElementById("board-p1").getContext("2d"), p1);
    drawBoard(document.getElementById("board-p2").getContext("2d"), p2);
    drawBoard(document.getElementById("board-human").getContext("2d"), human);
    drawBoard(document.getElementById("board-ai").getContext("2d"), ai);
    drawBoard(document.getElementById("board-online-human").getContext("2d"), human);
    drawBoard(document.getElementById("board-online-peer").getContext("2d"), ai);
    renderStats();
    requestAnimationFrame(loop);
  }

  function sendOnlineState() {
    if (!network || !onlineRunning || onlineMatchClosed) return;
    network.sendState({
      score: human.score,
      level: human.level,
      lines: human.lines,
      over: human.over,
      grid: human.grid,
      current: human.current,
      next: human.next
    });
  }

  function applyRemoteState(remote) {
    if (!remote) return;
    ai.score = remote.score || 0;
    ai.level = remote.level || 1;
    ai.lines = remote.lines || 0;
    ai.over = !!remote.over;
    if (Array.isArray(remote.grid)) ai.grid = remote.grid.map((r) => [...r]);
    if (remote.current) ai.current = { ...remote.current, shape: remote.current.shape.map((r) => [...r]) };
    if (remote.next) ai.next = { ...remote.next, shape: remote.next.shape.map((r) => [...r]) };
  }

  function init() {
    initAudioSystem();
    initNav();
    initHome();
    initSettings();
    initVersus();
    initAi();
    initResultModal();
    initPauseModal();
    initRoomButtons();
    bindKeyboard();
    renderRanks();
    requestAnimationFrame(loop);
  }

  init();
})();
