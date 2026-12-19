/*------------------------------------------------------------------------------------------------------------------------------------------------------


Copyright (C) 2023 Vince.
Licensed under the  GPL-3.0 License;
you may not use this file except in compliance with the License.
Pivi - Vince


------------------------------------------------------------------------------------------------------------------------------------------------------*/

const crypto = require("crypto");
const os = require("os");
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

const WMO_CODES = {
  0: "☀️ Clear sky", 1: "🌤️ Mainly clear", 2: "⛅ Partly cloudy", 3: "☁️ Overcast",
  45: "🌫️ Fog", 48: "🌫️ Rime fog", 51: "🌦️ Light drizzle", 53: "🌦️ Drizzle", 55: "🌧️ Heavy drizzle",
  61: "🌧️ Light rain", 63: "🌧️ Rain", 65: "🌧️ Heavy rain",
  71: "❄️ Light snow", 73: "❄️ Snow", 75: "❄️ Heavy snow",
  80: "🌦️ Rain showers", 81: "🌧️ Moderate showers", 82: "⛈️ Violent showers",
  95: "⛈️ Thunderstorm", 96: "⛈️ Thunderstorm + hail", 99: "⛈️ Heavy hailstorm",
};

System({
  pattern: "weather",
  fromMe: isPrivate,
  type: "tools",
  desc: "Get current weather and forecast for a city",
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
        current: "temperature_2m,relative_humidity_2m,apparent_temperature,wind_speed_10m,weather_code",
        daily: "weather_code,temperature_2m_max,temperature_2m_min",
        timezone: "auto",
        forecast_days: 3,
      },
      timeout: 8000,
    });
    const c = w.data?.current;
    if (!c) return message.reply("_Could not fetch weather data._");
    const cond = WMO_CODES[c.weather_code] || "🌤️ Weather";
    const daily = w.data?.daily;
    const forecast = Array.isArray(daily?.time)
      ? daily.time.map((d, i) => `• ${d}: ${WMO_CODES[daily.weather_code?.[i]] || ""} (${daily.temperature_2m_min?.[i]}°C – ${daily.temperature_2m_max?.[i]}°C)`).join("\n")
      : "";

    return message.reply(
      `🌤️ *Weather in ${loc.name}, ${loc.country || ""}*\n\n` +
      `• *Condition:* ${cond}\n` +
      `🌡️ *Temperature:* ${c.temperature_2m}°C (Feels like ${c.apparent_temperature}°C)\n` +
      `💧 *Humidity:* ${c.relative_humidity_2m}%\n` +
      `💨 *Wind:* ${c.wind_speed_10m} km/h` +
      (forecast ? `\n\n📅 *Forecast:*\n${forecast}` : "")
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
  const [first = "", ...rest] = raw.split(/\s+/);
  const isMode = /^(enc(ode)?|dec(ode)?)$/i.test(first);
  const mode = isMode ? first.toLowerCase() : "encode";
  const text = (isMode ? rest.join(" ") : raw) || message.reply_message?.text || "";
  if (!text) return message.reply("_Usage: .base64 encode <text> or .base64 decode <text>_");
  if (mode.startsWith("dec")) {
    const clean = text.replace(/\s+/g, "");
    if (!/^[A-Za-z0-9+/=_-]+$/.test(clean)) return message.reply("_Invalid Base64 string._");
    return message.reply(Buffer.from(clean, "base64").toString("utf8"));
  }
  return message.reply(Buffer.from(text, "utf8").toString("base64"));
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
  const bits = text.split(/\s+/).filter(Boolean);
  if (!bits.length || !bits.every((b) => /^[01]+$/.test(b))) {
    return message.reply("_Provide valid binary bits (0s and 1s), e.g. `.binary decode 01001000 01101001`_");
  }
  const decoded = bits.map((b) => String.fromCharCode(parseInt(b, 2))).join("");
  return message.reply(decoded);
});

