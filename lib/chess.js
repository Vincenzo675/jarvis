let sharp;
try {
  sharp = require("sharp");
} catch (_) {}

const FILES = "abcdefgh";
const PIECE_GLYPHS = {
  P: "♙", N: "♘", B: "♗", R: "♖", Q: "♕", K: "♔",
  p: "♟", n: "♞", b: "♝", r: "♜", q: "♛", k: "♚",
};
const PIECE_VALUES = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 };

const PST_PAWN = [
  0,  0,  0,  0,  0,  0,  0,  0,
  50, 50, 50, 50, 50, 50, 50, 50,
  10, 10, 20, 30, 30, 20, 10, 10,
  5,  5, 10, 25, 25, 10,  5,  5,
  0,  0,  0, 20, 20,  0,  0,  0,
  5, -5,-10,  0,  0,-10, -5,  5,
  5, 10, 10,-20,-20, 10, 10,  5,
  0,  0,  0,  0,  0,  0,  0,  0,
];
const PST_KNIGHT = [
 -50,-40,-30,-30,-30,-30,-40,-50,
 -40,-20,  0,  0,  0,  0,-20,-40,
 -30,  0, 10, 15, 15, 10,  0,-30,
 -30,  5, 15, 20, 20, 15,  5,-30,
 -30,  0, 15, 20, 20, 15,  0,-30,
 -30,  5, 10, 15, 15, 10,  5,-30,
 -40,-20,  0,  5,  5,  0,-20,-40,
 -50,-40,-30,-30,-30,-30,-40,-50,
];

const games = new Map();

function createInitialBoard() {
  return [
    ["r", "n", "b", "q", "k", "b", "n", "r"],
    ["p", "p", "p", "p", "p", "p", "p", "p"],
    [null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null],
    ["P", "P", "P", "P", "P", "P", "P", "P"],
    ["R", "N", "B", "Q", "K", "B", "N", "R"],
  ];
}

function createGame(chat, white, black, vsBot = false) {
  return {
    chat,
    board: createInitialBoard(),
    turn: "w",
    white,
    black,
    vsBot,
    castling: { wK: true, wQ: true, bK: true, bQ: true },
    enPassant: null,
    halfMoves: 0,
    fullMoves: 1,
    lastMove: null,
    history: [],
  };
}

function isWhite(piece) {
  return piece && piece === piece.toUpperCase();
}

function colorOf(piece) {
  if (!piece) return null;
  return isWhite(piece) ? "w" : "b";
}

function cloneState(state) {
  return {
    board: state.board.map((row) => row.slice()),
    turn: state.turn,
    castling: { ...state.castling },
    enPassant: state.enPassant ? { ...state.enPassant } : null,
    halfMoves: state.halfMoves,
    fullMoves: state.fullMoves,
  };
}

function inBounds(r, c) {
  return r >= 0 && r < 8 && c >= 0 && c < 8;
}

function sqName(r, c) {
  return FILES[c] + (8 - r);
}

function parseSquare(s) {
  if (!s || s.length !== 2) return null;
  const c = FILES.indexOf(s[0].toLowerCase());
  const r = 8 - Number(s[1]);
  return inBounds(r, c) ? { r, c } : null;
}

function findKing(board, color) {
  const target = color === "w" ? "K" : "k";
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if (board[r][c] === target) return { r, c };
    }
  }
  return null;
}

function isSquareAttacked(board, tr, tc, byColor) {
  const pawnDir = byColor === "w" ? 1 : -1;
  const pawn = byColor === "w" ? "P" : "p";
  for (const dc of [-1, 1]) {
    const r = tr + pawnDir;
    const c = tc + dc;
    if (inBounds(r, c) && board[r][c] === pawn) return true;
  }

  const knight = byColor === "w" ? "N" : "n";
  for (const [dr, dc] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]) {
    const r = tr + dr, c = tc + dc;
    if (inBounds(r, c) && board[r][c] === knight) return true;
  }

  const king = byColor === "w" ? "K" : "k";
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (!dr && !dc) continue;
      const r = tr + dr, c = tc + dc;
      if (inBounds(r, c) && board[r][c] === king) return true;
    }
  }

  const bishop = byColor === "w" ? "B" : "b";
  const queen = byColor === "w" ? "Q" : "q";
  for (const [dr, dc] of [[-1,-1],[-1,1],[1,-1],[1,1]]) {
    let r = tr + dr, c = tc + dc;
    while (inBounds(r, c)) {
      const p = board[r][c];
      if (p) {
        if (p === bishop || p === queen) return true;
        break;
      }
      r += dr; c += dc;
    }
  }

  const rook = byColor === "w" ? "R" : "r";
  for (const [dr, dc] of [[-1,0],[1,0],[0,-1],[0,1]]) {
    let r = tr + dr, c = tc + dc;
    while (inBounds(r, c)) {
      const p = board[r][c];
      if (p) {
        if (p === rook || p === queen) return true;
        break;
      }
      r += dr; c += dc;
    }
  }

  return false;
}

