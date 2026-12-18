/*------------------------------------------------------------------------------------------------------------------------------------------------------


Copyright (C) 2023 Vince.
Licensed under the  GPL-3.0 License;
you may not use this file except in compliance with the License.
Pivi - Vince


------------------------------------------------------------------------------------------------------------------------------------------------------*/

const fs = require("fs");
const path = require("path");
const { System, isPrivate } = require("../lib/");

const DB_PATH = path.resolve(__dirname, "..", "rpg.json");
let db = {};

try {
  if (fs.existsSync(DB_PATH)) {
    db = JSON.parse(fs.readFileSync(DB_PATH, "utf8")) || {};
  }
} catch (_) {
  db = {};
}

function saveDb() {
  try {
    fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2));
  } catch (_) {}
}

function getUser(jid, name = "Player") {
  const id = String(jid || "").split(":")[0];
  if (!db[id]) {
    db[id] = {
      name,
      coins: 500,
      xp: 0,
      level: 1,
      lastDaily: 0,
      lastWork: 0,
      lastMine: 0,
      lastRob: 0,
    };
    saveDb();
  } else if (name && name !== "Player") {
    db[id].name = name;
  }
  return { id, user: db[id] };
}

function addXp(user, amount) {
  user.xp += amount;
  const needed = user.level * 100;
  let leveled = false;
  while (user.xp >= user.level * 100) {
    user.xp -= user.level * 100;
    user.level++;
    user.coins += 250;
    leveled = true;
  }
  return { leveled, needed };
}

function formatWait(ms) {
  const s = Math.ceil(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${h ? `${h}h ` : ""}${m ? `${m}m ` : ""}${sec}s`;
}

const JOBS = [
  "Software Developer", "Cybersecurity Analyst", "Delivery Rider",
  "Barista", "Chef", "Graphic Designer", "Data Scientist", "Streamer"
];

System({
  pattern: "(profile|bal|balance)",
  fromMe: isPrivate,
  type: "rpg",
  desc: "Check your RPG profile, coins, level, and XP",
}, async (message) => {
  const { user } = getUser(message.sender, message.pushName);
  const needed = user.level * 100;
  return message.reply(
    `⚔️ *RPG PROFILE*\n\n` +
    `• *Player:* ${user.name}\n` +
    `• *Level:* ${user.level}\n` +
    `• *XP:* ${user.xp} / ${needed}\n` +
    `• *Coins:* 💰 ${user.coins.toLocaleString()}`
  );
});

System({
  pattern: "daily",
  fromMe: isPrivate,
  type: "rpg",
  desc: "Claim your daily coins and XP",
}, async (message) => {
  const { user } = getUser(message.sender, message.pushName);
  const cd = 24 * 60 * 60 * 1000;
  const left = cd - (Date.now() - user.lastDaily);
  if (left > 0) return message.reply(`⏳ _Daily already claimed! Come back in *${formatWait(left)}*._`);

  const coins = 500 + user.level * 50;
  const xp = 60;
  user.coins += coins;
  user.lastDaily = Date.now();
  const { leveled } = addXp(user, xp);
  saveDb();

  return message.reply(
    `🎁 *Daily Reward Claimed!*\n• *Coins:* +${coins} 💰\n• *XP:* +${xp} ✨` +
    (leveled ? `\n\n🎉 *LEVEL UP!* You reached *Level ${user.level}* (+250 bonus coins)!` : "")
  );
});

System({
  pattern: "work",
  fromMe: isPrivate,
  type: "rpg",
  desc: "Work a job to earn coins and XP",
}, async (message) => {
  const { user } = getUser(message.sender, message.pushName);
  const cd = 60 * 60 * 1000;
  const left = cd - (Date.now() - user.lastWork);
  if (left > 0) return message.reply(`⏳ _You're tired! Rest for *${formatWait(left)}* before working again._`);

  const job = JOBS[Math.floor(Math.random() * JOBS.length)];
  const coins = Math.floor(Math.random() * 200) + 120;
  const xp = Math.floor(Math.random() * 35) + 20;
  user.coins += coins;
  user.lastWork = Date.now();
  const { leveled } = addXp(user, xp);
  saveDb();

  return message.reply(
    `💼 You worked as a *${job}* and earned *${coins} 💰* and *${xp} XP*!` +
    (leveled ? `\n🎉 *LEVEL UP!* You reached *Level ${user.level}*!` : "")
  );
});

