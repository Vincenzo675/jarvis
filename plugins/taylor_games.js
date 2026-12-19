/*------------------------------------------------------------------------------------------------------------------------------------------------------

Copyright (C) 2023 Vince.
Licensed under the GPL-3.0 License;
Pivi - Vince (Taylor-V2 English Game Ports)

------------------------------------------------------------------------------------------------------------------------------------------------------*/

const { System, isPrivate } = require("../lib/");

function chatKey(m) {
  return m.chat || m.jid;
}

function playerId(m) {
  return String(m?.sender || (m?.fromMe ? m?.client?.user?.id : m?.chat) || "").split("@")[0].split(":")[0];
}

// ============================================================================
// 1. BOMB (3x3 safe boxes + 1 hidden bomb)
// ============================================================================
const bombGames = new Map();

function renderBombBoard(g) {
  const nums = ["1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣", "6️⃣", "7️⃣", "8️⃣", "9️⃣"];
  let out = "";
  for (let i = 0; i < 9; i++) {
    if (g.opened.has(i)) out += i === g.bombIdx ? "💥" : "✅";
    else if (g.revealed) out += i === g.bombIdx ? "💣" : nums[i];
    else out += nums[i];
    out += (i % 3 === 2) ? "\n" : " ";
  }
  return out.trim();
}

System({
  pattern: "bomb",
  fromMe: isPrivate,
  allowBot: true,
  type: "game",
  desc: "3x3 Bomb game: pick safe boxes 1-9 without hitting the bomb (.bomb)",
}, async (m, match) => {
  const chat = chatKey(m);
  const arg = (match || "").trim().toLowerCase();
  let g = bombGames.get(chat);

  if (arg === "end" || arg === "stop") {
    if (!g) return m.reply("_No active Bomb game here._");
    bombGames.delete(chat);
    return m.reply("🛑 *Bomb game ended.*");
  }

  if (arg === "cashout" || arg === "cash") {
    if (!g) return m.reply("_No active Bomb game. Start one with `.bomb`_");
    g.revealed = true;
    const score = g.opened.size * 10;
    const board = renderBombBoard(g);
    bombGames.delete(chat);
    return m.reply(`💰 *Cashed Out!* Score: *${score} pts* (${g.opened.size}/8 safe)\n\n${board}`);
  }

  if (/^[1-9]$/.test(arg)) {
    if (!g) return m.reply("_No active Bomb game. Start one with `.bomb`_");
    const idx = Number(arg) - 1;
    if (g.opened.has(idx)) return m.reply(`_Box ${arg} is already opened! Pick another._`);
    g.opened.add(idx);
    if (idx === g.bombIdx) {
      g.revealed = true;
      const board = renderBombBoard(g);
      bombGames.delete(chat);
      return m.reply(`💥 *BOOM!* Box ${arg} had the bomb! You lost.\n\n${board}`);
    }
    if (g.opened.size === 8) {
      g.revealed = true;
      const board = renderBombBoard(g);
      bombGames.delete(chat);
      return m.reply(`🏆 *PERFECT CLEAR!* You opened all 8 safe boxes! (*80 pts*)\n\n${board}`);
    }
    return m.reply(
      `✅ *Safe!* Score: *${g.opened.size * 10} pts* (${g.opened.size}/8)\n\n${renderBombBoard(g)}\n\n_Pick \`.bomb <1-9>\` or \`.bomb cashout\`_`
    );
  }

  if (g) {
    return m.reply(`💣 *Bomb Game Active* (${g.opened.size}/8)\n\n${renderBombBoard(g)}\n\n_Pick \`.bomb <1-9>\` or \`.bomb cashout\`_`);
  }
  g = { bombIdx: Math.floor(Math.random() * 9), opened: new Set(), revealed: false };
  bombGames.set(chat, g);
  return m.reply(`💣 *BOMB GAME STARTED!*\nAvoid the 1 hidden bomb.\n\n${renderBombBoard(g)}\n\n_Send \`.bomb <1-9>\` to open a box._`);
});

// ============================================================================
// 2. BUCKSHOT ROULETTE (vs Bot)
// ============================================================================
const buckshotGames = new Map();

function loadBuckshotRound() {
  const total = Math.floor(Math.random() * 4) + 4; // 4 to 7 shells
  const liveCount = Math.max(1, Math.floor(Math.random() * (total - 1)) + 1);
  const shells = [
    ...Array(liveCount).fill(true),
    ...Array(total - liveCount).fill(false),
  ];
  for (let i = shells.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shells[i], shells[j]] = [shells[j], shells[i]];
  }
  return shells;
}

