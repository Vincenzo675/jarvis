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
const WAITING_TTL_MS = 10 * 60 * 1000;
const BOT_KEYWORDS = new Set(["bot", "ai", "cpu", "computer", "pivi"]);
const PVP_KEYWORDS = new Set(["pvp", "2p", "vs", "multi", "2player", "lobby", "open", "friend", "challenge"]);

function normJid(jid) {
  return String(jid || "").split("@")[0].split(":")[0];
}

function normalizeFullJid(jid) {
  return String(jid || "").trim().toLowerCase().replace(/:\d+@/, "@");
}

function isUserJidOrLid(jid) {
  return /@(s\.whatsapp\.net|lid)$/i.test(String(jid || ""));
}

function buildDefaultIds(...rawIds) {
  const set = new Set();
  for (const raw of rawIds) {
    const id = normalizeFullJid(raw);
    if (id) set.add(id);
  }
  return [...set];
}

async function resolveIds(m, ...rawIds) {
  const set = new Set();
  for (const raw of rawIds) {
    const id = normalizeFullJid(raw);
    if (!id) continue;
    set.add(id);
    try {
      if (id.endsWith("@lid")) {
        const jid = await m?.store?.lidToJid?.(id);
        if (jid) set.add(normalizeFullJid(jid));
      } else if (id.endsWith("@s.whatsapp.net")) {
        const lid = await m?.store?.jidToLid?.(id);
        if (lid) set.add(normalizeFullJid(lid));
      }
    } catch (_) {}
  }
  return [...set];
}

async function resolveSenderIds(m) {
  if (m?.fromMe) {
    const ids = await resolveIds(m, m?.client?.user?.jid, m?.client?.user?.lid, m?.client?.user?.id, m?.sender, m?.lid);
    if (ids.length) return ids;
  }
  const ids = await resolveIds(m, m?.sender, m?.lid, m?.key?.participantAlt, m?.key?.participant);
  if (ids.length) return ids;
  return buildDefaultIds(m?.chat || m?.jid);
}

async function getBotSelfIds(m) {
  return resolveIds(m, m?.client?.user?.jid, m?.client?.user?.lid, m?.client?.user?.id);
}

function sameIdentity(idsA, idsB) {
  const listA = Array.isArray(idsA) ? idsA : [idsA];
  const listB = Array.isArray(idsB) ? idsB : [idsB];
  for (const rawA of listA) {
    const a = normalizeFullJid(rawA);
    if (!a) continue;
    for (const rawB of listB) {
      const b = normalizeFullJid(rawB);
      if (!b) continue;
      if (a === b) return true;
      if (!a.includes("@") || !b.includes("@")) {
        if (normJid(a) && normJid(a) === normJid(b)) return true;
      }
    }
  }
  return false;
}

function getPlayerId(m) {
  if (m?.sender) return normJid(m.sender);
  if (m?.fromMe && m?.client?.user?.id) return normJid(m.client.user.id);
  return normJid(m?.chat || m?.jid);
}

function getMentions(m) {
  if (Array.isArray(m?.mention?.jid)) return m.mention.jid.filter(Boolean);
  if (Array.isArray(m?.mention)) return m.mention.filter(Boolean);
  return [];
}

