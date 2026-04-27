(function () {
  function evaluateGrid(grid) {
    const rows = grid.length;
    const cols = grid[0].length;
    let aggregateHeight = 0;
    let holes = 0;
    let bumpiness = 0;
    const heights = [];

    for (let x = 0; x < cols; x++) {
      let h = 0;
      let found = false;
      for (let y = 0; y < rows; y++) {
        if (grid[y][x]) {
          if (!found) {
            h = rows - y;
            found = true;
          }
        } else if (found) {
          holes++;
        }
      }
      heights.push(h);
      aggregateHeight += h;
    }

    for (let i = 0; i < heights.length - 1; i++) {
      bumpiness += Math.abs(heights[i] - heights[i + 1]);
    }

    return { aggregateHeight, holes, bumpiness };
  }

  function cloneEngine(engine) {
    const e = new window.TetrisEngine();
    e.silent = true;
    e.grid = engine.grid.map((r) => [...r]);
    e.score = engine.score;
    e.level = engine.level;
    e.lines = engine.lines;
    e.combo = engine.combo;
    e.over = engine.over;
    e.paused = engine.paused;
    e.current = { ...engine.current, shape: engine.current.shape.map((r) => [...r]) };
    e.next = { ...engine.next, shape: engine.next.shape.map((r) => [...r]) };
    return e;
  }

  function chooseMove(engine, level) {
    const cols = engine.grid && engine.grid[0] ? engine.grid[0].length : 10;
    if (level === "easy") {
      return { targetX: Math.floor(Math.random() * cols), rotates: Math.floor(Math.random() * 4) };
    }
    const strongLevel = level === "hard" || level === "hell";

    let best = null;
    const rotCount = 4;
    for (let r = 0; r < rotCount; r++) {
      // 给左右留出一点“踢墙”与形状宽度的余量
      for (let x = -2; x < cols + 2; x++) {
        const sim = cloneEngine(engine);
        for (let i = 0; i < r; i++) sim.rotate();
        sim.current.x = x;
        if (sim.collide(sim.current)) continue;
        const outcome = sim.hardDrop();
        const ev = evaluateGrid(sim.grid);
        let score = 0;
        score += (outcome.linesCleared || 0) * (strongLevel ? 200 : 120);
        score -= ev.aggregateHeight * (strongLevel ? 1.2 : 1.5);
        score -= ev.holes * (strongLevel ? 7 : 9);
        score -= ev.bumpiness * 1.5;
        if (!best || score > best.score) best = { score, targetX: x, rotates: r };
      }
    }
    return best || { targetX: 3, rotates: 0 };
  }

  window.TetrisAI = { chooseMove };
})();