System({
  pattern: "buckshot",
  fromMe: isPrivate,
  allowBot: true,
  type: "game",
  desc: "Buckshot Roulette vs Bot (.buckshot | .buckshot shoot | .buckshot self)",
}, async (m, match) => {
  const chat = chatKey(m);
  const arg = (match || "").trim().toLowerCase();
  let g = buckshotGames.get(chat);

  if (arg === "end" || arg === "stop") {
    if (!g) return m.reply("_No active Buckshot game._");
    buckshotGames.delete(chat);
    return m.reply("🛑 *Buckshot Roulette ended.*");
  }

  if (arg === "shoot" || arg === "bot" || arg === "self") {
    if (!g) return m.reply("_No active Buckshot game. Start with `.buckshot`_");
    const targetSelf = arg === "self";
    const shell = g.shells.pop();
    let log = targetSelf
      ? (shell ? "💥 *BANG!* You shot yourself with a LIVE shell! (-1 HP)" : "🔘 *CLICK!* Blank! You keep your turn.")
      : (shell ? "💥 *BANG!* You hit the Bot with a LIVE shell! (Bot -1 HP)" : "🔘 *CLICK!* Blank! Bot is safe.");

    if (shell) {
      if (targetSelf) g.pHp -= 1;
      else g.bHp -= 1;
    }

    if (g.pHp <= 0) {
      buckshotGames.delete(chat);
      return m.reply(`${log}\n\n💀 *You died!* Bot wins.`);
    }
    if (g.bHp <= 0) {
      buckshotGames.delete(chat);
      return m.reply(`${log}\n\n🏆 *Bot eliminated!* You win!`);
    }

    // If player shot self with blank, player goes again
    if (targetSelf && !shell) {
      if (!g.shells.length) {
        g.shells = loadBuckshotRound();
        const live = g.shells.filter(Boolean).length;
        log += `\n🔄 *New magazine loaded:* ${live} Live, ${g.shells.length - live} Blank.`;
      }
      return m.reply(`${log}\n\n❤️ You: *${g.pHp} HP* | 🤖 Bot: *${g.bHp} HP*\n_Your turn again: \`.buckshot shoot\` or \`.buckshot self\`_`);
    }

    // Bot's turn (continues if bot shoots itself with blank)
    let botContinue = true;
    while (botContinue) {
      if (!g.shells.length) {
        g.shells = loadBuckshotRound();
        const live = g.shells.filter(Boolean).length;
        log += `\n🔄 *New magazine loaded:* ${live} Live, ${g.shells.length - live} Blank.`;
      }
      const liveLeft = g.shells.filter(Boolean).length;
      const shootPlayer = liveLeft >= g.shells.length - liveLeft;
      const bShell = g.shells.pop();
      if (shootPlayer) {
        botContinue = false;
        if (bShell) {
          g.pHp -= 1;
          log += "\n🤖 Bot shoots YOU → 💥 *LIVE!* (You -1 HP)";
        } else {
          log += "\n🤖 Bot shoots YOU → 🔘 *Blank!*";
        }
      } else {
        if (bShell) {
          g.bHp -= 1;
          botContinue = false;
          log += "\n🤖 Bot shoots ITSELF → 💥 *LIVE!* (Bot -1 HP)";
        } else {
          log += "\n🤖 Bot shoots ITSELF → 🔘 *Blank!* Bot goes again...";
        }
      }
      if (g.pHp <= 0) {
        buckshotGames.delete(chat);
        return m.reply(`${log}\n\n💀 *You died!* Bot wins.`);
      }
      if (g.bHp <= 0) {
        buckshotGames.delete(chat);
        return m.reply(`${log}\n\n🏆 *Bot eliminated!* You win!`);
      }
    }

    if (!g.shells.length) {
      g.shells = loadBuckshotRound();
      const live = g.shells.filter(Boolean).length;
      log += `\n🔄 *New magazine loaded:* ${live} Live, ${g.shells.length - live} Blank.`;
    }
    return m.reply(
      `${log}\n\n❤️ You: *${g.pHp} HP* | 🤖 Bot: *${g.bHp} HP* | 🔫 Shells left: *${g.shells.length}*\n_Your turn: \`.buckshot shoot\` or \`.buckshot self\`_`
    );
  }

  if (g) {
    return m.reply(`🔫 *Buckshot Active* — ❤️ You: *${g.pHp}* | 🤖 Bot: *${g.bHp}* | Shells: *${g.shells.length}*\n_Use \`.buckshot shoot\` or \`.buckshot self\`_`);
  }
  const shells = loadBuckshotRound();
  const live = shells.filter(Boolean).length;
  g = { pHp: 3, bHp: 3, shells };
  buckshotGames.set(chat, g);
  return m.reply(
    `🔫 *BUCKSHOT ROULETTE*\n• ❤️ You: *3 HP* | 🤖 Bot: *3 HP*\n• Loaded: *${live} Live*, *${shells.length - live} Blank*\n\n_Send \`.buckshot shoot\` (shoot Bot) or \`.buckshot self\` (blank = extra turn)_`
  );
});