System({
  pattern: "morse",
  fromMe: isPrivate,
  type: "tools",
  desc: "Encode or decode Morse code (.morse encode/decode text)",
}, async (message, match) => {
  const raw = (match || "").trim();
  const [first = "", ...rest] = raw.split(/\s+/);
  const isMode = /^(enc(ode)?|dec(ode)?)$/i.test(first);
  const mode = isMode ? first.toLowerCase() : (/^[.\-\s/]+$/.test(raw) ? "decode" : "encode");
  const text = (isMode ? rest.join(" ") : raw) || message.reply_message?.text || "";
  if (!text) return message.reply("_Usage: .morse encode <text> or .morse decode <morse>_");
  if (mode.startsWith("enc")) {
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
  pattern: "(domainwhois|rdap|dwhois)",
  fromMe: isPrivate,
  type: "tools",
  desc: "Look up domain registration info (.domainwhois example.com)",
}, async (message, match) => {
  const domain = (match || "").trim().replace(/^https?:\/\//i, "").split("/")[0];
  if (!domain || !domain.includes(".")) return message.reply("_Usage: .domainwhois example.com_");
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
  try {
    return await message.sendFromUrl(url, { caption: `📱 *QR Code*` });
  } catch (_) {
    return await message.reply("_Failed to generate QR code right now._");
  }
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
  const endpoints = [
    `https://tinyurl.com/api-create.php?url=${encodeURIComponent(url)}`,
    `https://is.gd/create.php?format=simple&url=${encodeURIComponent(url)}`,
    `https://v.gd/create.php?format=simple&url=${encodeURIComponent(url)}`,
  ];
  for (const ep of endpoints) {
    try {
      const { data } = await axios.get(ep, { timeout: 6000 });
      if (typeof data === "string" && /^https?:\/\//i.test(data.trim())) {
        return message.reply(`🔗 *Short URL:*\n${data.trim()}`);
      }
    } catch (_) {}
  }
  return message.reply("_Failed to shorten URL._");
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

System({
  pattern: "sysinfo",
  fromMe: isPrivate,
  type: "server",
  desc: "Show server CPU, RAM, OS, and uptime diagnostics",
}, async (message) => {
  const totalMem = os.totalmem() / (1024 ** 3);
  const freeMem = os.freemem() / (1024 ** 3);
  const usedMem = totalMem - freeMem;
  const cpus = os.cpus() || [];
  const up = os.uptime();
  const hrs = Math.floor(up / 3600);
  const mins = Math.floor((up % 3600) / 60);
  return message.reply(
    `🖥️ *SYSTEM INFO*\n\n` +
    `• *OS:* ${os.type()} ${os.release()} (${os.arch()})\n` +
    `• *CPU:* ${cpus[0]?.model || "N/A"} (${cpus.length} cores)\n` +
    `• *RAM:* ${usedMem.toFixed(2)} GB / ${totalMem.toFixed(2)} GB\n` +
    `• *Node:* ${process.version}\n` +
    `• *Host Uptime:* ${hrs}h ${mins}m`
  );
});

const UNIT_FACTORS = {
  // length -> meters
  m: ["len", 1], km: ["len", 1000], cm: ["len", 0.01], mm: ["len", 0.001],
  mi: ["len", 1609.344], ft: ["len", 0.3048], in: ["len", 0.0254], yd: ["len", 0.9144],
  // weight -> grams
  g: ["wt", 1], kg: ["wt", 1000], mg: ["wt", 0.001], lb: ["wt", 453.59237], oz: ["wt", 28.34952],
  // data -> bytes
  b: ["data", 1], kb: ["data", 1024], mb: ["data", 1024 ** 2], gb: ["data", 1024 ** 3], tb: ["data", 1024 ** 4],
};

System({
  pattern: "unit",
  fromMe: isPrivate,
  type: "tools",
  desc: "Convert units (.unit 10 km mi | .unit 100 c f)",
}, async (message, match) => {
  const parts = (match || "").trim().toLowerCase().split(/\s+/);
  const val = Number(parts[0]);
  const from = parts[1];
  const to = parts[2];
  if (!Number.isFinite(val) || !from || !to) {
    return message.reply("_Usage: .unit 10 km mi or .unit 100 c f_");
  }
  if (["c", "f", "k"].includes(from) && ["c", "f", "k"].includes(to)) {
    const celsius = from === "c" ? val : from === "f" ? (val - 32) * (5 / 9) : val - 273.15;
    const out = to === "c" ? celsius : to === "f" ? celsius * (9 / 5) + 32 : celsius + 273.15;
    return message.reply(`📐 *${val} ${from.toUpperCase()}* = *${out.toFixed(2)} ${to.toUpperCase()}*`);
  }
  const f1 = UNIT_FACTORS[from];
  const f2 = UNIT_FACTORS[to];
  if (!f1 || !f2 || f1[0] !== f2[0]) {
    return message.reply("_Unsupported or mismatched units._");
  }
  const out = (val * f1[1]) / f2[1];
  return message.reply(`📐 *${val} ${from}* = *${Number(out.toFixed(4))} ${to}*`);
});

System({
  pattern: "timer",
  fromMe: isPrivate,
  type: "tools",
  desc: "Set a reminder timer (.timer 30 Tea is ready)",
}, async (message, match) => {
  const parts = (match || "").trim().split(/\s+/);
  const secs = parseInt(parts[0], 10);
  const label = parts.slice(1).join(" ") || "Time's up!";
  if (!Number.isFinite(secs) || secs < 1 || secs > 3600) {
    return message.reply("_Usage: .timer <1-3600 seconds> [note]_");
  }
  await message.reply(`⏱️ Timer set for *${secs}s* (${label})`);
  setTimeout(() => {
    message.reply(`⏰ *Timer Finished:* ${label}`).catch(() => {});
  }, secs * 1000);
});

System({
  pattern: "poll",
  fromMe: isPrivate,
  type: "group",
  desc: "Create a poll (.poll Question | Opt1 | Opt2 | ...)",
}, async (message, match) => {
  const parts = (match || "").split("|").map((s) => s.trim()).filter(Boolean);
  if (parts.length < 3 || parts.length > 13) {
    return message.reply("_Usage: .poll Best language? | JS | Python | Go_");
  }
  const [question, ...options] = parts;
  return message.client.sendMessage(message.jid, {
    poll: { name: question, values: options, selectableCount: 1 }
  });
});

System({
  pattern: "pick",
  fromMe: isPrivate,
  type: "misc",
  desc: "Pick a random option (.pick Pizza | Burger | Sushi)",
}, async (message, match) => {
  const opts = (match || "").split("|").map((s) => s.trim()).filter(Boolean);
  if (opts.length < 2) return message.reply("_Usage: .pick Pizza | Burger | Sushi_");
  const chosen = opts[Math.floor(Math.random() * opts.length)];
  return message.reply(`🎯 I pick: *${chosen}*`);
});

System({
  pattern: "rate",
  fromMe: isPrivate,
  type: "misc",
  desc: "Rate anything from 0 to 100%",
}, async (message, match) => {
  const thing = (match || "").trim();
  if (!thing) return message.reply("_Usage: .rate Pivi_");
  const isVinceOrPreety = /\b(vince|preety)\b/i.test(thing);
  const score = isVinceOrPreety ? 100 : Math.floor(Math.random() * 101);
  return message.reply(`📊 I rate *${thing}* a solid *${score}/100*!`);
});

System({
  pattern: "roast",
  fromMe: isPrivate,
  type: "misc",
  desc: "Send a lighthearted English roast",
}, async (message) => {
  const roasts = [
    "You're the reason the gene pool needs a lifeguard.",
    "I'd agree with you, but then we'd both be wrong.",
    "You have something on your chin... no, the third one down.",
    "You bring everyone so much joy... when you leave the room.",
    "Your secrets are always safe with me. I never even listen when you tell me them."
  ];
  const target = message.mention?.[0] || message.reply_message?.sender;
  const prefix = target ? `@${target.split("@")[0]} ` : "";
  return message.reply(`🔥 ${prefix}${roasts[Math.floor(Math.random() * roasts.length)]}`, target ? { mentions: [target] } : {});
});

System({
  pattern: "compliment",
  fromMe: isPrivate,
  type: "misc",
  desc: "Send a genuine compliment",
}, async (message) => {
  const list = [
    "You have a great sense of humor!",
    "Your creativity is seriously inspiring.",
    "You make every chat better just by being here.",
    "You're sharper than a freshly compiled TypeScript build.",
    "Your energy is contagious in the best way!"
  ];
  const target = message.mention?.[0] || message.reply_message?.sender;
  const prefix = target ? `@${target.split("@")[0]} ` : "";
  return message.reply(`🌟 ${prefix}${list[Math.floor(Math.random() * list.length)]}`, target ? { mentions: [target] } : {});
});

System({
  pattern: "urlencode",
  fromMe: isPrivate,
  type: "tools",
  desc: "URL-encode text",
}, async (message, match) => {
  const text = (match || message.reply_message?.text || "").trim();
  if (!text) return message.reply("_Usage: .urlencode hello world!_");
  return message.reply(encodeURIComponent(text));
});

System({
  pattern: "urldecode",
  fromMe: isPrivate,
  type: "tools",
  desc: "URL-decode text",
}, async (message, match) => {
  const text = (match || message.reply_message?.text || "").trim();
  if (!text) return message.reply("_Usage: .urldecode hello%20world%21_");
  try {
    return message.reply(decodeURIComponent(text));
  } catch (_) {
    return message.reply("_Invalid URL-encoded text._");
  }
});

System({
  pattern: "countdown",
  fromMe: isPrivate,
  type: "tools",
  desc: "Countdown to a future date (.countdown 2027-01-01)",
}, async (message, match) => {
  const raw = (match || "").trim();
  const target = new Date(raw);
  if (!raw || Number.isNaN(target.getTime())) {
    return message.reply("_Usage: .countdown YYYY-MM-DD (e.g. .countdown 2027-01-01)_");
  }
  const diff = target.getTime() - Date.now();
  if (diff <= 0) return message.reply(`📅 *${raw}* has already passed!`);
  const days = Math.floor(diff / 86400000);
  const hours = Math.floor((diff % 86400000) / 3600000);
  const mins = Math.floor((diff % 3600000) / 60000);
  return message.reply(`⏳ *Countdown to ${raw}:*\n*${days}d ${hours}h ${mins}m* remaining`);
});

const todoLists = new Map();

System({
  pattern: "todo",
  fromMe: isPrivate,
  type: "tools",
  desc: "Manage a quick todo list (.todo add/list/done/clear)",
}, async (message, match) => {
  const chat = message.chat || message.jid;
  const raw = (match || "").trim();
  const [sub, ...rest] = raw.split(/\s+/);
  const action = (sub || "list").toLowerCase();
  const arg = rest.join(" ").trim();
  const list = todoLists.get(chat) || [];

  if (action === "add") {
    if (!arg) return message.reply("_Usage: .todo add Buy milk_");
    list.push(arg);
    todoLists.set(chat, list);
    return message.reply(`✅ Added todo *#${list.length}*: ${arg}`);
  }
  if (action === "done" || action === "del" || action === "remove") {
    const idx = parseInt(arg, 10) - 1;
    if (!Number.isFinite(idx) || idx < 0 || idx >= list.length) {
      return message.reply("_Usage: .todo done <number>_");
    }
    const [removed] = list.splice(idx, 1);
    todoLists.set(chat, list);
    return message.reply(`☑️ Completed: ~${removed}~`);
  }
  if (action === "clear") {
    todoLists.delete(chat);
    return message.reply("🗑️ *Todo list cleared.*");
  }
  if (!list.length) return message.reply("📝 *Your todo list is empty.*\n_Add one with `.todo add <task>`_");
  return message.reply(`📝 *TODO LIST*\n\n${list.map((t, i) => `*${i + 1}.* ${t}`).join("\n")}`);
});

System({
  pattern: "emojify",
  fromMe: isPrivate,
  type: "tools",
  desc: "Convert text into regional emoji letters",
}, async (message, match) => {
  const text = (match || message.reply_message?.text || "").trim().toLowerCase();
  if (!text) return message.reply("_Usage: .emojify hello_");
  const digits = { "0":"0️⃣","1":"1️⃣","2":"2️⃣","3":"3️⃣","4":"4️⃣","5":"5️⃣","6":"6️⃣","7":"7️⃣","8":"8️⃣","9":"9️⃣" };
  const out = [...text].map((ch) => {
    if (ch >= "a" && ch <= "z") return String.fromCodePoint(0x1f1e6 + ch.charCodeAt(0) - 97);
    if (digits[ch]) return digits[ch];
    if (ch === " ") return "   ";
    return ch;
  }).join(" ");
  return message.reply(out);
});

System({
  pattern: "palindrome",
  fromMe: isPrivate,
  type: "tools",
  desc: "Check if text is a palindrome",
}, async (message, match) => {
  const raw = (match || "").trim();
  if (!raw) return message.reply("_Usage: .palindrome racecar_");
  const clean = raw.toLowerCase().replace(/[^a-z0-9]/g, "");
  const isPal = clean.length > 0 && clean === [...clean].reverse().join("");
  return message.reply(`🪞 *"${raw}"* is ${isPal ? "*a palindrome!* ✅" : "*not a palindrome.* ❌"}`);
});

System({
  pattern: "anagram",
  fromMe: isPrivate,
  type: "tools",
  desc: "Check if two words/phrases are anagrams (.anagram listen | silent)",
}, async (message, match) => {
  const [a = "", b = ""] = (match || "").split("|").map((s) => s.trim());
  if (!a || !b) return message.reply("_Usage: .anagram listen | silent_");
  const norm = (s) => [...s.toLowerCase().replace(/[^a-z0-9]/g, "")].sort().join("");
  const ok = norm(a) === norm(b);
  return message.reply(`🔤 *"${a}"* & *"${b}"* are ${ok ? "*anagrams!* ✅" : "*not anagrams.* ❌"}`);
});

const CITY_ZONES = {
  london: "Europe/London", paris: "Europe/Paris", berlin: "Europe/Berlin",
  newyork: "America/New_York", nyc: "America/New_York", la: "America/Los_Angeles",
  tokyo: "Asia/Tokyo", seoul: "Asia/Seoul", dubai: "Asia/Dubai",
  sydney: "Australia/Sydney", toronto: "America/Toronto", utc: "UTC"
};

System({
  pattern: "time",
  fromMe: isPrivate,
  type: "tools",
  desc: "Get current time in a city or timezone (.time Tokyo)",
}, async (message, match) => {
  const raw = (match || "").trim();
  if (!raw) return message.reply("_Usage: .time Tokyo or .time America/New_York_");
  const tz = CITY_ZONES[raw.toLowerCase().replace(/\s+/g, "")] || raw;
  try {
    const formatted = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      weekday: "short", year: "numeric", month: "short", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: true,
    }).format(new Date());
    return message.reply(`🕒 *Time in ${tz}:*\n${formatted}`);
  } catch (_) {
    return message.reply(`_Invalid city/timezone "${raw}". Try \`Tokyo\`, \`London\`, \`America/New_York\`, or \`UTC\`._`);
  }
});

function caesarShift(str, shift) {
  return [...str].map((ch) => {
    const code = ch.charCodeAt(0);
    if (code >= 65 && code <= 90) return String.fromCharCode(((code - 65 + shift) % 26 + 26) % 26 + 65);
    if (code >= 97 && code <= 122) return String.fromCharCode(((code - 97 + shift) % 26 + 26) % 26 + 97);
    return ch;
  }).join("");
}

System({
  pattern: "rot13",
  fromMe: isPrivate,
  type: "tools",
  desc: "Encode/decode text with ROT13",
}, async (message, match) => {
  const text = (match || message.reply_message?.text || "").trim();
  if (!text) return message.reply("_Usage: .rot13 Hello World_");
  return message.reply(caesarShift(text, 13));
});

System({
  pattern: "caesar",
  fromMe: isPrivate,
  type: "tools",
  desc: "Shift text with Caesar cipher (.caesar 3 Hello)",
}, async (message, match) => {
  const parts = (match || "").trim().split(/\s+/);
  const shift = parseInt(parts[0], 10);
  const text = parts.slice(1).join(" ") || message.reply_message?.text || "";
  if (!Number.isFinite(shift) || !text) return message.reply("_Usage: .caesar 3 Hello World_");
  return message.reply(caesarShift(text, shift));
});

const FLIP_MAP = {
  a:"ɐ",b:"q",c:"ɔ",d:"p",e:"ǝ",f:"ɟ",g:"ƃ",h:"ɥ",i:"ᴉ",j:"ɾ",k:"ʞ",l:"l",m:"ɯ",
  n:"u",o:"o",p:"d",q:"b",r:"ɹ",s:"s",t:"ʇ",u:"n",v:"ʌ",w:"ʍ",x:"x",y:"ʎ",z:"z",
  A:"∀",B:"𐐒",C:"Ɔ",D:"ᗡ",E:"Ǝ",F:"Ⅎ",G:"פ",H:"H",I:"I",J:"ſ",K:"ʞ",L:"˥",M:"W",
  N:"N",O:"O",P:"Ԁ",Q:"Q",R:"ᴚ",S:"S",T:"┴",U:"∩",V:"Λ",W:"M",X:"X",Y:"⅄",Z:"Z",
  "1":"Ɩ","2":"ᄅ","3":"Ɛ","4":"ㄣ","5":"ϛ","6":"9","7":"ㄥ","8":"8","9":"6","0":"0",
  ".":"˙",",":"'","?":"¿","!":"¡","(":")",")":"(","[":"]","]":"[","{":"}","}":"{"
};

System({
  pattern: "flip",
  fromMe: isPrivate,
  type: "tools",
  desc: "Flip text upside down",
}, async (message, match) => {
  const text = (match || message.reply_message?.text || "").trim();
  if (!text) return message.reply("_Usage: .flip Hello Pivi_");
  return message.reply([...text].reverse().map((c) => FLIP_MAP[c] || c).join(""));
});

System({
  pattern: "slug",
  fromMe: isPrivate,
  type: "tools",
  desc: "Convert text to a URL-friendly slug",
}, async (message, match) => {
  const text = (match || message.reply_message?.text || "").trim();
  if (!text) return message.reply("_Usage: .slug Hello World 2026!_");
  const slug = text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return message.reply(`\`${slug}\``);
});

System({
  pattern: "lorem",
  fromMe: isPrivate,
  type: "tools",
  desc: "Generate Lorem Ipsum placeholder text (.lorem [words])",
}, async (message, match) => {
  const count = Math.min(200, Math.max(5, parseInt(match, 10) || 30));
  const words = "lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua ut enim ad minim veniam quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat".split(" ");
  const out = Array.from({ length: count }, (_, i) => words[i % words.length]).join(" ");
  return message.reply(out.charAt(0).toUpperCase() + out.slice(1) + ".");
});
