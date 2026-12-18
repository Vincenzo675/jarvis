/*------------------------------------------------------------------------------------------------------------------------------------------------------


Copyright (C) 2023 Vince.
Licensed under the  GPL-3.0 License;
you may not use this file except in compliance with the License.
Pivi - Vince


------------------------------------------------------------------------------------------------------------------------------------------------------*/

const crypto = require("crypto");
const sharp = require("sharp");
const axios = require("axios");
const { System, isPrivate } = require("../lib/");

const FALLBACK_JOKES = [
  { setup: "Why do programmers prefer dark mode?", punchline: "Because light attracts bugs." },
  { setup: "Why did the developer go broke?", punchline: "Because he used up all his cache." },
  { setup: "How many programmers does it take to change a light bulb?", punchline: "None, that's a hardware problem." },
];

const FALLBACK_ADVICE = [
  "Take a break before you burn out — fresh eyes solve bugs faster.",
  "Always keep a backup of things you care about.",
  "Don't compare your chapter 1 to someone else's chapter 20.",
];

System({
  pattern: "(tr|translate)",
  fromMe: isPrivate,
  type: "tools",
  desc: "Translate text (.tr en Hola or reply with .tr es)",
}, async (message, match) => {
  const parts = (match || "").trim().split(/\s+/);
  const lang = /^[a-z]{2}(-[A-Za-z]{2,4})?$/.test(parts[0] || "") ? parts.shift() : "en";
  const text = (parts.join(" ") || message.reply_message?.text || "").trim();
  if (!text) return message.reply("_Usage: .tr en Hola mundo (or reply to a message with .tr es)_");
  try {
    const { data } = await axios.get("https://translate.googleapis.com/translate_a/single", {
      params: { client: "gtx", sl: "auto", tl: lang, dt: "t", q: text },
      timeout: 8000,
    });
    const translated = (data?.[0] || []).map((seg) => seg?.[0] || "").join("");
    if (!translated) return message.reply("_Translation failed._");
    return message.reply(`🌐 *Translated (${data?.[2] || "auto"} → ${lang}):*\n\n${translated}`);
  } catch (_) {
    return message.reply("_Translation service unavailable right now._");
  }
});

System({
  pattern: "wiki",
  fromMe: isPrivate,
  type: "search",
  desc: "Search Wikipedia summary",
}, async (message, match) => {
  const query = (match || message.reply_message?.text || "").trim();
  if (!query) return message.reply("_Usage: .wiki Alan Turing_");
  try {
    const { data } = await axios.get(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(query)}`, {
      headers: { "User-Agent": "PiviBot/1.0" },
      timeout: 8000,
    });
    if (!data?.extract) return message.reply(`_No Wikipedia article found for "${query}"._`);
    const caption = `📚 *${data.title}*\n\n${data.extract}\n\n🔗 ${data.content_urls?.desktop?.page || ""}`;
    if (data.thumbnail?.source) {
      return message.sendFromUrl(data.thumbnail.source, { caption });
    }
    return message.reply(caption);
  } catch (_) {
    return message.reply(`_No Wikipedia article found for "${query}"._`);
  }
});

System({
  pattern: "lyrics",
  fromMe: isPrivate,
  type: "search",
  desc: "Search song lyrics (.lyrics song name)",
}, async (message, match) => {
  const query = (match || message.reply_message?.text || "").trim();
  if (!query) return message.reply("_Usage: .lyrics Blinding Lights_");
  try {
    const { data } = await axios.get("https://lrclib.net/api/search", {
      params: { q: query },
      timeout: 8000,
    });
    const song = (data || []).find((s) => s.plainLyrics);
    if (!song) return message.reply(`_No lyrics found for "${query}"._`);
    const lyrics = song.plainLyrics.length > 3200
      ? song.plainLyrics.slice(0, 3200) + "\n\n..._(truncated)_"
      : song.plainLyrics;
    return message.reply(`🎵 *${song.trackName}* — _${song.artistName}_\n\n${lyrics}`);
  } catch (_) {
    return message.reply(`_Could not fetch lyrics for "${query}"._`);
  }
});

System({
  pattern: "joke",
  fromMe: isPrivate,
  type: "misc",
  desc: "Get a random English joke",
}, async (message) => {
  try {
    const { data } = await axios.get("https://official-joke-api.appspot.com/random_joke", { timeout: 5000 });
    if (data?.setup) return message.reply(`😂 *${data.setup}*\n\n_${data.punchline}_`);
  } catch (_) {}
  const j = FALLBACK_JOKES[Math.floor(Math.random() * FALLBACK_JOKES.length)];
  return message.reply(`😂 *${j.setup}*\n\n_${j.punchline}_`);
});

System({
  pattern: "advice",
  fromMe: isPrivate,
  type: "misc",
  desc: "Get random life advice",
}, async (message) => {
  try {
    const { data } = await axios.get("https://api.adviceslip.com/advice", { timeout: 5000 });
    if (data?.slip?.advice) return message.reply(`💡 *Advice:*\n_${data.slip.advice}_`);
  } catch (_) {}
  return message.reply(`💡 *Advice:*\n_${FALLBACK_ADVICE[Math.floor(Math.random() * FALLBACK_ADVICE.length)]}_`);
});

System({
  pattern: "bible",
  fromMe: isPrivate,
  type: "search",
  desc: "Look up a Bible verse (.bible John 3:16)",
}, async (message, match) => {
  const ref = (match || "").trim();
  if (!ref) return message.reply("_Usage: .bible John 3:16_");
  try {
    const { data } = await axios.get(`https://bible-api.com/${encodeURIComponent(ref)}`, { timeout: 8000 });
    if (!data?.text) return message.reply(`_Verse "${ref}" not found._`);
    return message.reply(`📖 *${data.reference}* (${data.translation_name || "WEB"})\n\n${data.text.trim()}`);
  } catch (_) {
    return message.reply(`_Verse "${ref}" not found._`);
  }
});