// ============================================================================
// 3. EMOJI GUESS
// ============================================================================
const emojiGames = new Map();
const EMOJI_PUZZLES = [
  { emojis: "🦁👑", answer: "the lion king", hint: "Disney animated movie" },
  { emojis: "🕷️🧑", answer: "spiderman", hint: "Marvel superhero" },
  { emojis: "❄️👸⛄", answer: "frozen", hint: "Let it go" },
  { emojis: "🚢🧊💔", answer: "titanic", hint: "1997 James Cameron movie" },
  { emojis: "⚡👓🧙", answer: "harry potter", hint: "Boy who lived" },
  { emojis: "🦇🌃🃏", answer: "the dark knight", hint: "Gotham movie" },
  { emojis: "🦈🌊", answer: "jaws", hint: "Classic shark thriller" },
  { emojis: "👻🚫", answer: "ghostbusters", hint: "Who you gonna call?" },
  { emojis: "🍕🐢🥷", answer: "teenage mutant ninja turtles", hint: "4 turtles in New York" },
  { emojis: "🦖🏞️", answer: "jurassic park", hint: "Dinosaur theme park" },
  { emojis: "🤖❤️🌱", answer: "walle", hint: "Pixar robot" },
  { emojis: "🎈🏠👴", answer: "up", hint: "Pixar flying house" },
  { emojis: "💍🌋🧙", answer: "lord of the rings", hint: "One ring to rule them all" },
  { emojis: "🚗⚡🏁", answer: "cars", hint: "Lightning McQueen" },
  { emojis: "🍍🏠🧽", answer: "spongebob", hint: "Lives under the sea" },
];

System({
  pattern: "emojiguess",
  fromMe: isPrivate,
  allowBot: true,
  type: "game",
  desc: "Guess the movie/show from emojis (.emojiguess | .emojiguess <answer>)",
}, async (m, match) => {
  const chat = chatKey(m);
  const raw = (match || "").trim();
  const lower = raw.toLowerCase();
  const g = emojiGames.get(chat);

  if (lower === "giveup" || lower === "end") {
    if (!g) return m.reply("_No active Emoji Guess game._");
    emojiGames.delete(chat);
    return m.reply(`🏳️ *Answer:* *${g.answer}*`);
  }
  if (lower === "hint") {
    if (!g) return m.reply("_Start a game with `.emojiguess`_");
    return m.reply(`💡 *Hint:* ${g.hint} (${g.answer.length} chars)`);
  }
  if (raw && g) {
    const clean = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (clean(raw) === clean(g.answer)) {
      emojiGames.delete(chat);
      return m.reply(`🎉 *Correct!* It was *${g.answer}*!`);
    }
    return m.reply("❌ *Nope!* Try again, or use `.emojiguess hint` / `.emojiguess giveup`.");
  }
  const pick = EMOJI_PUZZLES[Math.floor(Math.random() * EMOJI_PUZZLES.length)];
  emojiGames.set(chat, pick);
  return m.reply(`🎬 *Guess from Emojis:*\n\n${pick.emojis}\n\n_Reply with \`.emojiguess <your guess>\`_`);
});

// ============================================================================
// 4. WORD CHAIN (English)
// ============================================================================
const wordChainGames = new Map();
const CHAIN_WORDS = [
  "apple", "elephant", "tiger", "rocket", "table", "eagle", "energy", "yellow", "window", "water",
  "river", "rabbit", "train", "night", "tree", "earth", "house", "emerald", "dragon", "notebook",
  "knight", "thunder", "rain", "nature", "echo", "orange", "garden", "north", "heart", "island",
  "diamond", "dream", "moon", "music", "cloud", "silver", "robot", "stone", "ocean", "star",
  "flame", "mirror", "prism", "shadow", "winter", "aurora", "anchor", "bridge", "cactus", "zephyr",
];

