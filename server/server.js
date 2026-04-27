const http = require("http");
const { Server } = require("socket.io");

const PORT = Number(process.env.PORT) || 3000;
const CORS_ORIGIN = process.env.CORS_ORIGIN || "*";

const server = http.createServer((req, res) => {
  res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("Tetris Socket.io server is running");
});

const io = new Server(server, {
  cors: { origin: CORS_ORIGIN }
});

const rooms = new Map();
const SERVER_ID = `srv-${process.pid}`;

function makeRoomId() {
  return Math.random().toString(36).slice(2, 8).toUpperCase();
}

io.on("connection", (socket) => {
  socket.emit("welcome", { serverId: SERVER_ID, socketId: socket.id });

  socket.on("create-room", ({ nickname }) => {
    const roomId = makeRoomId();
    rooms.set(roomId, { players: [{ id: socket.id, nickname: nickname || "游客" }], rematchVotes: new Set() });
    socket.join(roomId);
    socket.data.roomId = roomId;
    io.to(socket.id).emit("room-created", { roomId });
  });

  socket.on("join-room", ({ roomId, nickname }) => {
    const room = rooms.get(roomId);
    if (!room) return;
    if (room.players.length >= 2) return;
    room.players.push({ id: socket.id, nickname: nickname || "游客" });
    room.rematchVotes.clear();
    socket.join(roomId);
    socket.data.roomId = roomId;
    io.to(roomId).emit("room-joined", { roomId, players: room.players });
  });

  socket.on("player-action", (action) => {
    const roomId = socket.data.roomId;
    if (!roomId) return;
    socket.to(roomId).emit("peer-action", action);
  });

  socket.on("state-sync", (state) => {
    const roomId = socket.data.roomId;
    if (!roomId) return;
    socket.to(roomId).emit("state-sync", state);
  });

  socket.on("surrender", () => {
    const roomId = socket.data.roomId;
    if (!roomId) return;
    const room = rooms.get(roomId);
    if (!room) return;
    const winner = room.players.find((p) => p.id !== socket.id);
    io.to(roomId).emit("online-match-ended", {
      reason: "surrender",
      loserId: socket.id,
      winnerId: winner ? winner.id : ""
    });
    io.to(roomId).emit("peer-action", {
      type: "surrender",
      loserId: socket.id,
      winnerId: winner ? winner.id : ""
    });
    room.rematchVotes.clear();
  });

  socket.on("rematch-vote", () => {
    const roomId = socket.data.roomId;
    if (!roomId) return;
    const room = rooms.get(roomId);
    if (!room) return;
    room.rematchVotes.add(socket.id);
    io.to(roomId).emit("rematch-status", {
      count: room.rematchVotes.size,
      total: room.players.length
    });
    if (room.players.length === 2 && room.rematchVotes.size === 2) {
      room.rematchVotes.clear();
      io.to(roomId).emit("rematch-start", { roomId });
    }
  });

  socket.on("leave-room", () => {
    const roomId = socket.data.roomId;
    if (!roomId) return;
    const room = rooms.get(roomId);
    if (!room) return;
    room.players = room.players.filter((p) => p.id !== socket.id);
    room.rematchVotes.delete(socket.id);
    socket.leave(roomId);
    socket.data.roomId = null;
    socket.to(roomId).emit("peer-left", { reason: "left" });
    if (!room.players.length) rooms.delete(roomId);
  });

  socket.on("disconnect", () => {
    const roomId = socket.data.roomId;
    if (!roomId) return;
    const room = rooms.get(roomId);
    if (!room) return;
    room.players = room.players.filter((p) => p.id !== socket.id);
    room.rematchVotes.delete(socket.id);
    socket.to(roomId).emit("peer-left", { reason: "disconnect" });
    if (!room.players.length) rooms.delete(roomId);
  });
});

server.listen(PORT, () => {
  console.log(`Socket server running at http://localhost:${PORT} (cors: ${CORS_ORIGIN})`);
});
