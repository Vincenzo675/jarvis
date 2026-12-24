const { System, isPrivate } = require("../lib/");
const { onCommand, onText } = require("../lib/tictactoe");
const chess = require("../lib/chess");
const minigames = require("../lib/minigames");

System({
  pattern: "ttt",
  fromMe: isPrivate,
  allowBot: true,
  type: "game",
  desc: "Tic-Tac-Toe: play with a friend or the bot (group & DM)",
}, async (m, match) => onCommand(m, match));

System({
  pattern: "chess",
  fromMe: isPrivate,
  allowBot: true,
  type: "game",
  desc: "Chess: play vs bot or 2-player (.chess @user | .chess pvp)",
}, async (m, match) => chess.onCommand(m, match));

System({
  pattern: "(ms|minesweeper)",
  fromMe: isPrivate,
  type: "game",
  desc: "Play Minesweeper",
}, async (m, match) => minigames.handleMinesweeper(m, match));

System({
  pattern: "(bj|blackjack)",
  fromMe: isPrivate,
  type: "game",
  desc: "Play Blackjack",
}, async (m, match) => minigames.handleBlackjack(m, match));

System({
  pattern: "math",
  fromMe: isPrivate,
  type: "game",
  desc: "Solve a quick math challenge (easy / medium / hard)",
}, async (m, match) => minigames.handleMath(m, match));

System({
  pattern: "coin",
  fromMe: isPrivate,
  type: "game",
  desc: "Flip a coin",
}, async (m) => m.reply(`🪙 *${Math.random() < 0.5 ? "Heads" : "Tails"}!*`));

System({
  pattern: "dice",
  fromMe: isPrivate,
  type: "game",
  desc: "Roll a 6-sided dice",
}, async (m) => m.reply(`🎲 You rolled a *${Math.floor(Math.random() * 6) + 1}*!`));

System({
  pattern: "(hangman|hm)",
  fromMe: isPrivate,
  type: "game",
  desc: "Play English Hangman",
}, async (m, match) => minigames.handleHangman(m, match));

System({
  pattern: "scramble",
  fromMe: isPrivate,
  type: "game",
  desc: "Unscramble the English word",
}, async (m) => minigames.handleScramble(m));

System({
  pattern: "trivia",
  fromMe: isPrivate,
  type: "game",
  desc: "Answer a random English trivia question",
}, async (m) => minigames.handleTrivia(m));

System({
  pattern: "rps",
  fromMe: isPrivate,
  type: "game",
  desc: "Play Rock Paper Scissors (.rps rock|paper|scissors)",
}, async (m, match) => minigames.handleRps(m, match));

System({
  pattern: "wordle",
  fromMe: isPrivate,
  type: "game",
  desc: "Play 5-letter English Wordle",
}, async (m, match) => minigames.handleWordle(m, match));

System({
  pattern: "(c4|connect4)",
  fromMe: isPrivate,
  type: "game",
  desc: "Play Connect 4 vs Pivi or @user",
}, async (m, match) => minigames.handleConnect4(m, match));

System({
  pattern: "guess",
  fromMe: isPrivate,
  type: "game",
  desc: "Guess the secret number (1-100)",
}, async (m) => minigames.handleGuess(m));

System({
  pattern: "slot",
  fromMe: isPrivate,
  type: "game",
  desc: "Spin the emoji slot machine",
}, async (m) => {
  const icons = ["🍒", "🍋", "🍇", "🍉", "🔔", "💎", "7️⃣"];
  const r = [0, 1, 2].map(() => icons[Math.floor(Math.random() * icons.length)]);
  const win = r[0] === r[1] && r[1] === r[2];
  const pair = !win && (r[0] === r[1] || r[1] === r[2] || r[0] === r[2]);
  const msg = win ? "🎉 *JACKPOT!*" : pair ? "✨ *Nice! Two of a kind!*" : "😅 *No luck, try again!*";
  return m.reply(`🎰 *[ ${r.join(" | ")} ]*\n\n${msg}`);
});

System({
  pattern: "flag",
  fromMe: isPrivate,
  type: "game",
  desc: "Guess the country flag",
}, async (m, match) => minigames.handleFlag(m, match));

System({
  pattern: "8ball",
  fromMe: isPrivate,
  type: "game",
  desc: "Ask the Magic 8-Ball a yes/no question",
}, async (m, match) => {
  if (!match) return m.reply("_Ask a question! Example: .8ball Will I win today?_");
  const replies = [
    "It is certain.", "Without a doubt.", "Yes, definitely!",
    "Ask again later.", "Cannot predict now.", "Concentrate and ask again.",
    "Don't count on it.", "My sources say no.", "Very doubtful."
  ];
  return m.reply(`🎱 *Magic 8-Ball:*\n_${replies[Math.floor(Math.random() * replies.length)]}_`);
});