function inCheck(board, color) {
  const k = findKing(board, color);
  if (!k) return false;
  return isSquareAttacked(board, k.r, k.c, color === "w" ? "b" : "w");
}

function generatePseudoMoves(state, color) {
  const { board, castling, enPassant } = state;
  const moves = [];
  const enemy = color === "w" ? "b" : "w";

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (!p || colorOf(p) !== color) continue;
      const lower = p.toLowerCase();

      if (lower === "p") {
        const dir = color === "w" ? -1 : 1;
        const startRow = color === "w" ? 6 : 1;
        const promoRow = color === "w" ? 0 : 7;
        const nr = r + dir;

        if (inBounds(nr, c) && !board[nr][c]) {
          if (nr === promoRow) {
            for (const pr of ["q", "r", "b", "n"]) {
              moves.push({ fr: r, fc: c, tr: nr, tc: c, promo: color === "w" ? pr.toUpperCase() : pr });
            }
          } else {
            moves.push({ fr: r, fc: c, tr: nr, tc: c });
            const nr2 = r + dir * 2;
            if (r === startRow && !board[nr2][c]) {
              moves.push({ fr: r, fc: c, tr: nr2, tc: c, doublePush: true });
            }
          }
        }

        for (const dc of [-1, 1]) {
          const nc = c + dc;
          if (!inBounds(nr, nc)) continue;
          const target = board[nr][nc];
          if (target && colorOf(target) === enemy) {
            if (nr === promoRow) {
              for (const pr of ["q", "r", "b", "n"]) {
                moves.push({ fr: r, fc: c, tr: nr, tc: nc, capture: true, promo: color === "w" ? pr.toUpperCase() : pr });
              }
            } else {
              moves.push({ fr: r, fc: c, tr: nr, tc: nc, capture: true });
            }
          } else if (enPassant && enPassant.r === nr && enPassant.c === nc) {
            moves.push({ fr: r, fc: c, tr: nr, tc: nc, capture: true, ep: true });
          }
        }
      } else if (lower === "n") {
        for (const [dr, dc] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]) {
          const nr = r + dr, nc = c + dc;
          if (!inBounds(nr, nc)) continue;
          const target = board[nr][nc];
          if (!target || colorOf(target) === enemy) {
            moves.push({ fr: r, fc: c, tr: nr, tc: nc, capture: !!target });
          }
        }
      } else if (lower === "b" || lower === "r" || lower === "q") {
        const dirs = lower === "b"
          ? [[-1,-1],[-1,1],[1,-1],[1,1]]
          : lower === "r"
            ? [[-1,0],[1,0],[0,-1],[0,1]]
            : [[-1,-1],[-1,1],[1,-1],[1,1],[-1,0],[1,0],[0,-1],[0,1]];
        for (const [dr, dc] of dirs) {
          let nr = r + dr, nc = c + dc;
          while (inBounds(nr, nc)) {
            const target = board[nr][nc];
            if (!target) {
              moves.push({ fr: r, fc: c, tr: nr, tc: nc });
            } else {
              if (colorOf(target) === enemy) {
                moves.push({ fr: r, fc: c, tr: nr, tc: nc, capture: true });
              }
              break;
            }
            nr += dr; nc += dc;
          }
        }
      } else if (lower === "k") {
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            if (!dr && !dc) continue;
            const nr = r + dr, nc = c + dc;
            if (!inBounds(nr, nc)) continue;
            const target = board[nr][nc];
            if (!target || colorOf(target) === enemy) {
              moves.push({ fr: r, fc: c, tr: nr, tc: nc, capture: !!target });
            }
          }
        }
        const homeRow = color === "w" ? 7 : 0;
        if (r === homeRow && c === 4 && !isSquareAttacked(board, homeRow, 4, enemy)) {
          const canK = color === "w" ? castling.wK : castling.bK;
          const canQ = color === "w" ? castling.wQ : castling.bQ;
          if (canK && !board[homeRow][5] && !board[homeRow][6] &&
              board[homeRow][7] === (color === "w" ? "R" : "r") &&
              !isSquareAttacked(board, homeRow, 5, enemy) &&
              !isSquareAttacked(board, homeRow, 6, enemy)) {
            moves.push({ fr: homeRow, fc: 4, tr: homeRow, tc: 6, castle: "K" });
          }
          if (canQ && !board[homeRow][3] && !board[homeRow][2] && !board[homeRow][1] &&
              board[homeRow][0] === (color === "w" ? "R" : "r") &&
              !isSquareAttacked(board, homeRow, 3, enemy) &&
              !isSquareAttacked(board, homeRow, 2, enemy)) {
            moves.push({ fr: homeRow, fc: 4, tr: homeRow, tc: 2, castle: "Q" });
          }
        }
      }
    }
  }
  return moves;
}

