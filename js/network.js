(function () {
  class NetworkClient {
    constructor(onEvent) {
      this.onEvent = onEvent;
      this.socket = null;
      this.roomId = "";
    }

    connect(serverUrl = window.TETRIS_SERVER_URL || "http://localhost:3000") {
      if (typeof io === "undefined") return false;
      this.socket = io(serverUrl, { transports: ["websocket", "polling"] });
      this.socket.on("connect", () => this.onEvent("connected", { id: this.socket.id, serverUrl }));
      this.socket.on("welcome", (p) => this.onEvent("welcome", p));
      this.socket.on("room-created", (p) => this.onEvent("room-created", p));
      this.socket.on("room-joined", (p) => this.onEvent("room-joined", p));
      this.socket.on("peer-action", (p) => this.onEvent("peer-action", p));
      this.socket.on("state-sync", (p) => this.onEvent("state-sync", p));
      this.socket.on("match-result", (p) => this.onEvent("match-result", p));
      this.socket.on("online-match-ended", (p) => this.onEvent("online-match-ended", p));
      this.socket.on("rematch-status", (p) => this.onEvent("rematch-status", p));
      this.socket.on("rematch-start", (p) => this.onEvent("rematch-start", p));
      this.socket.on("peer-left", (p) => this.onEvent("peer-left", p));
      this.socket.on("disconnect", () => this.onEvent("disconnected", {}));
      return true;
    }

    createRoom(nickname) {
      if (!this.socket) return;
      this.socket.emit("create-room", { nickname });
    }

    joinRoom(roomId, nickname) {
      if (!this.socket) return;
      this.roomId = roomId;
      this.socket.emit("join-room", { roomId, nickname });
    }

    sendAction(action) {
      if (!this.socket) return;
      this.socket.emit("player-action", action);
    }

    sendState(state) {
      if (!this.socket) return;
      this.socket.emit("state-sync", state);
    }

    sendSurrender() {
      if (!this.socket) return;
      // Fallback channel: works even when server only relays player-action.
      this.socket.emit("player-action", {
        type: "surrender",
        loserId: this.socket.id
      });
      this.socket.emit("surrender");
    }

    sendRematchVote() {
      if (!this.socket) return;
      this.socket.emit("rematch-vote");
    }

    leaveRoom() {
      if (!this.socket) return;
      this.socket.emit("player-action", { type: "force-peer-exit" });
      this.socket.emit("leave-room");
    }
  }

  window.NetworkClient = NetworkClient;
})();