System({
  pattern: "love",
  fromMe: isPrivate,
  type: "game",
  desc: "Fun compatibility meter (.love Name1 | Name2)",
}, async (m, match) => {
  const [a = "", b = ""] = (match || "").split("|").map((s) => s.trim());
  if (!a || !b) return m.reply("_Usage: .love Alex | Sam_");
  const n1 = a.toLowerCase();
  const n2 = b.toLowerCase();
  const isVincePreety =
    (/\bvince\b/.test(n1) && /\bpreety\b/.test(n2)) ||
    (/\bpreety\b/.test(n1) && /\bvince\b/.test(n2));
  const seed = [...(n1 + n2)].reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const pct = isVincePreety ? 100 : seed % 101;
  const bar = "❤️".repeat(Math.round(pct / 20)) + "🤍".repeat(5 - Math.round(pct / 20));
  return m.reply(`💘 *Compatibility*\n\n*${a}* + *${b}* = *${pct}%*\n${bar}`);
});

System({
  pattern: "2048",
  fromMe: isPrivate,
  type: "game",
  desc: "Play 2048 puzzle (reply w/a/s/d)",
}, async (m, match) => minigames.handle2048(m, match));

System({
  pattern: "ship",
  fromMe: isPrivate,
  type: "game",
  desc: "Ship two users in chat (.ship @user1 @user2)",
}, async (m) => {
  const u1 = m.mention?.[0] || m.sender;
  const u2 = m.mention?.[1] || m.quoted?.sender || m.reply_message?.sender;
  if (!u2 || u1 === u2) return m.reply("_Tag two users or reply to someone with `.ship`_");
  const n1 = u1.split("@")[0].split(":")[0];
  const n2 = u2.split("@")[0].split(":")[0];
  const seed = [...(n1 + n2)].reduce((acc, c) => acc + c.charCodeAt(0), 0);
  const pct = seed % 101;
  const status = pct >= 80 ? "Soulmates! 💍" : pct >= 50 ? "Great match! 💕" : pct >= 25 ? "Could work! 😊" : "Better as friends! 🤝";
  return m.reply(`💞 *SHIPPING*\n\n@${n1} ❤️ @${n2}\n*Score:* ${pct}% — _${status}_`, { mentions: [u1, u2] });
});

System({
  pattern: "spin",
  fromMe: isPrivate,
  type: "game",
  desc: "Spin the wheel (.spin opt1 | opt2 or in a group to pick a member)",
}, async (m, match) => {
  if (match && match.includes("|")) {
    const opts = match.split("|").map((s) => s.trim()).filter(Boolean);
    if (opts.length < 2) return m.reply("_Provide at least 2 options separated by |_");
    return m.reply(`🎡 *The wheel landed on:* *${opts[Math.floor(Math.random() * opts.length)]}*`);
  }
  if (m.isGroup) {
    const meta = await m.client.groupMetadata(m.chat);
    const participants = (meta?.participants || []).map((p) => p.id).filter(Boolean);
    if (participants.length) {
      const picked = participants[Math.floor(Math.random() * participants.length)];
      return m.reply(`🍾 *Bottle spun!* It points to @${picked.split("@")[0]}!`, { mentions: [picked] });
    }
  }
  return m.reply("_Usage: .spin Option1 | Option2 | Option3 (or run in a group)_");
});

System({
  pattern: "(wyr|wouldyourather)",
  fromMe: isPrivate,
  type: "game",
  desc: "Get a Would You Rather question",
}, async (m) => {
  const qs = [
    "Would you rather be able to fly OR be invisible?",
    "Would you rather never use social media again OR never watch movies/TV again?",
    "Would you rather travel 100 years into the past OR 100 years into the future?",
    "Would you rather speak every language fluently OR talk to animals?",
    "Would you rather have unlimited free travel OR unlimited free food?"
  ];
  return m.reply(`🤔 *Would You Rather:*\n${qs[Math.floor(Math.random() * qs.length)]}`);
});

System({
  pattern: "(nhie|neverhaveiever)",
  fromMe: isPrivate,
  type: "game",
  desc: "Get a Never Have I Ever prompt",
}, async (m) => {
  const prompts = [
    "Never have I ever stayed up all night coding or gaming.",
    "Never have I ever sent a message to the wrong group chat.",
    "Never have I ever forgotten someone's name 5 seconds after meeting them.",
    "Never have I ever pretended to laugh at a joke I didn't understand.",
    "Never have I ever dropped my phone on my face while lying in bed."
  ];
  return m.reply(`🙋 *Never Have I Ever:*\n${prompts[Math.floor(Math.random() * prompts.length)]}`);
});

System({
  on: "text",
  fromMe: false,
  allowBot: true,
  dontAddCommandList: true,
}, async (m) => {
  const tttMsg = m.isBot && !String(m.body || "").includes("Tic-Tac-Toe")
    ? Object.create(m, { isBot: { value: false } })
    : m;
  await onText(tttMsg);
  await chess.onText(m);
  await minigames.onText(m);
  return undefined;
});