function applyMove(state, move) {
  const next = cloneState(state);
  const { board } = next;
  const piece = board[move.fr][move.fc];
  const color = colorOf(piece);
  const target = board[move.tr][move.tc];

  board[move.fr][move.fc] = null;
  board[move.tr][move.tc] = move.promo || piece;

  if (move.ep) {
    board[move.fr][move.tc] = null;
  }

  if (move.castle === "K") {
    board[move.fr][5] = board[move.fr][7];
    board[move.fr][7] = null;
  } else if (move.castle === "Q") {
    board[move.fr][3] = board[move.fr][0];
    board[move.fr][0] = null;
  }

  if (piece === "K") { next.castling.wK = false; next.castling.wQ = false; }
  if (piece === "k") { next.castling.bK = false; next.castling.bQ = false; }
  if (move.fr === 7 && move.fc === 0 || move.tr === 7 && move.tc === 0) next.castling.wQ = false;
  if (move.fr === 7 && move.fc === 7 || move.tr === 7 && move.tc === 7) next.castling.wK = false;
  if (move.fr === 0 && move.fc === 0 || move.tr === 0 && move.tc === 0) next.castling.bQ = false;
  if (move.fr === 0 && move.fc === 7 || move.tr === 0 && move.tc === 7) next.castling.bK = false;

  next.enPassant = move.doublePush
    ? { r: (move.fr + move.tr) / 2, c: move.fc }
    : null;

  next.halfMoves = (piece.toLowerCase() === "p" || target || move.ep) ? 0 : state.halfMoves + 1;
  if (color === "b") next.fullMoves = state.fullMoves + 1;
  next.turn = color === "w" ? "b" : "w";
  return next;
}

function getLegalMoves(state, color = state.turn) {
  return generatePseudoMoves(state, color).filter((m) => {
    const next = applyMove(state, m);
    return !inCheck(next.board, color);
  });
}

function isInsufficientMaterial(board) {
  const pieces = [];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (p && p.toLowerCase() !== "k") pieces.push({ p: p.toLowerCase(), sqColor: (r + c) % 2 });
    }
  }
  if (pieces.length === 0) return true;
  if (pieces.length === 1 && (pieces[0].p === "b" || pieces[0].p === "n")) return true;
  if (pieces.length === 2 && pieces[0].p === "b" && pieces[1].p === "b" && pieces[0].sqColor === pieces[1].sqColor) return true;
  return false;
}

function getGameStatus(state) {
  const legal = getLegalMoves(state, state.turn);
  const check = inCheck(state.board, state.turn);
  if (legal.length === 0) {
    return check
      ? { over: true, result: "checkmate", winner: state.turn === "w" ? "b" : "w" }
      : { over: true, result: "stalemate" };
  }
  if (state.halfMoves >= 100) return { over: true, result: "draw (50-move rule)" };
  if (isInsufficientMaterial(state.board)) return { over: true, result: "draw (insufficient material)" };
  return { over: false, check };
}

function moveToNotation(state, move) {
  if (move.castle === "K") return "O-O";
  if (move.castle === "Q") return "O-O-O";
  const piece = state.board[move.fr][move.fc];
  const lower = piece.toLowerCase();
  const from = sqName(move.fr, move.fc);
  const to = sqName(move.tr, move.tc);
  const cap = move.capture ? "x" : "";
  const promo = move.promo ? `=${move.promo.toUpperCase()}` : "";
  if (lower === "p") return `${move.capture ? from[0] + "x" : ""}${to}${promo}`;
  return `${lower.toUpperCase()}${cap}${to}${promo}`;
}