System({
  pattern: "wordchain",
  fromMe: isPrivate,
  allowBot: true,
  type: "game",
  desc: "English Word Chain vs Bot (.wordchain | .wordchain <word>)",
}, async (m, match) => {
  const chat = chatKey(m);
  const raw = (match || "").trim().toLowerCase();
  let g = wordChainGames.get(chat);

  if (raw === "end" || raw === "stop") {
    if (!g) return m.reply("_No active Word Chain game._");
    const score = g.score;
    wordChainGames.delete(chat);
    return m.reply(`🛑 *Word Chain ended.* Your score: *${score}*`);
  }

  if (raw && g) {
    if (!/^[a-z]{2,}$/.test(raw)) return m.reply("_Enter a valid English word (letters only, 2+ chars)._");
    const need = g.lastWord.slice(-1);
    if (raw[0] !== need) return m.reply(`_Your word must start with *${need.toUpperCase()}* (after "${g.lastWord}")._`);
    if (g.used.has(raw)) return m.reply(`_"${raw}" was already used! Try another word starting with *${need.toUpperCase()}*._`);

    g.used.add(raw);
    g.score += 1;
    const botNeed = raw.slice(-1);
    const botPick = CHAIN_WORDS.find((w) => w[0] === botNeed && !g.used.has(w));
    if (!botPick) {
      const finalScore = g.score;
      wordChainGames.delete(chat);
      return m.reply(`🎉 *You stumped the Bot!* No word left for *${botNeed.toUpperCase()}*. Score: *${finalScore}*!`);
    }
    g.used.add(botPick);
    g.lastWord = botPick;
    return m.reply(`✅ *${raw}* (+1)\n🤖 Bot: *${botPick}*\n\n_Your turn! Word starting with *${botPick.slice(-1).toUpperCase()}* (Score: ${g.score})_`);
  }

  const start = CHAIN_WORDS[Math.floor(Math.random() * CHAIN_WORDS.length)];
  g = { lastWord: start, used: new Set([start]), score: 0 };
  wordChainGames.set(chat, g);
  return m.reply(`🔗 *WORD CHAIN STARTED!*\nBot starts with: *${start}*\n\n_Send \`.wordchain <word>\` starting with *${start.slice(-1).toUpperCase()}*_`);
});

// ============================================================================
// 6. SENTENCE UNSCRAMBLE
// ============================================================================
const sentenceGames = new Map();
const SENTENCES = [
  "the quick brown fox jumps over the lazy dog",
  "practice makes perfect every single day",
  "actions speak louder than words",
  "knowledge is power when shared with others",
  "every cloud has a silver lining",
  "time flies when you are having fun",
  "better late than never in life",
  "coding is like solving a fun puzzle",
];

System({
  pattern: "sentence",
  fromMe: isPrivate,
  allowBot: true,
  type: "game",
  desc: "Unscramble the English sentence (.sentence | .sentence <guess>)",
}, async (m, match) => {
  const chat = chatKey(m);
  const raw = (match || "").trim();
  const lower = raw.toLowerCase();
  const g = sentenceGames.get(chat);

  if (lower === "giveup" || lower === "end") {
    if (!g) return m.reply("_No active Sentence game._");
    sentenceGames.delete(chat);
    return m.reply(`🏳️ *Answer:* ${g.answer}`);
  }
  if (lower === "hint") {
    if (!g) return m.reply("_Start a game with `.sentence`_");
    const words = g.answer.split(" ");
    return m.reply(`💡 *Hint:* Starts with "${words[0]} ${words[1]}..." (${words.length} words)`);
  }
  if (raw && g) {
    if (lower.replace(/[^\w\s]/g, "") === g.answer) {
      sentenceGames.delete(chat);
      return m.reply(`🎉 *Correct!* "${g.answer}"`);
    }
    return m.reply("❌ *Not quite!* Try again or use `.sentence hint` / `.sentence giveup`.");
  }

  const answer = SENTENCES[Math.floor(Math.random() * SENTENCES.length)];
  const words = answer.split(" ");
  for (let i = words.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [words[i], words[j]] = [words[j], words[i]];
  }
  sentenceGames.set(chat, { answer, scrambled: words.join(" ") });
  return m.reply(`🔀 *Unscramble the Sentence:*\n\n_${words.join(" / ")}_\n\n_Reply with \`.sentence <your answer>\`_`);
});

// ============================================================================
// 7. CHEMISTRY QUIZ (Guess the Element)
// ============================================================================
const chemGames = new Map();
const CHEM_ELEMENTS = [
  ["Hydrogen", "H", 1], ["Helium", "He", 2], ["Lithium", "Li", 3], ["Carbon", "C", 6],
  ["Nitrogen", "N", 7], ["Oxygen", "O", 8], ["Neon", "Ne", 10], ["Sodium", "Na", 11],
  ["Magnesium", "Mg", 12], ["Aluminum", "Al", 13], ["Silicon", "Si", 14], ["Phosphorus", "P", 15],
  ["Sulfur", "S", 16], ["Chlorine", "Cl", 17], ["Potassium", "K", 19], ["Calcium", "Ca", 20],
  ["Iron", "Fe", 26], ["Copper", "Cu", 29], ["Zinc", "Zn", 30], ["Silver", "Ag", 47],
  ["Tin", "Sn", 50], ["Iodine", "I", 53], ["Gold", "Au", 79], ["Mercury", "Hg", 80], ["Lead", "Pb", 82],
];

