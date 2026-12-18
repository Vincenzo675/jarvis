/*------------------------------------------------------------------------------------------------------------------------------------------------------


Copyright (C) 2023 Vince.
Licensed under the  GPL-3.0 License;
you may not use this file except in compliance with the License.
Pivi - Vince


------------------------------------------------------------------------------------------------------------------------------------------------------*/

const crypto = require("crypto");
const axios = require("axios");
const { System, isPrivate } = require("../lib/");

const MORSE_MAP = {
  A: ".-", B: "-...", C: "-.-.", D: "-..", E: ".", F: "..-.", G: "--.", H: "....",
  I: "..", J: ".---", K: "-.-", L: ".-..", M: "--", N: "-.", O: "---", P: ".--.",
  Q: "--.-", R: ".-.", S: "...", T: "-", U: "..-", V: "...-", W: ".--", X: "-..-",
  Y: "-.--", Z: "--..", 0: "-----", 1: ".----", 2: "..---", 3: "...--", 4: "....-",
  5: ".....", 6: "-....", 7: "--...", 8: "---..", 9: "----.", " ": "/"
};
const MORSE_REV = Object.fromEntries(Object.entries(MORSE_MAP).map(([k, v]) => [v, k]));

const TRUTHS = [
  "What is the most embarrassing thing you've ever done?",
  "Have you ever lied to get out of plans?",
  "What is a secret talent you have?",
  "Who in this chat would you trust with your phone unlocked?",
  "What is your biggest pet peeve?"
];

const DARES = [
  "Send the last photo in your gallery (nothing private!).",
  "Type your next 3 messages using only emojis.",
  "Compliment the person who messaged before you.",
  "Send a voice note singing your favorite song for 5 seconds.",
  "Change your status to 'I lost a dare' for 10 minutes."
];

const FACTS = [
  "Honey never spoils — archaeologists have found 3,000-year-old honey in Egyptian tombs that is still edible.",
  "Octopuses have three hearts and blue blood.",
  "Bananas are berries, while strawberries are not.",
  "A day on Venus is longer than a year on Venus.",
  "Sharks existed before trees."
];

System({
  pattern: "weather",
  fromMe: isPrivate,
  type: "tools",
  desc: "Get current weather for a city",
}, async (message, match) => {
  const city = (match || message.reply_message?.text || "").trim();
  if (!city) return message.reply("_Please provide a city name._\n_Example: .weather London_");
  try {
    const geo = await axios.get("https://geocoding-api.open-meteo.com/v1/search", {
      params: { name: city, count: 1, language: "en", format: "json" },
      timeout: 8000,
    });
    const loc = geo.data?.results?.[0];
    if (!loc) return message.reply(`_City "${city}" not found._`);

    const w = await axios.get("https://api.open-meteo.com/v1/forecast", {
      params: {
        latitude: loc.latitude,
        longitude: loc.longitude,
        current: "temperature_2m,relative_humidity_2m,apparent_temperature,wind_speed_10m",
      },
      timeout: 8000,
    });
    const c = w.data?.current;
    if (!c) return message.reply("_Could not fetch weather data._");

    return message.reply(
      `🌤️ *Weather in ${loc.name}, ${loc.country || ""}*\n\n` +
      `🌡️ *Temperature:* ${c.temperature_2m}°C\n` +
      `🤒 *Feels Like:* ${c.apparent_temperature}°C\n` +
      `💧 *Humidity:* ${c.relative_humidity_2m}%\n` +
      `💨 *Wind:* ${c.wind_speed_10m} km/h`
    );
  } catch (_) {
    return message.reply("_Failed to fetch weather. Please try again later._");
  }
});

System({
  pattern: "calc",
  fromMe: isPrivate,
  type: "tools",
  desc: "Calculate a math expression",
}, async (message, match) => {
  const expr = (match || message.reply_message?.text || "").trim();
  if (!expr) return message.reply("_Example: .calc (12 + 8) * 3_");
  if (!/^[0-9+\-*/().%\s^]+$/.test(expr)) {
    return message.reply("_Only numbers and + - * / % ^ ( ) operators are allowed._");
  }
  try {
    const normalized = expr.replace(/\^/g, "**");
    const result = Function(`"use strict"; return (${normalized});`)();
    if (typeof result !== "number" || !Number.isFinite(result)) {
      return message.reply("_Invalid calculation result._");
    }
    return message.reply(`🧮 *${expr}* = *${result}*`);
  } catch (_) {
    return message.reply("_Invalid math expression._");
  }
});

