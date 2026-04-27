(function () {
  const KEY = {
    USER: "tetris:user",
    SETTINGS: "tetris:settings",
    STATS: "tetris:stats"
  };

  const defaults = {
    settings: { sound: true, masterVolume: 70, bgmVolume: 70, theme: "neon", speed: 1, boardSize: "medium" },
    user: { nickname: "游客" },
    stats: {}
  };

  function getJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function setJSON(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }

  const Storage = {
    getUser() { return getJSON(KEY.USER, defaults.user); },
    setUser(user) { setJSON(KEY.USER, user); },
    getSettings() { return getJSON(KEY.SETTINGS, defaults.settings); },
    setSettings(settings) { setJSON(KEY.SETTINGS, settings); },
    getStats() { return getJSON(KEY.STATS, defaults.stats); },
    saveMatch(nickname, result) {
      const db = Storage.getStats();
      const item = db[nickname] || {
        nickname,
        wins: 0,
        losses: 0,
        maxScore: 0,
        maxCombo: 0,
        matches: 0
      };
      item.matches += 1;
      item.wins += result.win ? 1 : 0;
      item.losses += result.win ? 0 : 1;
      item.maxScore = Math.max(item.maxScore, result.score || 0);
      item.maxCombo = Math.max(item.maxCombo, result.combo || 0);
      db[nickname] = item;
      setJSON(KEY.STATS, db);
      return item;
    },
    getLeaderboard() {
      const arr = Object.values(Storage.getStats());
      const scoreRank = [...arr].sort((a, b) => b.maxScore - a.maxScore).slice(0, 10);
      const winRateRank = [...arr]
        .map((x) => ({ ...x, winRate: x.matches ? x.wins / x.matches : 0 }))
        .sort((a, b) => b.winRate - a.winRate || b.matches - a.matches)
        .slice(0, 10);
      return { scoreRank, winRateRank };
    }
  };

  window.GameStorage = Storage;
})();
