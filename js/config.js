window.TETRIS_CONFIG = {
  COLS: 10,
  ROWS: 20,
  BLOCK: 30,
  LINES_PER_LEVEL: 10,
  BASE_DROP_MS: 900,
  MIN_DROP_MS: 90,
  SCORE_TABLE: { 1: 100, 2: 300, 3: 500, 4: 1200 },
  SHAPES: {
    I: [[1, 1, 1, 1]],
    O: [[1, 1], [1, 1]],
    T: [[0, 1, 0], [1, 1, 1]],
    L: [[0, 0, 1], [1, 1, 1]],
    J: [[1, 0, 0], [1, 1, 1]],
    S: [[0, 1, 1], [1, 1, 0]],
    Z: [[1, 1, 0], [0, 1, 1]]
  },
  COLORS: {
    I: "#22d3ee",
    O: "#fde047",
    T: "#a78bfa",
    L: "#fb923c",
    J: "#60a5fa",
    S: "#4ade80",
    Z: "#f87171",
    G: "#334155"
  }
};
