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
const sentIds = new Set();

function normJid(jid) {
  return String(jid || "").split("@")[0].split(":")[0];
}

function getPlayerId(m) {
  if (m?.sender) return normJid(m.sender);
  if (m?.fromMe && m?.client?.user?.id) return normJid(m.client.user.id);
  return normJid(m?.chat || m?.jid);
}

function rememberSent(sent) {
  const id = sent?.key?.id || sent?.id;
  if (id) {
    sentIds.add(id);
    if (sentIds.size > 300) {
      sentIds.delete(sentIds.values().next().value);
    }
  }
  return sent;
}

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

function createGame(chat, white, black, vsBot = false, whiteJid = white, blackJid = black) {
  return {
    chat,
    board: createInitialBoard(),
    turn: "w",
    white,
    black,
    whiteJid,
    blackJid,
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

  // Coordinate notation: e2e4, e2-e4, e2 e4, e2 to e4, e2->e4, e7e8q
  const coord = clean.replace(/\bto\b/gi, "").replace(/->/g, "").replace(/[\s\-=]+/g, "");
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

  // Standard SAN first (distinguishes 'B' Bishop vs 'b'-file pawn), then lowercase SAN fallback
  const sanPatterns = [
    /^([NBRQK])?([a-h])?([1-8])?x?([a-h][1-8])=?([QRBNqrbn])?$/,
    /^([NBRQKnbrqk])?([a-hA-H])?([1-8])?[xX]?([a-hA-H][1-8])=?([QRBNqrbn])?$/,
  ];
  for (const re of sanPatterns) {
    const san = clean.match(re);
    if (!san) continue;
    const pieceLetter = (san[1] || "P").toLowerCase();
    const disFile = san[2] ? FILES.indexOf(san[2].toLowerCase()) : null;
    const disRank = san[3] ? 8 - Number(san[3]) : null;
    const to = parseSquare(san[4].toLowerCase());
    const promo = san[5] ? san[5].toLowerCase() : null;
    if (!to) continue;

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

function renderSvgPiece(piece, x, y, sq) {
  const white = isWhite(piece);
  const type = piece.toLowerCase();
  const fill = white ? "#ffffff" : "#1f1f1f";
  const stroke = "#141414";
  const detail = white ? "#1a1a1a" : "#e5e5e5";
  const scale = (sq / 45).toFixed(4);
  let shapes = "";

  if (type === "p") {
    shapes =
      `<circle cx="22.5" cy="13.5" r="5.2"/>` +
      `<path d="M16.5,20.5 Q22.5,18.5 28.5,20.5 L26.5,24 Q28,29.5 31.5,34.5 L13.5,34.5 Q17,29.5 18.5,24 Z"/>` +
      `<rect x="11" y="34.5" width="23" height="3.2" rx="1.2"/>` +
      `<rect x="9.5" y="37.7" width="26" height="3.5" rx="1.2"/>`;
  } else if (type === "r") {
    shapes =
      `<path d="M11.5,10 L15.5,10 L15.5,13.5 L19.5,13.5 L19.5,10 L25.5,10 L25.5,13.5 L29.5,13.5 L29.5,10 L33.5,10 L33.5,17 L30.5,19.5 L30.5,32 L33.5,34.5 L11.5,34.5 L14.5,32 L14.5,19.5 L11.5,17 Z"/>` +
      `<rect x="9.5" y="34.5" width="26" height="3.2" rx="1"/>` +
      `<rect x="8.5" y="37.7" width="28" height="3.5" rx="1"/>` +
      `<path d="M14.5,19.5 L30.5,19.5 M14.5,32 L30.5,32" fill="none" stroke="${detail}" stroke-width="1.3"/>`;
  } else if (type === "n") {
    shapes =
      `<path d="M19,8.5 L22,11 L17.5,13 L11,18.5 C9.5,20 10,22.5 11.5,23.5 L13,24 C15,24.5 16.5,23 18.5,22 L21.5,21.5 C20.5,25 15,28 14,34.5 L34.5,34.5 C35.5,22 33,13 26.5,10 L25,7.5 L22.5,10.5 Z"/>` +
      `<rect x="10.5" y="34.5" width="26" height="3.2" rx="1"/>` +
      `<rect x="9" y="37.7" width="29" height="3.5" rx="1"/>` +
      `<circle cx="16.5" cy="16.2" r="1.4" fill="${detail}" stroke="none"/>` +
      `<path d="M29,14 C31.5,19 32.5,26 31.5,32.5" fill="none" stroke="${detail}" stroke-width="1.4" stroke-linecap="round"/>`;
  } else if (type === "b") {
    shapes =
      `<circle cx="22.5" cy="8" r="2.6"/>` +
      `<path d="M22.5,11 C17,14.5 14.5,21.5 16.5,28.5 L15,31.5 L30,31.5 L28.5,28.5 C30.5,21.5 28,14.5 22.5,11 Z"/>` +
      `<rect x="13.5" y="31.5" width="18" height="3" rx="1.2"/>` +
      `<rect x="11" y="34.5" width="23" height="3" rx="1"/>` +
      `<rect x="9.5" y="37.5" width="26" height="3.5" rx="1"/>` +
      `<path d="M18.5,24 L26,16.5" fill="none" stroke="${detail}" stroke-width="2" stroke-linecap="round"/>`;
  } else if (type === "q") {
    shapes =
      `<circle cx="8.5" cy="13.5" r="2"/>` +
      `<circle cx="15.2" cy="10.5" r="2"/>` +
      `<circle cx="22.5" cy="9.2" r="2.1"/>` +
      `<circle cx="29.8" cy="10.5" r="2"/>` +
      `<circle cx="36.5" cy="13.5" r="2"/>` +
      `<path d="M9,15 L14.5,24 L15.5,12 L20.5,23 L22.5,11 L24.5,23 L29.5,12 L30.5,24 L36,15 L32,33 L13,33 Z"/>` +
      `<rect x="11.5" y="33" width="22" height="3.5" rx="1"/>` +
      `<rect x="10" y="36.5" width="25" height="4" rx="1.2"/>` +
      `<path d="M14,29.5 L31,29.5" fill="none" stroke="${detail}" stroke-width="1.3"/>`;
  } else if (type === "k") {
    shapes =
      `<path d="M20.8,5.5 L24.2,5.5 L24.2,8 L27,8 L27,11.2 L24.2,11.2 L24.2,14 L20.8,14 L20.8,11.2 L18,11.2 L18,8 L20.8,8 Z"/>` +
      `<path d="M22.5,15 C19,12.5 11.5,14 11.5,20.5 C11.5,25.5 15,28.5 15,33 L30,33 C30,28.5 33.5,25.5 33.5,20.5 C33.5,14 26,12.5 22.5,15 Z"/>` +
      `<rect x="12" y="33" width="21" height="3.5" rx="1"/>` +
      `<rect x="10.5" y="36.5" width="24" height="4" rx="1.2"/>` +
      `<path d="M22.5,15.5 L22.5,30 M16,29.5 L29,29.5" fill="none" stroke="${detail}" stroke-width="1.5"/>`;
  }

  return `<g transform="translate(${x}, ${y}) scale(${scale})" fill="${fill}" stroke="${stroke}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round">${shapes}</g>`;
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
        svg += renderSvgPiece(p, x, y, sq);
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
    const sent = await m.send(img, { caption, ...extraOpts }, "image");
    return rememberSent(sent);
  } catch (_) {
    const sent = await m.send(renderBoard(game, extra), extraOpts);
    return rememberSent(sent);
  }
}

async function onCommand(m, match) {
  const arg = (match || "").trim().toLowerCase();
  const chat = m.chat || m.jid;
  const senderJid = m.sender || (m.fromMe ? m.client?.user?.id : m.chat) || chat;
  const sender = getPlayerId(m);
  const existing = games.get(chat);

  if (arg === "resign" || arg === "end" || arg === "stop" || arg === "forfeit") {
    if (!existing) return m.reply("_No active chess game in this chat._");
    if (existing.vsBot ? existing.white !== sender : existing.white !== sender && existing.black !== sender) {
      return m.reply("_Only players in the game can resign._");
    }
    games.delete(chat);
    const loser = existing.vsBot ? "White" : (sender === existing.white ? "White" : "Black");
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

  if (arg === "new" || arg === "reset" || arg === "restart") {
    if (existing) {
      if (existing.vsBot ? existing.white !== sender : existing.white !== sender && existing.black !== sender) {
        return m.reply("_Only players in the game can restart it._");
      }
      games.delete(chat);
    }
  } else if (existing) {
    if ((match || "").trim()) {
      const currentPlayer = existing.turn === "w" ? existing.white : existing.black;
      if (!existing.vsBot && sender !== currentPlayer) {
        const currentJid = existing.turn === "w" ? existing.whiteJid : existing.blackJid;
        return m.reply(`_It's not your turn! Waiting for ${existing.turn === "w" ? "White" : "Black"} (${playerTag(currentJid)})._`);
      }
      if (existing.vsBot && (sender !== existing.white || existing.turn !== "w")) {
        return m.reply("_Only the White player can move in this bot game._");
      }
      const move = parseUserMove(existing, match);
      if (move) return await playTurn(m, existing, move);
      return m.reply("_Illegal or unrecognized move. Try `e2e4` or `Nf3`, or use `.chess moves` to list legal moves._");
    }
    return m.reply("_A chess game is already running here! Send a move like `e2e4` or `Nf3`, `.chess board`, `.chess moves`, or `.chess resign`._");
  }

  const replySender = m.reply_message?.sender || m.quoted?.sender;
  const replyFromBot = Boolean(m.reply_message?.fromMe || m.quoted?.fromMe);
  const mentionedRaw = m.mention?.[0] || (replyFromBot ? null : replySender);
  const mentioned = normJid(mentionedRaw);
  const botId = normJid(m.client?.user?.id);
  const vsBot = !mentioned || mentioned === sender || (botId && mentioned === botId) || arg === "bot" || arg === "ai";
  const white = sender;
  const black = vsBot ? "BOT" : mentioned;
  const whiteJid = senderJid;
  const blackJid = vsBot ? "BOT" : mentionedRaw;
  const game = createGame(chat, white, black, vsBot, whiteJid, blackJid);
  games.set(chat, game);

  const info = vsBot
    ? `\n_You are White vs Pivi. Send a move like \`e2e4\`, \`Nf3\`, or \`resign\`._`
    : `\n⬜ ${playerTag(whiteJid)} vs ⬛ ${playerTag(blackJid)}\n_Send a move like \`e2e4\`, \`Nf3\`, or \`resign\`._`;
  return sendBoard(m, game, info, vsBot ? {} : { mentions: [whiteJid, blackJid] });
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

  const nextJid = !game.vsBot ? (game.turn === "w" ? game.whiteJid : game.blackJid) : null;
  const turnPing = nextJid ? `\n*Player:* ${playerTag(nextJid)}` : "";
  const extra = `${status.check ? "\n⚠️ *Check!*" : ""}${turnPing}`;
  return sendBoard(m, game, extra, nextJid ? { mentions: [nextJid] } : {});
}

async function onText(m) {
  if (sentIds.has(m.id) || (m.isBot && !m.fromMe)) return false;
  const chat = m.chat || m.jid;
  const game = games.get(chat);
  if (!game) return false;

  const text = (m.body || "").trim();
  if (!text || text.startsWith(m.prefix || ".")) return false;

  const sender = getPlayerId(m);
  if (/^(resign|forfeit)$/i.test(text)) {
    if (game.vsBot ? sender !== game.white : game.white !== sender && game.black !== sender) {
      return false;
    }
    games.delete(chat);
    const loser = game.vsBot ? "White" : (sender === game.white ? "White" : "Black");
    await m.reply(`🏳️ *Chess game ended.* ${loser} resigned.`);
    return true;
  }

  const currentPlayer = game.turn === "w" ? game.white : game.black;
  if (!game.vsBot && sender !== currentPlayer) return false;
  if (game.vsBot && (game.turn !== "w" || sender !== game.white)) return false;

  const move = parseUserMove(game, text);
  if (!move) return false;

  await playTurn(m, game, move);
  return true;
}

module.exports = { onCommand, onText, createGame, parseUserMove, getLegalMoves, getGameStatus };
