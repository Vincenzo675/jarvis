const { System, isPrivate } = require("../lib/");
const { onCommand, onText } = require("../lib/tictactoe");
const chess = require("../lib/chess");
const minigames = require("../lib/minigames");

System({
  pattern: "ttt",
  fromMe: isPrivate,
  type: "game",
  desc: "Tic-Tac-Toe: play with a friend or the bot (group & DM)",
}, async (m, match) => onCommand(m, match));

System({
  pattern: "chess",
  fromMe: isPrivate,
  type: "game",
  desc: "Chess: play vs bot or challenge someone (.chess @user)",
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
  on: "text",
  fromMe: false,
  dontAddCommandList: true,
}, async (m) => {
  await onText(m);
  await chess.onText(m);
  await minigames.onText(m);
  return undefined;
});