System({
  pattern: "apod",
  fromMe: isPrivate,
  type: "search",
  desc: "Get NASA Astronomy Picture of the Day",
}, async (message) => {
  try {
    const { data } = await axios.get("https://api.nasa.gov/planetary/apod?api_key=DEMO_KEY", { timeout: 8000 });
    const cap = `🌌 *${data.title}* (${data.date})\n\n${(data.explanation || "").slice(0, 800)}`;
    if (data.media_type === "image" && data.url) {
      return message.sendFromUrl(data.url, { caption: cap });
    }
    return message.reply(`${cap}\n\n🔗 ${data.url || ""}`);
  } catch (_) {
    return message.reply("_Could not fetch NASA APOD right now._");
  }
});

System({
  pattern: "catfact",
  fromMe: isPrivate,
  type: "misc",
  desc: "Get a random cat fact",
}, async (message) => {
  try {
    const { data } = await axios.get("https://catfact.ninja/fact", { timeout: 6000 });
    return message.reply(`🐱 *Cat Fact:*\n${data.fact}`);
  } catch (_) {
    return message.reply("🐱 *Cat Fact:*\nCats spend about 70% of their lives sleeping.");
  }
});

System({
  pattern: "dog",
  fromMe: isPrivate,
  type: "misc",
  desc: "Get a random cute dog photo",
}, async (message) => {
  try {
    const { data } = await axios.get("https://dog.ceo/api/breeds/image/random", { timeout: 6000 });
    if (data?.message) return message.sendFromUrl(data.message, { caption: "🐶 *Woof!*" });
  } catch (_) {}
  return message.reply("_Could not fetch a dog photo right now._");
});

System({
  pattern: "tvshow",
  fromMe: isPrivate,
  type: "search",
  desc: "Search TV show details (.tvshow Breaking Bad)",
}, async (message, match) => {
  const query = (match || "").trim();
  if (!query) return message.reply("_Usage: .tvshow Breaking Bad_");
  try {
    const { data } = await axios.get("https://api.tvmaze.com/singlesearch/shows", { params: { q: query }, timeout: 8000 });
    const summary = (data.summary || "").replace(/<[^>]+>/g, "").trim();
    const cap =
      `📺 *${data.name}* (${(data.premiered || "").slice(0, 4)})\n\n` +
      `• *Rating:* ⭐ ${data.rating?.average || "N/A"}\n` +
      `• *Genres:* ${(data.genres || []).join(", ") || "N/A"}\n` +
      `• *Status:* ${data.status || "N/A"}\n\n${summary.slice(0, 700)}`;
    if (data.image?.medium) return message.sendFromUrl(data.image.medium, { caption: cap });
    return message.reply(cap);
  } catch (_) {
    return message.reply(`_TV show "${query}" not found._`);
  }
});

System({
  pattern: "urban",
  fromMe: isPrivate,
  type: "search",
  desc: "Look up slang on Urban Dictionary",
}, async (message, match) => {
  const term = (match || "").trim();
  if (!term) return message.reply("_Usage: .urban yeet_");
  try {
    const { data } = await axios.get("https://api.urbandictionary.com/v0/define", { params: { term }, timeout: 8000 });
    const top = data?.list?.[0];
    if (!top) return message.reply(`_No Urban Dictionary entry found for "${term}"._`);
    const def = (top.definition || "").replace(/[\[\]]/g, "");
    const ex = (top.example || "").replace(/[\[\]]/g, "");
    return message.reply(`📘 *${top.word}*\n\n${def}\n\n_Example: ${ex}_`);
  } catch (_) {
    return message.reply(`_No Urban Dictionary entry found for "${term}"._`);
  }
});

