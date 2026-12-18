const axios = require("axios");

const msGames = new Map();
const bjGames = new Map();
const mathGames = new Map();
const hangmanGames = new Map();
const scrambleGames = new Map();
const triviaGames = new Map();
const wordleGames = new Map();
const c4Games = new Map();
const guessGames = new Map();
const flagGames = new Map();
const g2048Games = new Map();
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
    if (sentIds.size > 300) sentIds.delete(sentIds.values().next().value);
  }
  return sent;
}

// --- MINESWEEPER (inspired by Taylor-V2 game-minesweeper) ---
const MS_GLYPHS = {
  0: "⬜", 1: "1️⃣", 2: "2️⃣", 3: "3️⃣", 4: "4️⃣",
  5: "5️⃣", 6: "6️⃣", 7: "7️⃣", 8: "8️⃣",
  x: "💣", e: "🟦", f: "🚩",
};

function createMineField(rows = 8, cols = 8, bombs = 10) {
  const field = Array.from({ length: rows }, () => Array(cols).fill(0));
  let placed = 0;
  while (placed < bombs) {
    const r = Math.floor(Math.random() * rows);
    const c = Math.floor(Math.random() * cols);
    if (field[r][c] !== "x") {
      field[r][c] = "x";
      placed++;
    }
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (field[r][c] === "x") continue;
      let count = 0;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const nr = r + dr, nc = c + dc;
          if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && field[nr][nc] === "x") count++;
        }
      }
      field[r][c] = count;
    }
  }
  return field;
}

function floodZero(field, sr, sc) {
  const queue = [[sr, sc]];
  const visited = new Set();
  const opened = [];
  while (queue.length) {
    const [r, c] = queue.shift();
    const key = `${r},${c}`;
    if (visited.has(key)) continue;
    visited.add(key);
    opened.push([r, c]);
    if (field[r][c] === 0) {
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const nr = r + dr, nc = c + dc;
          if (nr >= 0 && nr < field.length && nc >= 0 && nc < field[0].length && !visited.has(`${nr},${nc}`)) {
            queue.push([nr, nc]);
          }
        }
      }
    }
  }
  return opened;
}

function renderMinesweeper(view, header = "💣 *MINESWEEPER*") {
  const colHeader = "  1️⃣2️⃣3️⃣4️⃣5️⃣6️⃣7️⃣8️⃣";
  const rowIcons = ["1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣", "6️⃣", "7️⃣", "8️⃣"];
  const body = view.map((row, r) => `${rowIcons[r]} ${row.map((v) => MS_GLYPHS[v] || "🟦").join("")}`).join("\n");
  return `${header}\n\n${colHeader}\n${body}\n\n_Send \`row col\` (e.g. \`3 4\`) or \`f 3 4\` to flag._`;
}

function checkMsWin(game) {
  for (let r = 0; r < game.field.length; r++) {
    for (let c = 0; c < game.field[0].length; c++) {
      if (game.field[r][c] !== "x" && (game.view[r][c] === "e" || game.view[r][c] === "f")) return false;
    }
  }
  return true;
}

async function handleMinesweeper(m, match) {
  const chat = m.chat || m.jid;
  const arg = (match || "").trim().toLowerCase();

  if (arg === "end" || arg === "stop") {
    if (!msGames.has(chat)) return m.reply("_No active Minesweeper game._");
    msGames.delete(chat);
    return m.reply("💣 *Minesweeper ended.*");
  }

  let game = msGames.get(chat);
  if (!game || arg === "new") {
    const field = createMineField(8, 8, 10);
    const view = Array.from({ length: 8 }, () => Array(8).fill("e"));
    game = { field, view, player: m.sender };
    msGames.set(chat, game);
    return m.send(renderMinesweeper(view));
  }

  return await processMsInput(m, game, arg);
}