function parseUserMove(state, rawInput) {
  const legal = getLegalMoves(state, state.turn);
  const clean = rawInput.trim().replace(/[+#?!]/g, "");
  if (!clean) return null;

  if (/^o-o-o$/i.test(clean) || /^0-0-0$/.test(clean)) {
    return legal.find((m) => m.castle === "Q") || null;
  }
  if (/^o-o$/i.test(clean) || /^0-0$/.test(clean)) {
    return legal.find((m) => m.castle === "K") || null;
  }

  // Coordinate notation: e2e4, e2-e4, e2 e4, e7e8q
  const coord = clean.replace(/[\s\-=]+/g, "");
  const cm = coord.match(/^([a-h][1-8])([a-h][1-8])([qrbn])?$/i);
  if (cm) {
    const from = parseSquare(cm[1]);
    const to = parseSquare(cm[2]);
    const promo = cm[3] ? cm[3].toLowerCase() : null;
    const matches = legal.filter((m) => m.fr === from.r && m.fc === from.c && m.tr === to.r && m.tc === to.c);
    if (matches.length) {
      if (promo) return matches.find((m) => m.promo && m.promo.toLowerCase() === promo) || null;
      return matches.find((m) => !m.promo || m.promo.toLowerCase() === "q") || matches[0];
    }
  }

  // SAN notation: e4, exd5, Nf3, Nbd7, R1e2, Qh5, e8Q
  const san = clean.match(/^([NBRQK])?([a-h])?([1-8])?x?([a-h][1-8])=?([QRBN])?$/);
  if (san) {
    const pieceLetter = (san[1] || "P").toLowerCase();
    const disFile = san[2] ? FILES.indexOf(san[2]) : null;
    const disRank = san[3] ? 8 - Number(san[3]) : null;
    const to = parseSquare(san[4]);
    const promo = san[5] ? san[5].toLowerCase() : null;

    const candidates = legal.filter((m) => {
      const p = state.board[m.fr][m.fc].toLowerCase();
      if (p !== pieceLetter) return false;
      if (m.tr !== to.r || m.tc !== to.c) return false;
      if (disFile !== null && m.fc !== disFile) return false;
      if (disRank !== null && m.fr !== disRank) return false;
      if (promo) return m.promo && m.promo.toLowerCase() === promo;
      return !m.promo || m.promo.toLowerCase() === "q";
    });
    if (candidates.length === 1) return candidates[0];
  }

  return null;
}

function evaluateBoard(board) {
  let score = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (!p) continue;
      const w = isWhite(p);
      const lower = p.toLowerCase();
      let val = PIECE_VALUES[lower];
      const idx = w ? r * 8 + c : (7 - r) * 8 + c;
      if (lower === "p") val += PST_PAWN[idx];
      else if (lower === "n") val += PST_KNIGHT[idx];
      score += w ? val : -val;
    }
  }
  return score;
}

function minimax(state, depth, alpha, beta, maximizing) {
  const status = getGameStatus(state);
  if (status.over) {
    if (status.result === "checkmate") return status.winner === "w" ? 100000 + depth : -100000 - depth;
    return 0;
  }
  if (depth === 0) return evaluateBoard(state.board);

  const moves = getLegalMoves(state, state.turn);
  moves.sort((a, b) => (b.capture ? 1 : 0) - (a.capture ? 1 : 0));

  if (maximizing) {
    let best = -Infinity;
    for (const m of moves) {
      const val = minimax(applyMove(state, m), depth - 1, alpha, beta, false);
      if (val > best) best = val;
      if (val > alpha) alpha = val;
      if (beta <= alpha) break;
    }
    return best;
  }
  let best = Infinity;
  for (const m of moves) {
    const val = minimax(applyMove(state, m), depth - 1, alpha, beta, true);
    if (val < best) best = val;
    if (val < beta) beta = val;
    if (beta <= alpha) break;
  }
  return best;
}

function pickBotMove(state) {
  const moves = getLegalMoves(state, state.turn);
  if (!moves.length) return null;
  const maximizing = state.turn === "w";
  let bestScore = maximizing ? -Infinity : Infinity;
  let bestMoves = [];

  for (const m of moves) {
    const score = minimax(applyMove(state, m), 1, -Infinity, Infinity, !maximizing);
    if ((maximizing && score > bestScore) || (!maximizing && score < bestScore)) {
      bestScore = score;
      bestMoves = [m];
    } else if (score === bestScore) {
      bestMoves.push(m);
    }
  }
  return bestMoves[Math.floor(Math.random() * bestMoves.length)];
}