System({
  pattern: "base64",
  fromMe: isPrivate,
  type: "tools",
  desc: "Encode or decode Base64 (.base64 encode/decode text)",
}, async (message, match) => {
  const raw = (match || "").trim();
  const [mode, ...rest] = raw.split(/\s+/);
  const text = rest.join(" ") || message.reply_message?.text || "";
  if (!mode || !["encode", "decode"].includes(mode.toLowerCase()) || !text) {
    return message.reply("_Usage: .base64 encode <text> or .base64 decode <text>_");
  }
  if (mode.toLowerCase() === "encode") {
    return message.reply(Buffer.from(text, "utf8").toString("base64"));
  }
  return message.reply(Buffer.from(text, "base64").toString("utf8"));
});

System({
  pattern: "binary",
  fromMe: isPrivate,
  type: "tools",
  desc: "Encode or decode Binary (.binary encode/decode text)",
}, async (message, match) => {
  const raw = (match || "").trim();
  const [mode, ...rest] = raw.split(/\s+/);
  const text = rest.join(" ") || message.reply_message?.text || "";
  if (!mode || !["encode", "decode"].includes(mode.toLowerCase()) || !text) {
    return message.reply("_Usage: .binary encode <text> or .binary decode <bits>_");
  }
  if (mode.toLowerCase() === "encode") {
    return message.reply([...text].map((c) => c.charCodeAt(0).toString(2).padStart(8, "0")).join(" "));
  }
  const decoded = text.split(/\s+/).map((b) => String.fromCharCode(parseInt(b, 2))).join("");
  return message.reply(decoded);
});

System({
  pattern: "morse",
  fromMe: isPrivate,
  type: "tools",
  desc: "Encode or decode Morse code (.morse encode/decode text)",
}, async (message, match) => {
  const raw = (match || "").trim();
  const [mode, ...rest] = raw.split(/\s+/);
  const text = rest.join(" ") || message.reply_message?.text || "";
  if (!mode || !["encode", "decode"].includes(mode.toLowerCase()) || !text) {
    return message.reply("_Usage: .morse encode <text> or .morse decode <morse>_");
  }
  if (mode.toLowerCase() === "encode") {
    return message.reply(text.toUpperCase().split("").map((c) => MORSE_MAP[c] || c).join(" "));
  }
  return message.reply(text.split(" ").map((code) => MORSE_REV[code] || "").join(""));
});

System({
  pattern: "pass",
  fromMe: isPrivate,
  type: "tools",
  desc: "Generate a strong random password (.pass [length])",
}, async (message, match) => {
  const len = Math.min(64, Math.max(8, parseInt(match, 10) || 16));
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*_-";
  let out = "";
  const bytes = crypto.randomBytes(len);
  for (let i = 0; i < len; i++) out += chars[bytes[i] % chars.length];
  return message.reply(`🔐 *Generated Password (${len}):*\n\`${out}\``);
});