async function processMsInput(m, game, text) {
  const chat = m.chat || m.jid;
  const flagMatch = text.match(/^(?:f|flag)\s+([1-8])\s+([1-8])$/i);
  if (flagMatch) {
    const r = Number(flagMatch[1]) - 1;
    const c = Number(flagMatch[2]) - 1;
    if (game.view[r][c] === "e") game.view[r][c] = "f";
    else if (game.view[r][c] === "f") game.view[r][c] = "e";
    await m.send(renderMinesweeper(game.view));
    return true;
  }

  const openMatch = text.match(/^([1-8])\s+([1-8])$/);
  if (!openMatch) return false;

  const r = Number(openMatch[1]) - 1;
  const c = Number(openMatch[2]) - 1;
  if (game.view[r][c] === "f") {
    await m.reply("_That square is flagged! Unflag it with `f " + (r + 1) + " " + (c + 1) + "` first._");
    return true;
  }

  if (game.field[r][c] === "x") {
    for (let i = 0; i < 8; i++) {
      for (let j = 0; j < 8; j++) {
        if (game.field[i][j] === "x") game.view[i][j] = "x";
      }
    }
    msGames.delete(chat);
    await m.send(renderMinesweeper(game.view, "💥 *BOOM! You hit a mine!*"));
    return true;
  }

  for (const [or, oc] of floodZero(game.field, r, c)) {
    game.view[or][oc] = game.field[or][oc];
  }

  if (checkMsWin(game)) {
    msGames.delete(chat);
    await m.send(renderMinesweeper(game.view, "🏆 *YOU CLEARED ALL MINES!*"));
    return true;
  }

  await m.send(renderMinesweeper(game.view));
  return true;
}