function renderBoard(game, extra = "") {
  let out = "```\n";
  for (let r = 0; r < 8; r++) {
    out += `${8 - r} `;
    for (let c = 0; c < 8; c++) {
      const p = game.board[r][c];
      const cell = p ? PIECE_GLYPHS[p] : ((r + c) % 2 === 0 ? "·" : "‧");
      out += cell + (c < 7 ? " " : "");
    }
    out += "\n";
  }
  out += "  a b c d e f g h\n```";

  const turnLabel = game.turn === "w" ? "⬜ White" : "⬛ Black";
  const last = game.lastMove ? `\n*Last:* ${game.lastMove}` : "";
  return `♟️ *CHESS*\n${out}${last}\n*Turn:* ${turnLabel}${extra}`;
}

function playerTag(jid) {
  return "@" + String(jid || "").split("@")[0].split(":")[0];
}

function commitMove(game, move) {
  const notation = moveToNotation(game, move);
  const next = applyMove(game, move);
  game.board = next.board;
  game.turn = next.turn;
  game.castling = next.castling;
  game.enPassant = next.enPassant;
  game.halfMoves = next.halfMoves;
  game.fullMoves = next.fullMoves;
  game.lastMove = `${notation} (${sqName(move.fr, move.fc)}→${sqName(move.tr, move.tc)})`;
  game.lastSquares = { fr: move.fr, fc: move.fc, tr: move.tr, tc: move.tc };
  game.history.push(notation);
  return getGameStatus(game);
}

async function renderBoardImage(game) {
  const sq = 72;
  const pad = 28;
  const size = sq * 8 + pad * 2;
  const status = getGameStatus(game);
  const checkedKing = status.check ? findKing(game.board, game.turn) : null;

  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">`;
  svg += `<rect width="${size}" height="${size}" fill="#2b2623"/>`;

  for (let i = 0; i < 8; i++) {
    const x = pad + i * sq + sq / 2;
    const y = pad + i * sq + sq / 2 + 5;
    svg += `<text x="${x}" y="19" fill="#d6cbb8" font-family="Arial, sans-serif" font-size="14" font-weight="bold" text-anchor="middle">${FILES[i]}</text>`;
    svg += `<text x="${x}" y="${size - 9}" fill="#d6cbb8" font-family="Arial, sans-serif" font-size="14" font-weight="bold" text-anchor="middle">${FILES[i]}</text>`;
    svg += `<text x="14" y="${y}" fill="#d6cbb8" font-family="Arial, sans-serif" font-size="14" font-weight="bold" text-anchor="middle">${8 - i}</text>`;
    svg += `<text x="${size - 14}" y="${y}" fill="#d6cbb8" font-family="Arial, sans-serif" font-size="14" font-weight="bold" text-anchor="middle">${8 - i}</text>`;
  }

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const x = pad + c * sq;
      const y = pad + r * sq;
      const isLight = (r + c) % 2 === 0;
      let fill = isLight ? "#eeeed2" : "#769656";

      if (game.lastSquares && ((game.lastSquares.fr === r && game.lastSquares.fc === c) || (game.lastSquares.tr === r && game.lastSquares.tc === c))) {
        fill = isLight ? "#f6f669" : "#baca2b";
      }
      if (checkedKing && checkedKing.r === r && checkedKing.c === c) {
        fill = "#e04848";
      }

      svg += `<rect x="${x}" y="${y}" width="${sq}" height="${sq}" fill="${fill}"/>`;

      const p = game.board[r][c];
      if (p) {
        const glyph = PIECE_GLYPHS[p];
        const whitePiece = isWhite(p);
        const cx = x + sq / 2;
        const cy = y + sq / 2 + 19;
        if (whitePiece) {
          svg += `<text x="${cx}" y="${cy}" font-family="DejaVu Sans, Segoe UI Symbol, Arial Unicode MS, sans-serif" font-size="52" text-anchor="middle" fill="#ffffff" stroke="#1a1a1a" stroke-width="2.2" paint-order="stroke">${glyph}</text>`;
        } else {
          svg += `<text x="${cx}" y="${cy}" font-family="DejaVu Sans, Segoe UI Symbol, Arial Unicode MS, sans-serif" font-size="52" text-anchor="middle" fill="#181818" stroke="#ffffff" stroke-width="0.8" paint-order="stroke">${glyph}</text>`;
        }
      }
    }
  }

  svg += `</svg>`;
  return await sharp(Buffer.from(svg)).png().toBuffer();
}