System({
  pattern: "whois",
  fromMe: isPrivate,
  type: "tools",
  desc: "Look up domain registration info (.whois example.com)",
}, async (message, match) => {
  const domain = (match || "").trim().replace(/^https?:\/\//i, "").split("/")[0];
  if (!domain || !domain.includes(".")) return message.reply("_Usage: .whois example.com_");
  try {
    const { data } = await axios.get(`https://rdap.org/domain/${encodeURIComponent(domain)}`, { timeout: 8000 });
    const events = Object.fromEntries((data.events || []).map((e) => [e.eventAction, e.eventDate]));
    const ns = (data.nameservers || []).map((n) => n.ldhName).filter(Boolean).join(", ");
    return message.reply(
      `🌐 *WHOIS: ${data.ldhName || domain}*\n\n` +
      `• *Status:* ${(data.status || []).join(", ") || "N/A"}\n` +
      `• *Registered:* ${events.registration || "N/A"}\n` +
      `• *Expires:* ${events.expiration || "N/A"}\n` +
      `• *Nameservers:* ${ns || "N/A"}`
    );
  } catch (_) {
    return message.reply(`_No WHOIS record found for "${domain}"._`);
  }
});

System({
  pattern: "truth",
  fromMe: isPrivate,
  type: "game",
  desc: "Get a random Truth question",
}, async (message) => message.reply(`🤔 *Truth:*\n${TRUTHS[Math.floor(Math.random() * TRUTHS.length)]}`));

System({
  pattern: "dare",
  fromMe: isPrivate,
  type: "game",
  desc: "Get a random Dare challenge",
}, async (message) => message.reply(`🔥 *Dare:*\n${DARES[Math.floor(Math.random() * DARES.length)]}`));

System({
  pattern: "fact",
  fromMe: isPrivate,
  type: "misc",
  desc: "Get a random fun fact",
}, async (message) => message.reply(`💡 *Fun Fact:*\n${FACTS[Math.floor(Math.random() * FACTS.length)]}`));

System({
  pattern: "qr",
  fromMe: isPrivate,
  type: "tools",
  desc: "Generate a QR code image (.qr text_or_url)",
}, async (message, match) => {
  const data = (match || message.reply_message?.text || "").trim();
  if (!data) return message.reply("_Usage: .qr https://example.com_");
  const url = `https://api.qrserver.com/v1/create-qr-code/?size=400x400&data=${encodeURIComponent(data)}`;
  return message.sendFromUrl(url, { caption: `📱 *QR Code*` });
});

System({
  pattern: "hash",
  fromMe: isPrivate,
  type: "tools",
  desc: "Hash text (.hash md5|sha256|sha512 text)",
}, async (message, match) => {
  const raw = (match || "").trim();
  const [algo, ...rest] = raw.split(/\s+/);
  const text = rest.join(" ") || message.reply_message?.text || "";
  const valid = ["md5", "sha1", "sha256", "sha512"];
  if (!algo || !valid.includes(algo.toLowerCase()) || !text) {
    return message.reply("_Usage: .hash sha256 hello_");
  }
  const digest = crypto.createHash(algo.toLowerCase()).update(text).digest("hex");
  return message.reply(`🔐 *${algo.toUpperCase()}:*\n\`${digest}\``);
});

System({
  pattern: "currency",
  fromMe: isPrivate,
  type: "tools",
  desc: "Convert currency (.currency 100 USD INR)",
}, async (message, match) => {
  const parts = (match || "").trim().split(/\s+/);
  const amount = Number(parts[0]);
  const from = (parts[1] || "").toUpperCase();
  const to = (parts[2] || "").toUpperCase();
  if (!Number.isFinite(amount) || !from || !to) {
    return message.reply("_Usage: .currency 100 USD INR_");
  }
  try {
    const { data } = await axios.get(`https://open.er-api.com/v6/latest/${encodeURIComponent(from)}`, { timeout: 8000 });
    const rate = data?.rates?.[to];
    if (!rate) return message.reply(`_Currency "${to}" not supported._`);
    return message.reply(`💱 *${amount} ${from}* = *${(amount * rate).toFixed(2)} ${to}*\n_Rate: 1 ${from} = ${rate} ${to}_`);
  } catch (_) {
    return message.reply("_Failed to fetch exchange rates._");
  }
});

System({
  pattern: "timestamp",
  fromMe: isPrivate,
  type: "tools",
  desc: "Convert Unix timestamp or get current timestamp",
}, async (message, match) => {
  const arg = (match || "").trim();
  if (!arg || arg.toLowerCase() === "now") {
    const now = Math.floor(Date.now() / 1000);
    return message.reply(`⏱️ *Current Unix:* \`${now}\`\n*UTC:* ${new Date().toUTCString()}`);
  }
  const num = Number(arg);
  if (!Number.isFinite(num)) return message.reply("_Usage: .timestamp now or .timestamp 1700000000_");
  const ms = num < 1e12 ? num * 1000 : num;
  return message.reply(`⏱️ *Unix:* \`${arg}\`\n*UTC:* ${new Date(ms).toUTCString()}`);
});

System({
  pattern: "short",
  fromMe: isPrivate,
  type: "tools",
  desc: "Shorten a URL (.short https://example.com)",
}, async (message, match) => {
  const url = (match || message.reply_message?.text || "").trim();
  if (!/^https?:\/\//i.test(url)) return message.reply("_Provide a valid URL starting with http:// or https://_");
  try {
    const { data } = await axios.get(`https://tinyurl.com/api-create.php?url=${encodeURIComponent(url)}`, { timeout: 8000 });
    return message.reply(`🔗 *Short URL:*\n${data}`);
  } catch (_) {
    return message.reply("_Failed to shorten URL._");
  }
});

System({
  pattern: "reverse",
  fromMe: isPrivate,
  type: "tools",
  desc: "Reverse text",
}, async (message, match) => {
  const text = (match || message.reply_message?.text || "").trim();
  if (!text) return message.reply("_Provide or reply to text._");
  return message.reply([...text].reverse().join(""));
});

System({
  pattern: "mock",
  fromMe: isPrivate,
  type: "tools",
  desc: "Convert text to MoCkInG case",
}, async (message, match) => {
  const text = (match || message.reply_message?.text || "").trim();
  if (!text) return message.reply("_Provide or reply to text._");
  return message.reply([...text].map((c, i) => (i % 2 ? c.toLowerCase() : c.toUpperCase())).join(""));
});

System({
  pattern: "wordcount",
  fromMe: isPrivate,
  type: "tools",
  desc: "Count words, characters, and lines",
}, async (message, match) => {
  const text = (match || message.reply_message?.text || "").trim();
  if (!text) return message.reply("_Provide or reply to text._");
  const words = text.split(/\s+/).filter(Boolean).length;
  const chars = text.length;
  const lines = text.split(/\r?\n/).length;
  return message.reply(`📊 *Text Stats:*\n• *Words:* ${words}\n• *Characters:* ${chars}\n• *Lines:* ${lines}`);
});