// --- BLACKJACK (inspired by Taylor-V2 game-blackjack) ---
function createDeck() {
  const suits = ["♠️", "♥️", "♦️", "♣️"];
  const ranks = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
  const deck = [];
  for (const s of suits) {
    for (const r of ranks) deck.push({ rank: r, suit: s });
  }
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

function handValue(cards) {
  let sum = 0;
  let aces = 0;
  for (const c of cards) {
    if (c.rank === "A") { sum += 11; aces++; }
    else if (["K", "Q", "J"].includes(c.rank)) sum += 10;
    else sum += Number(c.rank);
  }
  while (sum > 21 && aces > 0) {
    sum -= 10;
    aces--;
  }
  return sum;
}

function formatCards(cards, hideSecond = false) {
  return cards.map((c, i) => (hideSecond && i === 1 ? "🂠" : `${c.rank}${c.suit}`)).join("  ");
}

function renderBj(game, reveal = false, footer = "_Type `hit` or `stand`_") {
  const pVal = handValue(game.player);
  const dVal = reveal ? handValue(game.dealer) : "?";
  return `🃏 *BLACKJACK*\n\n*Dealer (${dVal}):* ${formatCards(game.dealer, !reveal)}\n*You (${pVal}):* ${formatCards(game.player)}\n\n${footer}`;
}

async function handleBlackjack(m, match) {
  const chat = m.chat || m.jid;
  const arg = (match || "").trim().toLowerCase();
  let game = bjGames.get(chat);

  if (!game || arg === "new") {
    const deck = createDeck();
    game = { deck, player: [deck.pop(), deck.pop()], dealer: [deck.pop(), deck.pop()], playerId: m.sender };
    bjGames.set(chat, game);
    if (handValue(game.player) === 21) {
      bjGames.delete(chat);
      return m.send(renderBj(game, true, "🎉 *BLACKJACK! You win!*"));
    }
    return m.send(renderBj(game, false));
  }

  if (arg === "hit" || arg === "stand") {
    return await processBjInput(m, game, arg);
  }
  return m.send(renderBj(game, false));
}

async function processBjInput(m, game, text) {
  const chat = m.chat || m.jid;
  const drawCard = () => {
    if (!game.deck.length) game.deck = createDeck();
    return game.deck.pop();
  };
  if (text === "hit") {
    game.player.push(drawCard());
    const pVal = handValue(game.player);
    if (pVal > 21) {
      bjGames.delete(chat);
      rememberSent(await m.send(renderBj(game, true, "💥 *Bust! Dealer wins.*")));
      return true;
    }
    if (pVal === 21) return await processBjInput(m, game, "stand");
    rememberSent(await m.send(renderBj(game, false)));
    return true;
  }

  if (text === "stand") {
    while (handValue(game.dealer) < 17) {
      game.dealer.push(drawCard());
    }
    const pVal = handValue(game.player);
    const dVal = handValue(game.dealer);
    bjGames.delete(chat);
    let result = "🤝 *Push (Draw)!*";
    if (dVal > 21 || pVal > dVal) result = "🏆 *You win!*";
    else if (dVal > pVal) result = "😔 *Dealer wins!*";
    rememberSent(await m.send(renderBj(game, true, result)));
    return true;
  }
  return false;
}

// --- MATH QUIZ (inspired by Taylor-V2 game-math) ---
function genMathQuestion(level = "medium") {
  const ops = level === "easy" ? ["+", "-"] : ["+", "-", "*"];
  const max = level === "easy" ? 20 : level === "hard" ? 250 : 60;
  const a = Math.floor(Math.random() * max) + 1;
  const b = Math.floor(Math.random() * max) + 1;
  const op = ops[Math.floor(Math.random() * ops.length)];
  const answer = op === "+" ? a + b : op === "-" ? a - b : a * b;
  return { expr: `${a} ${op} ${b}`, answer };
}

async function handleMath(m, match) {
  const chat = m.chat || m.jid;
  const level = ["easy", "medium", "hard"].includes((match || "").trim().toLowerCase())
    ? match.trim().toLowerCase()
    : "medium";
  const q = genMathQuestion(level);
  mathGames.set(chat, { answer: q.answer, expr: q.expr });
  return m.send(`🧮 *MATH QUIZ (${level.toUpperCase()})*\n\nSolve: *${q.expr} = ?*\n\n_Reply with the number!_`);
}

async function onText(m) {
  if (sentIds.has(m.id)) return false;
  const chat = m.chat || m.jid;
  const text = (m.body || "").trim().toLowerCase();
  if (!text || text.startsWith(m.prefix || ".")) return false;

  const ms = msGames.get(chat);
  if (ms && await processMsInput(m, ms, text)) return true;

  const bj = bjGames.get(chat);
  if (bj && await processBjInput(m, bj, text)) return true;

  const math = mathGames.get(chat);
  if (math && /^-?\d+$/.test(text)) {
    if (Number(text) === math.answer) {
      mathGames.delete(chat);
      await m.reply(`✅ *Correct!* ${math.expr} = *${math.answer}*`);
    } else {
      await m.reply("❌ *Wrong!* Try again.");
    }
    return true;
  }

  const hm = hangmanGames.get(chat);
  if (hm && /^[a-z]+$/.test(text)) {
    if (text.length === 1 || text === hm.word) {
      return await processHangmanGuess(m, hm, text);
    }
  }

  const sc = scrambleGames.get(chat);
  if (sc && /^[a-z]+$/.test(text)) {
    if (text === sc.word) {
      scrambleGames.delete(chat);
      await m.reply(`🎉 *Correct!* The word was *${sc.word.toUpperCase()}*!`);
      return true;
    }
  }

  const tr = triviaGames.get(chat);
  if (tr && /^[1-4a-d]$/.test(text)) {
    const idx = /^[1-4]$/.test(text) ? Number(text) - 1 : text.charCodeAt(0) - 97;
    triviaGames.delete(chat);
    if (idx === tr.correctIndex) {
      await m.reply(`✅ *Correct!* The answer is *${tr.options[tr.correctIndex]}*.`);
    } else {
      await m.reply(`❌ *Wrong!* The correct answer was *${tr.options[tr.correctIndex]}*.`);
    }
    return true;
  }

  const wd = wordleGames.get(chat);
  if (wd && /^[a-z]{5}$/.test(text)) {
    return await processWordleGuess(m, wd, text);
  }

  const c4 = c4Games.get(chat);
  if (c4 && /^[1-7]$/.test(text)) {
    const sender = getPlayerId(m);
    const current = c4.turn === 1 ? c4.p1 : c4.p2;
    if (c4.vsBot && (c4.turn !== 1 || sender !== c4.p1)) return false;
    if (!c4.vsBot && sender !== current) return false;
    return await processC4Move(m, c4, Number(text) - 1);
  }

  const gg = guessGames.get(chat);
  if (gg && /^\d{1,3}$/.test(text)) {
    return await processGuessInput(m, gg, Number(text));
  }

  const fg = flagGames.get(chat);
  if (fg && text.length >= 2) {
    if (text === fg.answer.toLowerCase()) {
      flagGames.delete(chat);
      await m.reply(`🏳️ *Correct!* That is the flag of *${fg.answer}*!`);
      return true;
    }
  }

  const g2048 = g2048Games.get(chat);
  if (g2048 && /^(w|a|s|d|up|down|left|right)$/i.test(text)) {
    return await process2048Move(m, g2048, text);
  }

  return false;
}

// --- HANGMAN (English) ---
const HANGMAN_WORDS = [
  { word: "javascript", hint: "Popular web programming language" },
  { word: "astronaut", hint: "Person trained to travel in space" },
  { word: "pineapple", hint: "Tropical fruit with spiky skin" },
  { word: "mountain", hint: "Large natural elevation of the earth" },
  { word: "keyboard", hint: "Input device with keys" },
  { word: "chocolate", hint: "Sweet treat made from cacao" },
  { word: "umbrella", hint: "Used for protection against rain" },
  { word: "diamond", hint: "Hardest naturally occurring mineral" },
  { word: "whisper", hint: "Speaking very softly" },
  { word: "pyramid", hint: "Ancient triangular monument in Egypt" },
];

const HANGMAN_STAGES = [
  "  +---+\n  |   |\n      |\n      |\n      |\n=========",
  "  +---+\n  |   |\n  O   |\n      |\n      |\n=========",
  "  +---+\n  |   |\n  O   |\n  |   |\n      |\n=========",
  "  +---+\n  |   |\n  O   |\n /|   |\n      |\n=========",
  "  +---+\n  |   |\n  O   |\n /|\\  |\n      |\n=========",
  "  +---+\n  |   |\n  O   |\n /|\\  |\n /    |\n=========",
  "  +---+\n  |   |\n  O   |\n /|\\  |\n / \\  |\n=========",
];

function renderHangman(game, footer = "_Send a letter (a-z) or guess the full word!_") {
  const masked = game.word.split("").map((ch) => (game.guessed.has(ch) ? ch.toUpperCase() : "_")).join(" ");
  const wrong = [...game.guessed].filter((ch) => !game.word.includes(ch)).join(", ");
  return `🪢 *HANGMAN*\n\`\`\`\n${HANGMAN_STAGES[game.mistakes]}\n\`\`\`\n*Word:* \`${masked}\`\n*Hint:* ${game.hint}\n*Wrong (${game.mistakes}/6):* ${wrong || "None"}\n\n${footer}`;
}

async function handleHangman(m, match) {
  const chat = m.chat || m.jid;
  const arg = (match || "").trim().toLowerCase();
  if (arg === "end" || arg === "stop") {
    if (!hangmanGames.has(chat)) return m.reply("_No active Hangman game._");
    hangmanGames.delete(chat);
    return m.reply("🪢 *Hangman ended.*");
  }
  const pick = HANGMAN_WORDS[Math.floor(Math.random() * HANGMAN_WORDS.length)];
  const game = { word: pick.word, hint: pick.hint, guessed: new Set(), mistakes: 0 };
  hangmanGames.set(chat, game);
  return m.send(renderHangman(game));
}

async function processHangmanGuess(m, game, guess) {
  const chat = m.chat || m.jid;
  if (guess.length > 1) {
    if (guess === game.word) {
      for (const ch of game.word) game.guessed.add(ch);
      hangmanGames.delete(chat);
      await m.send(renderHangman(game, `🏆 *You guessed it! The word was ${game.word.toUpperCase()}!*`));
      return true;
    }
    game.mistakes++;
  } else {
    if (game.guessed.has(guess)) {
      await m.reply(`_You already guessed "${guess.toUpperCase()}"._`);
      return true;
    }
    game.guessed.add(guess);
    if (!game.word.includes(guess)) game.mistakes++;
  }

  const won = game.word.split("").every((ch) => game.guessed.has(ch));
  if (won) {
    hangmanGames.delete(chat);
    await m.send(renderHangman(game, `🏆 *You won! The word was ${game.word.toUpperCase()}!*`));
    return true;
  }
  if (game.mistakes >= 6) {
    hangmanGames.delete(chat);
    await m.send(renderHangman(game, `💀 *Game Over! The word was ${game.word.toUpperCase()}.*`));
    return true;
  }
  await m.send(renderHangman(game));
  return true;
}

// --- WORD SCRAMBLE ---
function shuffleWord(word) {
  const arr = word.split("");
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr.join("") === word ? arr.reverse().join("") : arr.join("");
}

async function handleScramble(m) {
  const chat = m.chat || m.jid;
  const pick = HANGMAN_WORDS[Math.floor(Math.random() * HANGMAN_WORDS.length)];
  scrambleGames.set(chat, { word: pick.word });
  return m.send(`🔤 *WORD SCRAMBLE*\n\nUnscramble: *${shuffleWord(pick.word).toUpperCase()}*\n*Hint:* ${pick.hint}\n\n_Type the correct word!_`);
}

// --- TRIVIA QUIZ ---
const FALLBACK_TRIVIA = [
  { q: "What is the largest planet in our solar system?", correct: "Jupiter", incorrect: ["Saturn", "Neptune", "Mars"] },
  { q: "Which element has the chemical symbol 'O'?", correct: "Oxygen", incorrect: ["Gold", "Osmium", "Silver"] },
  { q: "Who painted the Mona Lisa?", correct: "Leonardo da Vinci", incorrect: ["Pablo Picasso", "Vincent van Gogh", "Michelangelo"] },
];

function decodeHtml(s) {
  return String(s)
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

async function handleTrivia(m) {
  const chat = m.chat || m.jid;
  let item = null;
  try {
    const { data } = await axios.get("https://opentdb.com/api.php?amount=1&type=multiple", { timeout: 6000 });
    const res = data?.results?.[0];
    if (res) {
      item = {
        q: decodeHtml(res.question),
        correct: decodeHtml(res.correct_answer),
        incorrect: res.incorrect_answers.map(decodeHtml),
      };
    }
  } catch (_) {}
  if (!item) item = FALLBACK_TRIVIA[Math.floor(Math.random() * FALLBACK_TRIVIA.length)];

  const options = [item.correct, ...item.incorrect].sort(() => Math.random() - 0.5);
  const correctIndex = options.indexOf(item.correct);
  triviaGames.set(chat, { options, correctIndex });

  const labels = ["1", "2", "3", "4"];
  const formatted = options.map((opt, i) => `*${labels[i]}.* ${opt}`).join("\n");
  return m.send(`🧠 *TRIVIA QUIZ*\n\n${item.q}\n\n${formatted}\n\n_Reply with 1, 2, 3, or 4!_`);
}

// --- ROCK PAPER SCISSORS ---
async function handleRps(m, match) {
  const choice = (match || "").trim().toLowerCase();
  const valid = ["rock", "paper", "scissors"];
  if (!valid.includes(choice)) return m.reply("_Usage: .rps rock | paper | scissors_");
  const bot = valid[Math.floor(Math.random() * valid.length)];
  const emoji = { rock: "🪨", paper: "📄", scissors: "✂️" };
  let res = "🤝 *It's a tie!*";
  if (
    (choice === "rock" && bot === "scissors") ||
    (choice === "paper" && bot === "rock") ||
    (choice === "scissors" && bot === "paper")
  ) res = "🏆 *You win!*";
  else if (choice !== bot) res = "😔 *Pivi wins!*";
  return m.reply(`You: ${emoji[choice]} *${choice}*\nPivi: ${emoji[bot]} *${bot}*\n\n${res}`);
}

// --- WORDLE (5-letter English) ---
const WORDLE_WORDS = [
  "apple", "brave", "crisp", "dance", "eagle", "flame", "grape", "house", "ivory", "joker",
  "karma", "lemon", "mango", "noble", "ocean", "piano", "queen", "river", "storm", "tiger",
  "ultra", "vivid", "whale", "xenon", "yacht", "zebra", "spark", "cloud", "stone", "crown"
];

function scoreWordle(guess, target) {
  const res = Array(5).fill("⬛");
  const counts = {};
  for (const ch of target) counts[ch] = (counts[ch] || 0) + 1;
  for (let i = 0; i < 5; i++) {
    if (guess[i] === target[i]) {
      res[i] = "🟩";
      counts[guess[i]]--;
    }
  }
  for (let i = 0; i < 5; i++) {
    if (res[i] === "⬛" && counts[guess[i]] > 0) {
      res[i] = "🟨";
      counts[guess[i]]--;
    }
  }
  return res.join("");
}

function renderWordle(game, footer = "_Reply with a 5-letter English word!_") {
  const rows = game.history.map((h) => `${h.tiles}  *${h.guess.toUpperCase()}*`).join("\n");
  return `🟩 *WORDLE (${game.history.length}/6)*\n\n${rows || "_No guesses yet_"}\n\n${footer}`;
}

async function handleWordle(m, match) {
  const chat = m.chat || m.jid;
  const arg = (match || "").trim().toLowerCase();
  if (arg === "end" || arg === "stop") {
    wordleGames.delete(chat);
    return m.reply("🟩 *Wordle ended.*");
  }
  const word = WORDLE_WORDS[Math.floor(Math.random() * WORDLE_WORDS.length)];
  const game = { word, history: [] };
  wordleGames.set(chat, game);
  return m.send(renderWordle(game));
}

async function processWordleGuess(m, game, guess) {
  const chat = m.chat || m.jid;
  const tiles = scoreWordle(guess, game.word);
  game.history.push({ guess, tiles });
  if (guess === game.word) {
    wordleGames.delete(chat);
    await m.send(renderWordle(game, `🏆 *Solved in ${game.history.length}/6!*`));
    return true;
  }
  if (game.history.length >= 6) {
    wordleGames.delete(chat);
    await m.send(renderWordle(game, `💀 *Out of tries! The word was ${game.word.toUpperCase()}.*`));
    return true;
  }
  await m.send(renderWordle(game));
  return true;
}

// --- CONNECT 4 ---
function createC4Board() {
  return Array.from({ length: 6 }, () => Array(7).fill(0));
}

function dropC4(board, col, player) {
  for (let r = 5; r >= 0; r--) {
    if (board[r][col] === 0) {
      board[r][col] = player;
      return r;
    }
  }
  return -1;
}

function checkC4Win(board, player) {
  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 7; c++) {
      if (board[r][c] !== player) continue;
      for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
        let count = 1;
        for (let k = 1; k < 4; k++) {
          const nr = r + dr * k, nc = c + dc * k;
          if (nr >= 0 && nr < 6 && nc >= 0 && nc < 7 && board[nr][nc] === player) count++;
          else break;
        }
        if (count === 4) return true;
      }
    }
  }
  return false;
}