System({
  pattern: "uuid",
  fromMe: isPrivate,
  type: "tools",
  desc: "Generate a random UUID v4",
}, async (message) => message.reply(`🆔 \`${crypto.randomUUID()}\``));

System({
  pattern: "color",
  fromMe: isPrivate,
  type: "tools",
  desc: "Preview a hex color as an image (.color #3498db)",
}, async (message, match) => {
  const hex = (match || "").trim().replace(/^#/, "");
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) return message.reply("_Usage: .color #3498db_");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="240"><rect width="400" height="240" fill="#${hex}"/><text x="200" y="130" font-family="Arial, sans-serif" font-size="32" font-weight="bold" text-anchor="middle" fill="#ffffff" stroke="#000000" stroke-width="2" paint-order="stroke">#${hex.toUpperCase()}</text></svg>`;
  const buf = await sharp(Buffer.from(svg)).png().toBuffer();
  return message.send(buf, { caption: `🎨 *Color:* #${hex.toUpperCase()}` }, "image");
});

System({
  pattern: "age",
  fromMe: isPrivate,
  type: "misc",
  desc: "Predict age from a first name (.age Alex)",
}, async (message, match) => {
  const name = (match || "").trim().split(/\s+/)[0];
  if (!name) return message.reply("_Usage: .age Alex_");
  try {
    const { data } = await axios.get(`https://api.agify.io`, { params: { name }, timeout: 6000 });
    return message.reply(`🎂 Predicted age for *${data.name}*: *${data.age ?? "Unknown"}*`);
  } catch (_) {
    return message.reply("_Failed to predict age._");
  }
});

System({
  pattern: "gender",
  fromMe: isPrivate,
  type: "misc",
  desc: "Predict gender from a first name (.gender Taylor)",
}, async (message, match) => {
  const name = (match || "").trim().split(/\s+/)[0];
  if (!name) return message.reply("_Usage: .gender Taylor_");
  try {
    const { data } = await axios.get(`https://api.genderize.io`, { params: { name }, timeout: 6000 });
    const pct = data.probability ? `${Math.round(data.probability * 100)}%` : "N/A";
    return message.reply(`👤 *${data.name}* → *${data.gender || "Unknown"}* (${pct})`);
  } catch (_) {
    return message.reply("_Failed to predict gender._");
  }
});

System({
  pattern: "nation",
  fromMe: isPrivate,
  type: "misc",
  desc: "Predict nationality from a name (.nation Vince)",
}, async (message, match) => {
  const name = (match || "").trim().split(/\s+/)[0];
  if (!name) return message.reply("_Usage: .nation Vince_");
  try {
    const { data } = await axios.get(`https://api.nationalize.io`, { params: { name }, timeout: 6000 });
    const list = (data.country || []).slice(0, 3).map((c) => `• *${c.country_id}* (${Math.round(c.probability * 100)}%)`).join("\n");
    return message.reply(`🌍 *Top nationalities for ${data.name}:*\n${list || "Unknown"}`);
  } catch (_) {
    return message.reply("_Failed to predict nationality._");
  }
});

System({
  pattern: "readmore",
  fromMe: isPrivate,
  type: "tools",
  desc: "Create a WhatsApp Read More message (.readmore top | hidden)",
}, async (message, match) => {
  const [top = "", bottom = ""] = (match || "").split("|");
  if (!top.trim() || !bottom.trim()) return message.reply("_Usage: .readmore Visible text | Hidden text_");
  const gap = String.fromCharCode(8206).repeat(4001);
  return message.send(`${top.trim()}${gap}${bottom.trim()}`);
});

System({
  pattern: "(inspect|quoted)",
  fromMe: true,
  type: "tools",
  desc: "Inspect replied message metadata",
}, async (message) => {
  if (!message.quoted) return message.reply("_Reply to any message to inspect it._");
  const info = {
    id: message.reply_message?.id,
    type: message.reply_message?.type,
    sender: message.reply_message?.sender,
    fromMe: message.reply_message?.fromMe,
    text: message.reply_message?.text || message.reply_message?.caption || "",
  };
  return message.reply("```json\n" + JSON.stringify(info, null, 2) + "\n```");
});