System({
  pattern: "chemquiz",
  fromMe: isPrivate,
  allowBot: true,
  type: "game",
  desc: "Guess the chemical element (.chemquiz | .chemquiz Gold)",
}, async (m, match) => {
  const chat = chatKey(m);
  const raw = (match || "").trim();
  const lower = raw.toLowerCase();
  const g = chemGames.get(chat);

  if (lower === "giveup" || lower === "end") {
    if (!g) return m.reply("_No active Chem Quiz._");
    chemGames.delete(chat);
    return m.reply(`🏳️ *Answer:* *${g[0]}* (${g[1]}, #${g[2]})`);
  }
  if (lower === "hint") {
    if (!g) return m.reply("_Start a quiz with `.chemquiz`_");
    return m.reply(`💡 *Hint:* Starts with *${g[0][0]}*, ${g[0].length} letters.`);
  }
  if (raw && g) {
    if (lower === g[0].toLowerCase()) {
      chemGames.delete(chat);
      return m.reply(`🎉 *Correct!* *${g[0]}* (${g[1]}, Atomic #${g[2]})!`);
    }
    return m.reply("❌ *Wrong!* Try again or `.chemquiz hint` / `.chemquiz giveup`.");
  }
  const pick = CHEM_ELEMENTS[Math.floor(Math.random() * CHEM_ELEMENTS.length)];
  chemGames.set(chat, pick);
  return m.reply(`⚗️ *Chemistry Quiz!*\nSymbol: *${pick[1]}* · Atomic Number: *#${pick[2]}*\n\n_Reply with \`.chemquiz <element name>\`_`);
});

// ============================================================================
// 8. CARD WAR (vs Bot)
// ============================================================================
const warGames = new Map();

System({
  pattern: "war",
  fromMe: isPrivate,
  allowBot: true,
  type: "game",
  desc: "Play Card War vs Bot (.war | .war draw | .war end)",
}, async (m, match) => {
  const chat = chatKey(m);
  const arg = (match || "").trim().toLowerCase();
  let g = warGames.get(chat);

  if (arg === "end" || arg === "stop") {
    if (!g) return m.reply("_No active War game._");
    warGames.delete(chat);
    return m.reply(`🛑 *Card War ended.* Final Score — You: *${g.pScore}* | Bot: *${g.bScore}*`);
  }

  if (arg === "draw" || (g && !arg)) {
    if (!g) return m.reply("_Start a game with `.war`_");
    const ranks = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"];
    const suits = ["♠️", "♥️", "♦️", "♣️"];
    const draw = () => {
      const r = Math.floor(Math.random() * ranks.length);
      const s = suits[Math.floor(Math.random() * suits.length)];
      return { val: r + 2, label: `${ranks[r]}${s}` };
    };
    const p = draw();
    const b = draw();
    let res;
    if (p.val > b.val) { g.pScore += 1; res = "✅ *You win the round!*"; }
    else if (b.val > p.val) { g.bScore += 1; res = "🤖 *Bot wins the round!*"; }
    else res = "🤝 *Tie!*";
    g.rounds += 1;
    if (g.rounds >= 5) {
      const winner = g.pScore > g.bScore ? "🏆 *You win the match!*" : g.bScore > g.pScore ? "🤖 *Bot wins the match!*" : "🤝 *Match Draw!*";
      const summary = `🃏 *Round 5/5*\nYou: *${p.label}* vs Bot: *${b.label}*\n${res}\n\n*Final:* You *${g.pScore}* - *${g.bScore}* Bot\n${winner}`;
      warGames.delete(chat);
      return m.reply(summary);
    }
    return m.reply(`🃏 *Round ${g.rounds}/5*\nYou: *${p.label}* vs Bot: *${b.label}*\n${res}\n\n*Score:* You *${g.pScore}* - *${g.bScore}* Bot\n_Send \`.war\` to draw next card._`);
  }

  g = { pScore: 0, bScore: 0, rounds: 0 };
  warGames.set(chat, g);
  return m.reply("🃏 *CARD WAR (Best of 5)*\nSend `.war` or `.war draw` to draw your first card!");
});