function renderC4(game, footer = "_Reply with a column number (1-7)_") {
  const icons = { 0: "⚪", 1: "🔴", 2: "🟡" };
  const rows = game.board.map((r) => r.map((v) => icons[v]).join("")).join("\n");
  const turn = game.turn === 1 ? "🔴 Player 1" : (game.vsBot ? "🟡 Pivi" : "🟡 Player 2");
  return `🔴 *CONNECT 4*\n\n1️⃣2️⃣3️⃣4️⃣5️⃣6️⃣7️⃣\n${rows}\n\n*Turn:* ${turn}\n${footer}`;
}

async function handleConnect4(m, match) {
  const chat = m.chat || m.jid;
  const arg = (match || "").trim().toLowerCase();
  if (arg === "end" || arg === "stop") {
    c4Games.delete(chat);
    return m.reply("🔴 *Connect 4 ended.*");
  }
  const sender = getPlayerId(m);
  const replySender = m.reply_message?.sender || m.quoted?.sender;
  const replyFromBot = Boolean(m.reply_message?.fromMe || m.quoted?.fromMe);
  const mentionedRaw = m.mention?.[0] || (replyFromBot ? null : replySender);
  const mentioned = normJid(mentionedRaw);
  const botId = normJid(m.client?.user?.id);
  const vsBot = !mentioned || mentioned === sender || (botId && mentioned === botId);
  const game = { board: createC4Board(), turn: 1, p1: sender, p2: vsBot ? "BOT" : mentioned, vsBot };
  c4Games.set(chat, game);
  return rememberSent(await m.send(renderC4(game)));
}

