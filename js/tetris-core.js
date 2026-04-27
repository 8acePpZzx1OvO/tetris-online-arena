(function () {
  const C = window.TETRIS_CONFIG;
  const PIECES = Object.keys(C.SHAPES);

  function clone2D(arr) {
    return arr.map((r) => [...r]);
  }

  function rotateMatrix(m) {
    return m[0].map((_, i) => m.map((row) => row[i]).reverse());
  }

  function randomPiece() {
    const type = PIECES[Math.floor(Math.random() * PIECES.length)];
    return { type, shape: clone2D(C.SHAPES[type]), x: 3, y: 0 };
  }

  class TetrisEngine {
    constructor() {
      this.silent = false;
      this.reset();
    }

    reset(startLevel = 1) {
      this.grid = Array.from({ length: C.ROWS }, () => Array(C.COLS).fill(""));
      this.score = 0;
      this.level = Math.max(1, startLevel);
      this.lines = 0;
      this.combo = 0;
      this.over = false;
      this.paused = false;
      this.next = randomPiece();
      this.current = randomPiece();
      this.dropAcc = 0;
      this.clearEffects = [];
      if (this.collide(this.current)) this.over = true;
    }

    updateClearEffects(dtMs) {
      if (!this.clearEffects.length) return;
      for (const fx of this.clearEffects) {
        fx.elapsed += dtMs;
      }
      this.clearEffects = this.clearEffects.filter((fx) => fx.elapsed < fx.duration);
    }

    dropIntervalMs() {
      const v = C.BASE_DROP_MS - (this.level - 1) * 70;
      return Math.max(C.MIN_DROP_MS, v);
    }

    collide(piece) {
      for (let y = 0; y < piece.shape.length; y++) {
        for (let x = 0; x < piece.shape[y].length; x++) {
          if (!piece.shape[y][x]) continue;
          const nx = piece.x + x;
          const ny = piece.y + y;
          if (nx < 0 || nx >= C.COLS || ny >= C.ROWS) return true;
          if (ny >= 0 && this.grid[ny][nx]) return true;
        }
      }
      return false;
    }

    move(dx, dy) {
      const p = { ...this.current, x: this.current.x + dx, y: this.current.y + dy };
      if (!this.collide(p)) {
        this.current = p;
        return true;
      }
      return false;
    }

    rotate() {
      const rotated = { ...this.current, shape: rotateMatrix(this.current.shape) };
      const kicks = [0, -1, 1, -2, 2];
      for (const k of kicks) {
        const candidate = { ...rotated, x: rotated.x + k };
        if (!this.collide(candidate)) {
          this.current = candidate;
          return true;
        }
      }
      return false;
    }

    hardDrop() {
      while (this.move(0, 1)) {}
      return this.lock();
    }

    lock() {
      const p = this.current;
      for (let y = 0; y < p.shape.length; y++) {
        for (let x = 0; x < p.shape[y].length; x++) {
          if (!p.shape[y][x]) continue;
          const gx = p.x + x;
          const gy = p.y + y;
          if (gy < 0) {
            this.over = true;
            return { linesCleared: 0, attack: 0 };
          }
          this.grid[gy][gx] = p.type;
        }
      }

      let cleared = 0;
      const clearedRows = [];
      for (let y = C.ROWS - 1; y >= 0; y--) {
        if (this.grid[y].every(Boolean)) {
          clearedRows.push(y);
          this.grid.splice(y, 1);
          this.grid.unshift(Array(C.COLS).fill(""));
          cleared += 1;
          y += 1;
        }
      }

      if (cleared > 0) {
        if (!this.silent && window.GameAudio) window.GameAudio.play("blockLand");
        if (!this.silent && window.GameAudio) window.GameAudio.play("lineClear");
        this.clearEffects.push({
          rows: clearedRows,
          elapsed: 0,
          duration: 1000
        });
        this.lines += cleared;
        this.score += (C.SCORE_TABLE[cleared] || 0) * this.level;
        this.combo += 1;
      } else {
        if (!this.silent && window.GameAudio) window.GameAudio.play("blockLand");
        this.combo = 0;
      }

      this.level = 1 + Math.floor(this.lines / C.LINES_PER_LEVEL);
      this.current = this.next;
      this.current.x = 3;
      this.current.y = 0;
      this.next = randomPiece();

      if (this.collide(this.current)) this.over = true;
      return { linesCleared: cleared, attack: cleared };
    }

    addGarbage(lines) {
      if (lines <= 0 || this.over) return;
      // 垃圾行上顶时，需要同步抬升当前活动方块，避免出现“未触顶却判负”的误判。
      this.current.y -= lines;
      for (let i = 0; i < lines; i++) {
        this.grid.shift();
        const row = Array(C.COLS).fill("G");
        row[Math.floor(Math.random() * C.COLS)] = "";
        this.grid.push(row);
      }
      // 简化失败规则：当底部连续障碍行高度达到棋盘上限时，直接判负。
      let garbageHeight = 0;
      for (let y = C.ROWS - 1; y >= 0; y--) {
        const gCount = this.grid[y].filter((v) => v === "G").length;
        // 单行障碍的定义：至少 9 格为 G（预留 1 个空洞）
        if (gCount >= C.COLS - 1) garbageHeight += 1;
        else break;
      }
      if (garbageHeight >= C.ROWS) {
        this.over = true;
        return;
      }
    }

    tick(dtMs) {
      this.updateClearEffects(dtMs);
      if (this.over || this.paused) return { linesCleared: 0, attack: 0 };
      this.dropAcc += dtMs;
      if (this.dropAcc >= this.dropIntervalMs()) {
        this.dropAcc = 0;
        if (!this.move(0, 1)) return this.lock();
      }
      return { linesCleared: 0, attack: 0 };
    }
  }

  function drawBoard(ctx, engine) {
    const b = C.BLOCK;
    ctx.clearRect(0, 0, C.COLS * b, C.ROWS * b);

    ctx.fillStyle = "#020617";
    ctx.fillRect(0, 0, C.COLS * b, C.ROWS * b);

    for (let y = 0; y < C.ROWS; y++) {
      for (let x = 0; x < C.COLS; x++) {
        const v = engine.grid[y][x];
        if (!v) continue;
        drawCell(ctx, x, y, C.COLORS[v] || "#94a3b8");
      }
    }

    const p = engine.current;
    for (let y = 0; y < p.shape.length; y++) {
      for (let x = 0; x < p.shape[y].length; x++) {
        if (p.shape[y][x]) {
          drawCell(ctx, p.x + x, p.y + y, C.COLORS[p.type]);
        }
      }
    }

    if (engine.clearEffects && engine.clearEffects.length) {
      for (const fx of engine.clearEffects) {
        const progress = Math.min(1, fx.elapsed / fx.duration);
        const blinkOn = Math.floor(fx.elapsed / 110) % 2 === 0;
        const alpha = (blinkOn ? 0.32 : 0.1) * (1 - progress);
        if (alpha <= 0) continue;
        ctx.fillStyle = `rgba(255,255,255,${alpha.toFixed(3)})`;
        for (const row of fx.rows) {
          ctx.fillRect(0, row * b, C.COLS * b, b);
        }
      }
    }
  }

  function drawCell(ctx, gx, gy, color) {
    const b = C.BLOCK;
    ctx.fillStyle = color;
    ctx.fillRect(gx * b + 1, gy * b + 1, b - 2, b - 2);
    ctx.strokeStyle = "rgba(255,255,255,0.16)";
    ctx.strokeRect(gx * b + 1, gy * b + 1, b - 2, b - 2);
  }

  window.TetrisEngine = TetrisEngine;
  window.drawBoard = drawBoard;
})();