async function sendBoard(m, game, extra = "", extraOpts = {}) {
  const turnLabel = game.turn === "w" ? "⬜ White" : "⬛ Black";
  const last = game.lastMove ? `\n*Last:* ${game.lastMove}` : "";
  const caption = `♟️ *CHESS*${last}\n*Turn:* ${turnLabel}${extra}`;
  try {
    const img = await renderBoardImage(game);
    return await m.send(img, { caption, ...extraOpts }, "image");
  } catch (_) {
    return await m.send(renderBoard(game, extra), extraOpts);
  }
}

async function onCommand(m, match) {
  const arg = (match || "").trim().toLowerCase();
  const chat = m.chat || m.jid;
  const sender = m.sender;
  const existing = games.get(chat);

  if (arg === "resign" || arg === "end" || arg === "stop") {
    if (!existing) return m.reply("_No active chess game in this chat._");
    if (!existing.vsBot && existing.white !== sender && existing.black !== sender) {
      return m.reply("_Only players in the game can resign._");
    }
    games.delete(chat);
    const loser = existing.turn === "w" ? "White" : "Black";
    return m.reply(`🏳️ *Chess game ended.* ${loser} resigned.`);
  }

  if (arg === "board") {
    if (!existing) return m.reply("_No active chess game. Start one with `.chess`_");
    return sendBoard(m, existing);
  }

  if (arg === "moves") {
    if (!existing) return m.reply("_No active chess game. Start one with `.chess`_");
    const list = getLegalMoves(existing).map((mv) => `${sqName(mv.fr, mv.fc)}${sqName(mv.tr, mv.tc)} (${moveToNotation(existing, mv)})`);
    return m.reply(`*Legal moves (${list.length}):*\n${list.join(", ")}`);
  }

  if (existing) {
    const move = parseUserMove(existing, match);
    if (move) return await playTurn(m, existing, move);
    return m.reply("_A chess game is already running here! Send a move like `e2e4` or `Nf3`, or `.chess resign` to end it._");
  }

  const mentioned = m.mention?.[0] || m.quoted?.sender || m.reply_message?.sender;
  const vsBot = !mentioned || mentioned === sender || arg === "bot" || arg === "ai";
  const white = sender;
  const black = vsBot ? "BOT" : mentioned;
  const game = createGame(chat, white, black, vsBot);
  games.set(chat, game);

  const info = vsBot
    ? `\n_You are White vs Pivi. Reply with a move like \`e2e4\` or \`Nf3\`._`
    : `\n⬜ ${playerTag(white)} vs ⬛ ${playerTag(black)}\n_Send a move like \`e2e4\` or \`Nf3\`._`;
  return sendBoard(m, game, info, vsBot ? {} : { mentions: [white, black] });
}

async function playTurn(m, game, move) {
  const chat = game.chat;
  const status = commitMove(game, move);

  if (status.over) {
    games.delete(chat);
    const endMsg = status.result === "checkmate"
      ? `\n🏆 *CHECKMATE!* ${status.winner === "w" ? "⬜ White" : "⬛ Black"} wins!`
      : `\n🤝 *Game over:* ${status.result}`;
    return sendBoard(m, game, endMsg);
  }

  if (game.vsBot && game.turn === "b") {
    const botMove = pickBotMove(game);
    if (botMove) {
      const botStatus = commitMove(game, botMove);
      if (botStatus.over) {
        games.delete(chat);
        const endMsg = botStatus.result === "checkmate"
          ? `\n🏆 *CHECKMATE!* ${botStatus.winner === "w" ? "⬜ White" : "⬛ Black"} wins!`
          : `\n🤝 *Game over:* ${botStatus.result}`;
        return sendBoard(m, game, endMsg);
      }
      return sendBoard(m, game, botStatus.check ? "\n⚠️ *Check!*" : "");
    }
  }

  return sendBoard(m, game, status.check ? "\n⚠️ *Check!*" : "");
}

async function onText(m) {
  if (m.isBot) return false;
  const chat = m.chat || m.jid;
  const game = games.get(chat);
  if (!game) return false;

  const text = (m.body || "").trim();
  if (!text || text.startsWith(m.prefix || ".")) return false;

  const currentPlayer = game.turn === "w" ? game.white : game.black;
  if (!game.vsBot && m.sender !== currentPlayer) return false;
  if (game.vsBot && game.turn === "b") return false;

  const move = parseUserMove(game, text);
  if (!move) return false;

  await playTurn(m, game, move);
  return true;
}

module.exports = { onCommand, onText, createGame, parseUserMove, getLegalMoves, getGameStatus };