async function processC4Move(m, game, col) {
  const chat = game.chat || m.chat || m.jid;
  if (dropC4(game.board, col, game.turn) === -1) {
    await m.reply("_That column is full! Pick another (1-7)._");
    return true;
  }
  if (checkC4Win(game.board, game.turn)) {
    c4Games.delete(chat);
    await m.send(renderC4(game, `🏆 *${game.turn === 1 ? "🔴 Player 1" : "🟡 Player 2"} WINS!*`));
    return true;
  }
  if (game.board[0].every((v) => v !== 0)) {
    c4Games.delete(chat);
    await m.send(renderC4(game, "🤝 *Draw! Board is full.*"));
    return true;
  }
  game.turn = game.turn === 1 ? 2 : 1;

  if (game.vsBot && game.turn === 2) {
    const validCols = [0, 1, 2, 3, 4, 5, 6].filter((c) => game.board[0][c] === 0);
    const botCol = validCols[Math.floor(Math.random() * validCols.length)];
    dropC4(game.board, botCol, 2);
    if (checkC4Win(game.board, 2)) {
      c4Games.delete(chat);
      await m.send(renderC4(game, "🏆 *🟡 Pivi WINS!*"));
      return true;
    }
    if (game.board[0].every((v) => v !== 0)) {
      c4Games.delete(chat);
      await m.send(renderC4(game, "🤝 *Draw! Board is full.*"));
      return true;
    }
    game.turn = 1;
  }

  await m.send(renderC4(game));
  return true;
}