System({
  pattern: "mine",
  fromMe: isPrivate,
  type: "rpg",
  desc: "Mine ores for coins and XP",
}, async (message) => {
  const { user } = getUser(message.sender, message.pushName);
  const cd = 30 * 60 * 1000;
  const left = cd - (Date.now() - user.lastMine);
  if (left > 0) return message.reply(`⏳ _Pickaxe cooling down! Wait *${formatWait(left)}*._`);

  const roll = Math.random();
  const find = roll < 0.08
    ? { name: "💎 Diamond", coins: 450, xp: 60 }
    : roll < 0.3
      ? { name: "🥇 Gold Ore", coins: 220, xp: 35 }
      : roll < 0.65
        ? { name: "⛓️ Iron Ore", coins: 120, xp: 20 }
        : { name: "🪨 Stone", coins: 60, xp: 10 };

  user.coins += find.coins;
  user.lastMine = Date.now();
  const { leveled } = addXp(user, find.xp);
  saveDb();

  return message.reply(
    `⛏️ You mined *${find.name}* and earned *${find.coins} 💰* (+${find.xp} XP)!` +
    (leveled ? `\n🎉 *LEVEL UP!* You reached *Level ${user.level}*!` : "")
  );
});

System({
  pattern: "(gamble|bet)",
  fromMe: isPrivate,
  type: "rpg",
  desc: "Bet coins on a 50/50 flip (.gamble 100 or .gamble all)",
}, async (message, match) => {
  const { user } = getUser(message.sender, message.pushName);
  const raw = (match || "").trim().toLowerCase();
  const amount = raw === "all" ? user.coins : parseInt(raw, 10);
  if (!Number.isFinite(amount) || amount <= 0) return message.reply("_Usage: .gamble 100 or .gamble all_");
  if (amount > user.coins) return message.reply(`_You only have *${user.coins}* coins!_`);

  const win = Math.random() < 0.5;
  if (win) user.coins += amount;
  else user.coins -= amount;
  saveDb();

  return message.reply(
    win
      ? `🎲 *YOU WON!* +${amount} 💰\n*Balance:* ${user.coins.toLocaleString()} 💰`
      : `🎲 *YOU LOST!* -${amount} 💰\n*Balance:* ${user.coins.toLocaleString()} 💰`
  );
});

System({
  pattern: "pay",
  fromMe: isPrivate,
  type: "rpg",
  desc: "Send coins to another player (.pay @user 100)",
}, async (message, match) => {
  const target = message.mention?.[0] || message.quoted?.sender || message.reply_message?.sender;
  const amount = parseInt((match || "").replace(/@\d+/g, "").trim(), 10);
  if (!target || !Number.isFinite(amount) || amount <= 0) {
    return message.reply("_Usage: .pay @user 100 (or reply to their message)_");
  }
  if (target === message.sender) return message.reply("_You cannot pay yourself._");

  const { user: sender } = getUser(message.sender, message.pushName);
  if (sender.coins < amount) return message.reply(`_Insufficient coins! You have *${sender.coins}* 💰._`);

  const { user: receiver } = getUser(target);
  sender.coins -= amount;
  receiver.coins += amount;
  saveDb();

  return message.reply(`💸 Sent *${amount.toLocaleString()} 💰* to @${target.split("@")[0]}!`, { mentions: [target] });
});

System({
  pattern: "rob",
  fromMe: isPrivate,
  type: "rpg",
  desc: "Attempt to rob another player (.rob @user)",
}, async (message) => {
  const target = message.mention?.[0] || message.quoted?.sender || message.reply_message?.sender;
  if (!target || target === message.sender) return message.reply("_Tag or reply to someone to rob!_");

  const { user: robber } = getUser(message.sender, message.pushName);
  const cd = 2 * 60 * 60 * 1000;
  const left = cd - (Date.now() - robber.lastRob);
  if (left > 0) return message.reply(`⏳ _Lay low for *${formatWait(left)}* before robbing again._`);

  const { user: victim } = getUser(target);
  if (victim.coins < 100) return message.reply("_Target doesn't have enough coins to rob._");

  robber.lastRob = Date.now();
  if (Math.random() < 0.45) {
    const stolen = Math.min(victim.coins, Math.floor(victim.coins * 0.25) + 50);
    victim.coins -= stolen;
    robber.coins += stolen;
    saveDb();
    return message.reply(`🥷 *Robbery Success!* You stole *${stolen} 💰* from @${target.split("@")[0]}!`, { mentions: [target] });
  } else {
    const fine = Math.min(robber.coins, 150);
    robber.coins -= fine;
    saveDb();
    return message.reply(`🚓 *Caught!* You paid a fine of *${fine} 💰*.`);
  }
});

System({
  pattern: "(lb|leaderboard)",
  fromMe: isPrivate,
  type: "rpg",
  desc: "View the richest RPG players",
}, async (message) => {
  const top = Object.entries(db)
    .sort((a, b) => (b[1].coins || 0) - (a[1].coins || 0))
    .slice(0, 10);
  if (!top.length) return message.reply("_No RPG players yet. Use `.daily` to start!_");
  const lines = top.map(([id, u], i) => `*${i + 1}.* ${u.name || id.split("@")[0]} — 💰 ${u.coins.toLocaleString()} _(Lv.${u.level})_`);
  return message.reply(`🏆 *RICHEST PLAYERS*\n\n${lines.join("\n")}`);
});