function getActiveGame(chat) {
  const game = games.get(chat);
  if (!game) return null;
  if (game.state === "waiting" && game.updatedAt && Date.now() - game.updatedAt > WAITING_TTL_MS) {
    games.delete(chat);
    return null;
  }
  return game;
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

async function replySafe(m, text, opts = {}) {
  const sent = await m.reply(text, opts);
  return rememberSent(sent);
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

function createGame(chat, white, black, vsBot = false, whiteJid = white, blackJid = black, extra = {}) {
  const whiteIds = extra.whiteIds || buildDefaultIds(whiteJid, white);
  const blackIds = extra.blackIds || (vsBot ? ["BOT"] : buildDefaultIds(blackJid, black));
  return {
    chat,
    board: createInitialBoard(),
    turn: "w",
    state: extra.state || "playing",
    white,
    black,
    whiteJid,
    blackJid,
    whiteIds,
    blackIds,
    whiteName: extra.whiteName || (isUserJidOrLid(whiteJid) ? `+${normJid(whiteJid)}` : String(white || "White")),
    blackName: extra.blackName || (vsBot ? "Pivi" : (isUserJidOrLid(blackJid) ? `+${normJid(blackJid)}` : String(black || "Black"))),
    vsBot,
    drawOffer: null,
    castling: { wK: true, wQ: true, bK: true, bQ: true },
    enPassant: null,
    halfMoves: 0,
    fullMoves: 1,
    lastMove: null,
    lastSquares: null,
    history: [],
    createdAt: Date.now(),
    updatedAt: Date.now(),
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

function playerTag(jid) {
  return "@" + String(jid || "").split("@")[0].split(":")[0];
}

function getPreferredSenderJid(m, fallback) {
  if (m?.fromMe) {
    return m?.client?.user?.jid || m?.client?.user?.lid || m?.client?.user?.id || m?.sender || fallback;
  }
  return m?.sender || m?.lid || m?.key?.participantAlt || m?.key?.participant || fallback;
}

async function getGroupAddressingMode(m) {
  if (!m?.isGroup) return null;
  try {
    const meta = await m?.store?.fetchGroupMetadata?.(m.chat || m.jid);
    return meta?.addressingMode || null;
  } catch (_) {
    return null;
  }
}

async function resolveDisplayName(m, ids = [], preferredJid = "", fallbackName = "") {
  const cleanFallback = String(fallbackName || "").replace(/[\r\n]+/g, " ").trim();
  if (cleanFallback) return cleanFallback;

  const candidates = [...new Set([
    ...ids.filter((id) => id.endsWith("@s.whatsapp.net")),
    preferredJid,
    ...ids,
  ].filter(Boolean))];

  for (const id of candidates) {
    try {
      const name = await m?.store?.getName?.(id);
      if (name && name !== "unknown" && !/^\d{10,}$/.test(name)) {
        return String(name).replace(/[\r\n]+/g, " ").trim();
      }
    } catch (_) {}
  }

  const phoneJid = candidates.find((id) => id.endsWith("@s.whatsapp.net")) || preferredJid;
  if (phoneJid && phoneJid.endsWith("@lid")) return "Player";
  const num = normJid(phoneJid);
  return num ? `+${num}` : "Player";
}

function pickMentionJid(ids = [], fallbackJid = "", addressingMode = null) {
  const preferredSuffix = addressingMode === "lid" ? "@lid" : "@s.whatsapp.net";
  const match = ids.find((id) => id.endsWith(preferredSuffix));
  if (match) return match;
  const anyUser = ids.find(isUserJidOrLid);
  if (anyUser) return anyUser;
  return isUserJidOrLid(fallbackJid) ? normalizeFullJid(fallbackJid) : null;
}

function formatSideLabel(m, game, color, addressingMode, mentionsOut, useTag = true) {
  if (game.vsBot && color === "b") return "🤖 Pivi";
  const ids = color === "w" ? (game.whiteIds || []) : (game.blackIds || []);
  const jid = color === "w" ? game.whiteJid : game.blackJid;
  const name = color === "w" ? game.whiteName : game.blackName;
  if (m?.isGroup && useTag) {
    const mentionJid = pickMentionJid(ids, jid, addressingMode);
    if (mentionJid) {
      if (mentionsOut && !mentionsOut.includes(mentionJid)) mentionsOut.push(mentionJid);
      return playerTag(mentionJid);
    }
  }
  return name || (isUserJidOrLid(jid) ? `+${normJid(jid)}` : (color === "w" ? "White" : "Black"));
}

function buildBoardCaption(m, game, extra = "", addressingMode = null, opts = {}) {
  const mentions = [...new Set((opts.mentions || []).filter(Boolean))];
  const matchupMentions = Boolean(opts.includeMatchupMentions);
  const wLabel = formatSideLabel(m, game, "w", addressingMode, mentions, matchupMentions);
  const bLabel = formatSideLabel(m, game, "b", addressingMode, mentions, matchupMentions);
  const matchup = `\n⬜ ${wLabel} vs ⬛ ${bLabel}`;
  const last = game.lastMove ? `\n*Last:* ${game.lastMove}` : "";
  let turnLine = "";
  if (!opts.gameOver && game.state !== "waiting") {
    const turnSide = game.turn === "w" ? "⬜ White" : "⬛ Black";
    if (!game.vsBot) {
      const turnPlayer = formatSideLabel(m, game, game.turn, addressingMode, mentions, true);
      turnLine = `\n*Turn:* ${turnSide} (${turnPlayer})`;
    } else {
      turnLine = `\n*Turn:* ${turnSide}`;
    }
  }
  return {
    caption: `♟️ *CHESS*${matchup}${last}${turnLine}${extra}`,
    mentions,
  };
}

function renderBoard(game, extra = "", captionOverride = null) {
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

  if (captionOverride) {
    return `${captionOverride}\n${out}`;
  }
  const turnLabel = game.turn === "w" ? "⬜ White" : "⬛ Black";
  const last = game.lastMove ? `\n*Last:* ${game.lastMove}` : "";
  return `♟️ *CHESS*\n${out}${last}\n*Turn:* ${turnLabel}${extra}`;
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
  game.drawOffer = null;
  game.updatedAt = Date.now();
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
  const addressingMode = await getGroupAddressingMode(m);
  const { caption, mentions } = buildBoardCaption(m, game, extra, addressingMode, extraOpts);
  const sendOpts = { ...extraOpts };
  delete sendOpts.gameOver;
  delete sendOpts.includeMatchupMentions;
  if (mentions.length) sendOpts.mentions = mentions;
  else delete sendOpts.mentions;

  try {
    const img = await renderBoardImage(game);
    const sent = await m.send(img, { caption, ...sendOpts }, "image");
    return rememberSent(sent);
  } catch (_) {
    const sent = await m.send(renderBoard(game, extra, caption), sendOpts);
    return rememberSent(sent);
  }
}

function buildHelpText(prefix = ".") {
  return (
    `♟️ *CHESS GUIDE*\n\n` +
    `*1 Player (vs Bot):*\n` +
    `• *${prefix}chess* — Play White vs Pivi\n` +
    `• *${prefix}chess bot* — Play vs Pivi (works in DMs too)\n\n` +
    `*2 Players:*\n` +
    `• *${prefix}chess @user* — Challenge someone (or reply to their message)\n` +
    `• *${prefix}chess pvp* — Open a 2-player lobby in group (or play peer in DM)\n` +
    `• *${prefix}chess @a @b* — Start a match between two users (owner/sudo)\n` +
    `• *join* / *${prefix}chess join* — Join an open 2-player lobby as Black\n\n` +
    `*Controls:*\n` +
    `• *Move:* Send \`e2e4\`, \`Nf3\`, \`O-O\`, or \`e8=Q\` directly in chat\n` +
    `• *${prefix}chess board* — Show current board\n` +
    `• *${prefix}chess moves* — List legal moves\n` +
    `• *${prefix}chess draw* / *accept* — Offer or accept a draw (2-player)\n` +
    `• *${prefix}chess resign* / *end* — Resign or end the game`
  );
}

async function joinLobby(m, game, { silent = false } = {}) {
  if (!game || game.state !== "waiting") {
    if (!silent) {
      await replySafe(m, "_No open chess lobby in this chat. Start one with `.chess pvp` or `.chess @user`._");
    }
    return false;
  }

  const chat = m.chat || m.jid;
  const senderIds = await resolveSenderIds(m);
  if (sameIdentity(game.whiteIds, senderIds)) {
    if (!silent) {
      await replySafe(m, "_You are already White in this lobby! Wait for another player to send `join`._");
    }
    return false;
  }

  const current = getActiveGame(chat);
  if (current !== game || game.state !== "waiting") return false;

  const senderJid = getPreferredSenderJid(m, chat);
  const blackName = await resolveDisplayName(m, senderIds, senderJid, m?.pushName || (m?.fromMe ? m?.client?.user?.name : ""));

  game.black = normJid(senderJid) || senderIds[0] || "BLACK";
  game.blackJid = senderJid;
  game.blackIds = senderIds;
  game.blackName = blackName;
  game.state = "playing";
  game.updatedAt = Date.now();

  await sendBoard(m, game, `\n✅ *2-Player Chess started!*\n_Send a move like \`e2e4\`, \`Nf3\`, or \`resign\`._`, {
    includeMatchupMentions: true,
  });
  return true;
}

async function handleResignOrEnd(m, game, senderIds, cmd, isPrivileged, { silent = false } = {}) {
  const chat = game.chat;
  const isWhite = sameIdentity(game.whiteIds, senderIds);
  const isBlack = !game.vsBot && sameIdentity(game.blackIds, senderIds);

  if (game.state === "waiting") {
    if (!isWhite && !isPrivileged) {
      if (!silent) await replySafe(m, "_Only the lobby creator (or owner/sudo) can cancel this lobby._");
      return !silent;
    }
    games.delete(chat);
    await replySafe(m, "🛑 *Chess lobby cancelled.*");
    return true;
  }

  if (!isWhite && !isBlack) {
    if (isPrivileged && (cmd === "end" || cmd === "stop" || cmd === "cancel")) {
      games.delete(chat);
      await replySafe(m, "🛑 *Chess game ended.*");
      return true;
    }
    if (!silent) await replySafe(m, "_Only players in the game can resign._");
    return !silent;
  }

  games.delete(chat);
  if (game.vsBot) {
    await replySafe(m, "🏳️ *Chess game ended.* White resigned.");
    return true;
  }

  const addressingMode = await getGroupAddressingMode(m);
  const mentions = [];
  const loserColor = isWhite ? "w" : "b";
  const winnerColor = isWhite ? "b" : "w";
  const loserLabel = formatSideLabel(m, game, loserColor, addressingMode, mentions, true);
  const winnerLabel = formatSideLabel(m, game, winnerColor, addressingMode, mentions, true);
  const loserSide = isWhite ? "⬜ White" : "⬛ Black";
  const winnerSide = isWhite ? "⬛ Black" : "⬜ White";

  await replySafe(
    m,
    `🏳️ *Chess game ended.* ${loserSide} (${loserLabel}) resigned.\n🏆 ${winnerSide} (${winnerLabel}) wins!`,
    mentions.length ? { mentions } : {}
  );
  return true;
}

async function handleDrawAction(m, game, senderIds, action = "draw") {
  if (game.vsBot) {
    await replySafe(m, "_Draw offers are for 2-player games. Send `resign` to end a bot game._");
    return true;
  }
  const isWhite = sameIdentity(game.whiteIds, senderIds);
  const isBlack = sameIdentity(game.blackIds, senderIds);
  if (!isWhite && !isBlack) {
    await replySafe(m, "_Only players in the game can offer or accept a draw._");
    return true;
  }

  const senderColor = isWhite ? "w" : "b";
  const otherColor = isWhite ? "b" : "w";
  const addressingMode = await getGroupAddressingMode(m);

  if (game.drawOffer && game.drawOffer === otherColor) {
    games.delete(game.chat);
    await sendBoard(m, game, "\n🤝 *Game over:* draw by agreement", {
      gameOver: true,
      includeMatchupMentions: true,
    });
    return true;
  }

  if (action === "accept") {
    await replySafe(m, "_No pending draw offer to accept._");
    return true;
  }

  if (game.drawOffer === senderColor) {
    await replySafe(m, "_Draw offer already sent. Waiting for your opponent to accept (or play a move to decline)._");
    return true;
  }

  game.drawOffer = senderColor;
  game.updatedAt = Date.now();
  const mentions = [];
  const offerer = formatSideLabel(m, game, senderColor, addressingMode, mentions, true);
  const opponent = formatSideLabel(m, game, otherColor, addressingMode, mentions, true);
  await replySafe(
    m,
    `🤝 ${offerer} offered a draw to ${opponent}.\n_Send \`accept\` (or \`.chess accept\`) to agree, or play a move to decline._`,
    mentions.length ? { mentions } : {}
  );
  return true;
}

async function createAndStartMatch(m, chat, whiteSpec, blackSpec, vsBot, infoNote = "") {
  const game = createGame(
    chat,
    normJid(whiteSpec.jid) || whiteSpec.ids[0] || "WHITE",
    vsBot ? "BOT" : (normJid(blackSpec.jid) || blackSpec.ids[0] || "BLACK"),
    vsBot,
    whiteSpec.jid,
    vsBot ? "BOT" : blackSpec.jid,
    {
      state: "playing",
      whiteIds: whiteSpec.ids,
      blackIds: vsBot ? ["BOT"] : blackSpec.ids,
      whiteName: whiteSpec.name,
      blackName: vsBot ? "Pivi" : blackSpec.name,
    }
  );
  games.set(chat, game);
  return sendBoard(m, game, infoNote, { includeMatchupMentions: !vsBot });
}

async function onCommand(m, match) {
  const rawMatch = (match || "").trim();
  const lower = rawMatch.toLowerCase();
  const tokens = lower.split(/\s+/).filter(Boolean);
  const cmd = tokens[0] || "";
  const prefix = (m.prefix || ".").replace(/[\^\[\]\\]/g, "").slice(0, 1) || ".";
  const chat = m.chat || m.jid;
  const senderIds = await resolveSenderIds(m);
  const senderJid = getPreferredSenderJid(m, chat);
  const botSelfIds = await getBotSelfIds(m);
  const isPrivileged = Boolean(m.fromMe || m.isOwner);
  let existing = getActiveGame(chat);

  if (cmd === "help" || cmd === "?" || cmd === "rules") {
    return replySafe(m, buildHelpText(prefix));
  }

  if (cmd === "resign" || cmd === "end" || cmd === "stop" || cmd === "forfeit" || cmd === "cancel" || cmd === "quit") {
    if (!existing) return replySafe(m, "_No active chess game in this chat._");
    return handleResignOrEnd(m, existing, senderIds, cmd, isPrivileged);
  }

  if (cmd === "board" || cmd === "status" || cmd === "show") {
    if (!existing) return replySafe(m, `_No active chess game. Start one with \`${prefix}chess\`, \`${prefix}chess @user\`, or \`${prefix}chess pvp\`._`);
    if (existing.state === "waiting") {
      const addressingMode = await getGroupAddressingMode(m);
      const mentions = [];
      const wLabel = formatSideLabel(m, existing, "w", addressingMode, mentions, true);
      return replySafe(
        m,
        `♟️ *CHESS — 2-PLAYER LOBBY*\n⬜ White: ${wLabel}\n⬛ Black: _Waiting for opponent..._\n\n_Send \`join\` (or \`${prefix}chess join\`) to play as Black!_`,
        mentions.length ? { mentions } : {}
      );
    }
    return sendBoard(m, existing, "", { includeMatchupMentions: !existing.vsBot });
  }

  if (cmd === "moves") {
    if (!existing) return replySafe(m, `_No active chess game. Start one with \`${prefix}chess\` or \`${prefix}chess @user\`._`);
    if (existing.state === "waiting") return replySafe(m, "_Waiting for a second player to join! Send `join` to start._");
    const list = getLegalMoves(existing).map((mv) => `${sqName(mv.fr, mv.fc)}${sqName(mv.tr, mv.tc)} (${moveToNotation(existing, mv)})`);
    return replySafe(m, `*Legal moves (${list.length}):*\n${list.join(", ")}`);
  }

  if (cmd === "join") {
    return joinLobby(m, existing, { silent: false });
  }

  if (cmd === "draw" || cmd === "accept") {
    if (!existing) return replySafe(m, "_No active chess game in this chat._");
    if (existing.state === "waiting") {
      if (cmd === "accept") return joinLobby(m, existing, { silent: false });
      return replySafe(m, "_Waiting for a second player to join! Send `join` to start._");
    }
    return handleDrawAction(m, existing, senderIds, cmd);
  }

  const isReset = cmd === "new" || cmd === "reset" || cmd === "restart";
  const startTokens = isReset ? tokens.slice(1) : tokens;
  const rawMentions = getMentions(m);
  const wantsBot = startTokens.some((t) => BOT_KEYWORDS.has(t));
  const wantsPvp = startTokens.some((t) => PVP_KEYWORDS.has(t));

  if (isReset) {
    if (existing) {
      const isPlayer = sameIdentity(existing.whiteIds, senderIds) || (!existing.vsBot && sameIdentity(existing.blackIds, senderIds));
      if (!isPlayer && !isPrivileged) {
        return replySafe(m, "_Only players in the game (or owner/sudo) can restart it._");
      }
      games.delete(chat);
      existing = null;
    }
  } else if (existing) {
    if (existing.state === "waiting") {
      return replySafe(
        m,
        `_A 2-player chess lobby is waiting! Send \`join\` to play as Black, or \`${prefix}chess cancel\` / \`${prefix}chess reset\`._`
      );
    }
    if (rawMatch && !rawMentions.length && !wantsBot && !wantsPvp) {
      const currentIds = existing.turn === "w" ? existing.whiteIds : existing.blackIds;
      const isTurnPlayer = existing.vsBot
        ? (existing.turn === "w" && sameIdentity(existing.whiteIds, senderIds))
        : sameIdentity(currentIds, senderIds);

      if (!isTurnPlayer) {
        if (existing.vsBot) {
          return replySafe(m, "_Only the White player can move in this bot game._");
        }
        const addressingMode = await getGroupAddressingMode(m);
        const mentions = [];
        const waitingLabel = formatSideLabel(m, existing, existing.turn, addressingMode, mentions, true);
        return replySafe(
          m,
          `_It's not your turn! Waiting for ${existing.turn === "w" ? "White" : "Black"} (${waitingLabel})._`,
          mentions.length ? { mentions } : {}
        );
      }

      const move = parseUserMove(existing, rawMatch);
      if (move) {
        existing.drawOffer = null;
        return await playTurn(m, existing, move);
      }
      return replySafe(m, `_Illegal or unrecognized move. Try \`e2e4\` or \`Nf3\`, or use \`${prefix}chess moves\` to list legal moves._`);
    }
    return replySafe(
      m,
      `_A chess game is already running here! Send a move like \`e2e4\` or \`Nf3\`, \`${prefix}chess board\`, \`${prefix}chess moves\`, or \`${prefix}chess reset\`._`
    );
  }

  const senderName = await resolveDisplayName(
    m,
    senderIds,
    senderJid,
    m?.pushName || (m?.fromMe ? m?.client?.user?.name : "")
  );
  const senderSpec = { ids: senderIds, jid: senderJid, name: senderName };

  // Explicit bot mode (.chess bot / .chess ai)
  if (wantsBot) {
    return createAndStartMatch(
      m,
      chat,
      senderSpec,
      null,
      true,
      `\n_You are White vs Pivi. Send a move like \`e2e4\`, \`Nf3\`, or \`resign\`._`
    );
  }

  // Two mentioned users (.chess @player1 @player2)
  if (rawMentions.length >= 2) {
    const p1Raw = rawMentions[0];
    const p2Raw = rawMentions[1];
    const p1Ids = await resolveIds(m, p1Raw);
    const p2Ids = await resolveIds(m, p2Raw);

    if (sameIdentity(p1Ids, p2Ids)) {
      return replySafe(m, "_⚠️ Pick two different users to play._");
    }
    if (sameIdentity(p1Ids, botSelfIds) || sameIdentity(p2Ids, botSelfIds)) {
      return replySafe(m, `_⚠️ To play against the bot, use \`${prefix}chess bot\`._`);
    }
    if (!isPrivileged && !sameIdentity(senderIds, p1Ids) && !sameIdentity(senderIds, p2Ids)) {
      return replySafe(m, `_⚠️ Only owner/sudo can start a match between two other users. Use \`${prefix}chess @user\` to challenge someone._`);
    }

    const p1Name = await resolveDisplayName(m, p1Ids, p1Raw);
    const p2Name = await resolveDisplayName(m, p2Ids, p2Raw);
    return createAndStartMatch(
      m,
      chat,
      { ids: p1Ids, jid: p1Raw, name: p1Name },
      { ids: p2Ids, jid: p2Raw, name: p2Name },
      false,
      `\n_2-Player Chess started! Send a move like \`e2e4\`, \`Nf3\`, or \`resign\`._`
    );
  }

  // Single mention or reply target (.chess @user or reply + .chess)
  const replyId = m.reply_message?.id || m.quoted?.id;
  const replySender = m.reply_message?.sender || m.quoted?.sender;
  const replyIsChessMsg = Boolean(replyId && sentIds.has(replyId));
  const replyFromBot = Boolean(replyIsChessMsg || m.reply_message?.fromMe || m.quoted?.fromMe);
  const targetRaw = rawMentions[0] || (replyFromBot ? null : replySender);

  if (targetRaw) {
    const targetIds = await resolveIds(m, targetRaw);
    if (sameIdentity(targetIds, botSelfIds)) {
      return createAndStartMatch(
        m,
        chat,
        senderSpec,
        null,
        true,
        `\n_You are White vs Pivi. Send a move like \`e2e4\`, \`Nf3\`, or \`resign\`._`
      );
    }
    if (sameIdentity(targetIds, senderIds)) {
      return replySafe(m, `_😅 You can't challenge yourself! Mention someone else, use \`${prefix}chess pvp\`, or \`${prefix}chess bot\`._`);
    }
    const targetName = await resolveDisplayName(m, targetIds, targetRaw);
    return createAndStartMatch(
      m,
      chat,
      senderSpec,
      { ids: targetIds, jid: targetRaw, name: targetName },
      false,
      `\n_2-Player Chess! Send a move like \`e2e4\`, \`Nf3\`, or \`resign\`._`
    );
  }

  // Explicit 2-player lobby or DM peer challenge (.chess pvp / .chess 2p)
  if (wantsPvp) {
    if (!m.isGroup && isUserJidOrLid(chat)) {
      const chatIds = await resolveIds(m, chat);
      let opponentJid = chat;
      let opponentIds = chatIds;
      if (sameIdentity(chatIds, senderIds)) {
        if (sameIdentity(senderIds, botSelfIds)) {
          return replySafe(m, `_In your own chat, use \`${prefix}chess\` to play vs Pivi, or challenge someone in a group with \`${prefix}chess @user\`._`);
        }
        opponentJid = m.client?.user?.jid || m.client?.user?.lid || m.client?.user?.id;
        opponentIds = botSelfIds;
      }
      if (!opponentIds.length || sameIdentity(opponentIds, senderIds)) {
        return replySafe(m, `_Challenge someone in a group with \`${prefix}chess @user\`, or play vs Pivi with \`${prefix}chess\`._`);
      }
      const opponentName = await resolveDisplayName(m, opponentIds, opponentJid);
      return createAndStartMatch(
        m,
        chat,
        senderSpec,
        { ids: opponentIds, jid: opponentJid, name: opponentName },
        false,
        `\n_2-Player Chess! Send a move like \`e2e4\`, \`Nf3\`, or \`resign\`._`
      );
    }

    const lobby = createGame(
      chat,
      normJid(senderJid) || senderIds[0] || "WHITE",
      "OPEN",
      false,
      senderJid,
      null,
      {
        state: "waiting",
        whiteIds: senderIds,
        blackIds: [],
        whiteName: senderName,
        blackName: "?",
      }
    );
    games.set(chat, lobby);
    const addressingMode = await getGroupAddressingMode(m);
    const mentions = [];
    const wLabel = formatSideLabel(m, lobby, "w", addressingMode, mentions, true);
    return replySafe(
      m,
      `♟️ *CHESS — 2-PLAYER LOBBY*\n⬜ White: ${wLabel}\n⬛ Black: _Waiting for opponent..._\n\n_Send \`join\` (or \`${prefix}chess join\`) to play as Black!_\n_(expires in 10 min)_`,
      mentions.length ? { mentions } : {}
    );
  }

  // In a DM with another person, owner typing bare .chess starts a 2-player match with that person (like .ttt)
  if (!m.isGroup && m.fromMe && isUserJidOrLid(chat)) {
    const peerIds = await resolveIds(m, chat);
    if (!sameIdentity(peerIds, botSelfIds)) {
      const peerName = await resolveDisplayName(m, peerIds, chat);
      return createAndStartMatch(
        m,
        chat,
        senderSpec,
        { ids: peerIds, jid: chat, name: peerName },
        false,
        `\n_2-Player Chess! Send a move like \`e2e4\`, \`Nf3\`, or \`resign\`._\n_Tip: Use \`${prefix}chess bot\` to play vs Pivi instead._`
      );
    }
  }

  // Default: 1-player vs Bot
  return createAndStartMatch(
    m,
    chat,
    senderSpec,
    null,
    true,
    `\n_You are White vs Pivi. Send a move like \`e2e4\`, \`Nf3\`, or \`resign\`._\n_For 2 players: \`${prefix}chess @user\` or \`${prefix}chess pvp\`_`
  );
}

async function playTurn(m, game, move) {
  const chat = game.chat;
  const status = commitMove(game, move);

  if (status.over) {
    games.delete(chat);
    const addressingMode = await getGroupAddressingMode(m);
    const mentions = [];
    let endMsg;
    if (status.result === "checkmate") {
      const winColor = status.winner;
      const winSide = winColor === "w" ? "⬜ White" : "⬛ Black";
      const winLabel = formatSideLabel(m, game, winColor, addressingMode, mentions, !game.vsBot);
      endMsg = game.vsBot
        ? `\n🏆 *CHECKMATE!* ${winColor === "w" ? "⬜ White" : "🤖 Pivi"} wins!`
        : `\n🏆 *CHECKMATE!* ${winSide} (${winLabel}) wins!`;
    } else {
      endMsg = `\n🤝 *Game over:* ${status.result}`;
    }
    return sendBoard(m, game, endMsg, {
      gameOver: true,
      includeMatchupMentions: !game.vsBot,
      mentions,
    });
  }

  if (game.vsBot && game.turn === "b") {
    const botMove = pickBotMove(game);
    if (botMove) {
      const botStatus = commitMove(game, botMove);
      if (botStatus.over) {
        games.delete(chat);
        const endMsg = botStatus.result === "checkmate"
          ? `\n🏆 *CHECKMATE!* ${botStatus.winner === "w" ? "⬜ White" : "🤖 Pivi"} wins!`
          : `\n🤝 *Game over:* ${botStatus.result}`;
        return sendBoard(m, game, endMsg, { gameOver: true });
      }
      return sendBoard(m, game, botStatus.check ? "\n⚠️ *Check!*" : "");
    }
  }

  return sendBoard(m, game, status.check ? "\n⚠️ *Check!*" : "");
}

async function onText(m) {
  if (!m || m.isStatus || m.isBroadcast) return false;
  if (m.id && sentIds.has(m.id)) return false;

  const allowedTypes = new Set([
    "conversation",
    "extendedTextMessage",
    "buttonsResponseMessage",
    "templateButtonReplyMessage",
    "listResponseMessage",
    "interactiveResponseMessage",
  ]);
  if (m.type && !allowedTypes.has(m.type)) return false;

  const chat = m.chat || m.jid;
  const game = getActiveGame(chat);
  if (!game) return false;

  const text = (m.body || "").trim();
  if (!text) return false;
  if ((m.prefix && text.startsWith(m.prefix)) || /^[.,!]/.test(text)) return false;
  if (/^(♟️|🏳️|🛑|🤝)/.test(text)) return false;

  const senderIds = await resolveSenderIds(m);

  if (game.state === "waiting") {
    if (/^join$/i.test(text)) {
      return await joinLobby(m, game, { silent: true });
    }
    if (/^(cancel|resign|forfeit|end\s*game)$/i.test(text) && sameIdentity(game.whiteIds, senderIds)) {
      return await handleResignOrEnd(m, game, senderIds, "cancel", Boolean(m.fromMe || m.isOwner), { silent: true });
    }
    return false;
  }

  const isWhite = sameIdentity(game.whiteIds, senderIds);
  const isBlack = !game.vsBot && sameIdentity(game.blackIds, senderIds);
  if (!isWhite && !isBlack) return false;

  if (/^(resign|forfeit)$/i.test(text)) {
    return await handleResignOrEnd(m, game, senderIds, "resign", Boolean(m.fromMe || m.isOwner), { silent: true });
  }

  const senderColor = isWhite ? "w" : "b";
  if (game.drawOffer && game.drawOffer !== senderColor && /^(accept|accept\s+draw|draw)$/i.test(text)) {
    return await handleDrawAction(m, game, senderIds, "accept");
  }

  const replyId = m.reply_message?.id || m.quoted?.id;
  const isReplyToBoard = Boolean(m.quoted && replyId && sentIds.has(replyId));

  if (isReplyToBoard) {
    if (/^moves$/i.test(text)) {
      const list = getLegalMoves(game).map((mv) => `${sqName(mv.fr, mv.fc)}${sqName(mv.tr, mv.tc)} (${moveToNotation(game, mv)})`);
      await replySafe(m, `*Legal moves (${list.length}):*\n${list.join(", ")}`);
      return true;
    }
    if (/^board$/i.test(text)) {
      await sendBoard(m, game, "", { includeMatchupMentions: !game.vsBot });
      return true;
    }
    if (/^draw$/i.test(text)) {
      return await handleDrawAction(m, game, senderIds, "draw");
    }
  }

  const isTurnPlayer = game.vsBot
    ? (game.turn === "w" && isWhite)
    : ((game.turn === "w" && isWhite) || (game.turn === "b" && isBlack));

  if (!isTurnPlayer) {
    if (isReplyToBoard && !game.vsBot) {
      const otherTurn = game.turn === "w" ? "b" : "w";
      const looksLikeMove = Boolean(parseUserMove({ ...game, turn: otherTurn }, text)) ||
        /^([a-h][1-8][\s\-=>]*[a-h][1-8][qrbn]?|[NBRQK][a-h]?[1-8]?x?[a-h][1-8](=?[QRBN])?|o-o(-o)?|0-0(-0)?)$/i.test(text.replace(/[+#?!]/g, ""));
      if (looksLikeMove) {
        const addressingMode = await getGroupAddressingMode(m);
        const mentions = [];
        const waitingLabel = formatSideLabel(m, game, game.turn, addressingMode, mentions, true);
        await replySafe(
          m,
          `⏳ _It's not your turn! Waiting for ${game.turn === "w" ? "White" : "Black"} (${waitingLabel})._`,
          mentions.length ? { mentions } : {}
        );
        return true;
      }
    }
    return false;
  }

  const move = parseUserMove(game, text);
  if (!move) {
    if (isReplyToBoard) {
      const looksLikeMove = /^([a-h][1-8][\s\-=>]*[a-h][1-8][qrbn]?|[NBRQK][a-h]?[1-8]?x?[a-h][1-8](=?[QRBN])?|o-o(-o)?|0-0(-0)?)$/i.test(text.replace(/[+#?!]/g, ""));
      if (looksLikeMove) {
        await replySafe(m, "_Illegal or unrecognized move. Try `e2e4` or `Nf3`, or reply `moves` to list legal moves._");
        return true;
      }
    }
    return false;
  }

  // Re-verify active game state after async identity checks
  if (getActiveGame(chat) !== game || game.state !== "playing") return false;
  game.drawOffer = null;
  await playTurn(m, game, move);
  return true;
}

module.exports = { onCommand, onText, createGame, parseUserMove, getLegalMoves, getGameStatus };