// --- NUMBER GUESS ---
async function handleGuess(m) {
  const chat = m.chat || m.jid;
  const target = Math.floor(Math.random() * 100) + 1;
  guessGames.set(chat, { target, tries: 0 });
  return m.send("🔢 *NUMBER GUESS*\n\nI picked a number between *1* and *100*.\n_Reply with your guess!_");
}

async function processGuessInput(m, game, num) {
  const chat = m.chat || m.jid;
  if (num < 1 || num > 100) return false;
  game.tries++;
  if (num === game.target) {
    guessGames.delete(chat);
    await m.reply(`🎯 *Bullseye!* The number was *${game.target}* (solved in *${game.tries}* tries)!`);
    return true;
  }
  await m.reply(num < game.target ? "⬆️ *Higher!*" : "⬇️ *Lower!*");
  return true;
}

// --- GUESS THE FLAG (translated from Taylor-V2 game-tebakbendera) ---
const FALLBACK_FLAGS = [
  { code: "jp", name: "Japan" },
  { code: "br", name: "Brazil" },
  { code: "fr", name: "France" },
  { code: "de", name: "Germany" },
  { code: "in", name: "India" },
  { code: "ca", name: "Canada" },
];

async function handleFlag(m, match) {
  const chat = m.chat || m.jid;
  const arg = (match || "").trim().toLowerCase();
  if (arg === "end" || arg === "stop") {
    flagGames.delete(chat);
    return m.reply("🏳️ *Flag quiz ended.*");
  }

  let pick = null;
  try {
    const { data } = await axios.get("https://flagcdn.com/en/codes.json", { timeout: 6000 });
    const keys = Object.keys(data || {}).filter((k) => k.length === 2);
    if (keys.length) {
      const code = keys[Math.floor(Math.random() * keys.length)];
      pick = { code, name: data[code] };
    }
  } catch (_) {}
  if (!pick) pick = FALLBACK_FLAGS[Math.floor(Math.random() * FALLBACK_FLAGS.length)];

  const clue = pick.name.replace(/[aeiou]/gi, "_");
  const imgUrl = `https://flagpedia.net/data/flags/w580/${pick.code}.png`;
  flagGames.set(chat, { answer: pick.name });

  const caption = `🏳️ *GUESS THE FLAG*\n\n*Question:* Which country's flag is this?\n*Clue:* \`${clue}\`\n\n_Reply with the country name!_`;
  try {
    return await m.sendFromUrl(imgUrl, { caption });
  } catch (_) {
    return await m.send(caption);
  }
}

// --- 2048 GAME ---
function spawn2048Tile(board) {
  const empty = [];
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      if (board[r][c] === 0) empty.push([r, c]);
    }
  }
  if (!empty.length) return;
  const [r, c] = empty[Math.floor(Math.random() * empty.length)];
  board[r][c] = Math.random() < 0.9 ? 2 : 4;
}

function slideRowLeft(row) {
  const arr = row.filter((v) => v !== 0);
  let gained = 0;
  for (let i = 0; i < arr.length - 1; i++) {
    if (arr[i] === arr[i + 1]) {
      arr[i] *= 2;
      gained += arr[i];
      arr.splice(i + 1, 1);
    }
  }
  while (arr.length < 4) arr.push(0);
  return { row: arr, gained };
}

function move2048Board(board, dir) {
  let moved = false;
  let gained = 0;
  const next = board.map((r) => r.slice());

  const applyRow = (getRow, setRow) => {
    for (let i = 0; i < 4; i++) {
      const orig = getRow(i);
      const { row, gained: g } = slideRowLeft(orig);
      gained += g;
      if (row.some((v, idx) => v !== orig[idx])) moved = true;
      setRow(i, row);
    }
  };

  if (dir === "a" || dir === "left") {
    applyRow((r) => next[r], (r, row) => { next[r] = row; });
  } else if (dir === "d" || dir === "right") {
    applyRow((r) => next[r].slice().reverse(), (r, row) => { next[r] = row.reverse(); });
  } else if (dir === "w" || dir === "up") {
    applyRow((c) => [next[0][c], next[1][c], next[2][c], next[3][c]], (c, row) => {
      for (let r = 0; r < 4; r++) next[r][c] = row[r];
    });
  } else if (dir === "s" || dir === "down") {
    applyRow((c) => [next[3][c], next[2][c], next[1][c], next[0][c]], (c, row) => {
      for (let r = 0; r < 4; r++) next[3 - r][c] = row[r];
    });
  }

  return { next, moved, gained };
}

function canMove2048(board) {
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      if (board[r][c] === 0) return true;
      if (r < 3 && board[r][c] === board[r + 1][c]) return true;
      if (c < 3 && board[r][c] === board[r][c + 1]) return true;
    }
  }
  return false;
}

function render2048(game, footer = "_Reply with `w` (up), `a` (left), `s` (down), or `d` (right)_") {
  const grid = game.board
    .map((r) => r.map((v) => String(v || ".").padStart(4, " ")).join(" "))
    .join("\n");
  return `🔢 *2048* | *Score:* ${game.score}\n\`\`\`\n${grid}\n\`\`\`\n${footer}`;
}

async function handle2048(m, match) {
  const chat = m.chat || m.jid;
  const arg = (match || "").trim().toLowerCase();
  if (arg === "end" || arg === "stop") {
    g2048Games.delete(chat);
    return m.reply("🔢 *2048 ended.*");
  }
  const board = Array.from({ length: 4 }, () => Array(4).fill(0));
  spawn2048Tile(board);
  spawn2048Tile(board);
  const game = { board, score: 0 };
  g2048Games.set(chat, game);
  return m.send(render2048(game));
}

async function process2048Move(m, game, dir) {
  const chat = m.chat || m.jid;
  const { next, moved, gained } = move2048Board(game.board, dir);
  if (!moved) {
    await m.reply("_Can't move that way! Try another direction (`w/a/s/d`)._");
    return true;
  }
  game.board = next;
  game.score += gained;
  spawn2048Tile(game.board);

  if (game.board.some((r) => r.includes(2048))) {
    g2048Games.delete(chat);
    await m.send(render2048(game, `🏆 *YOU REACHED 2048! Final Score: ${game.score}*`));
    return true;
  }
  if (!canMove2048(game.board)) {
    g2048Games.delete(chat);
    await m.send(render2048(game, `💀 *Game Over! Final Score: ${game.score}*`));
    return true;
  }
  await m.send(render2048(game));
  return true;
}

module.exports = {
  handleMinesweeper,
  handleBlackjack,
  handleMath,
  handleHangman,
  handleScramble,
  handleTrivia,
  handleRps,
  handleWordle,
  handleConnect4,
  handleGuess,
  handleFlag,
  handle2048,
  onText,
};
