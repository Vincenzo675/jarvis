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

const FALLBACK_RIDDLES = [
  { riddle: "What has keys that open no locks?", answer: "A piano (or keyboard)." },
  { riddle: "What gets wetter as it dries?", answer: "A towel." },
  { riddle: "What has hands, but cannot clap?", answer: "A clock." },
];

const FALLBACK_ACTIVITIES = [
  "Learn 5 new keyboard shortcuts for your favorite editor.",
  "Take a 15-minute walk without looking at your phone.",
  "Cook a recipe you have never tried before.",
];

const ZODIAC_SIGNS = new Set([
  "aries", "taurus", "gemini", "cancer", "leo", "virgo",
  "libra", "scorpio", "sagittarius", "capricorn", "aquarius", "pisces",
]);

async function fetchJikanInfo(message, type, query, usage) {
  if (!query) return message.reply(usage);
  try {
    const { data } = await axios.get(`https://api.jikan.moe/v4/${type}`, {
      params: { q: query, limit: 1, sfw: true },
      timeout: 8000,
    });
    const item = data?.data?.[0];
    if (!item) return message.reply(`_No ${type} found for "${query}"._`);
    const title = item.title_english || item.title || query;
    const countLabel = type === "anime" ? `Episodes: *${item.episodes ?? "N/A"}*` : `Chapters: *${item.chapters ?? "N/A"}*`;
    const genres = (item.genres || []).map((g) => g.name).join(", ") || "N/A";
    const synopsis = (item.synopsis || "No synopsis available.").slice(0, 650);
    const caption =
      `🎌 *${title}* (${item.type || type.toUpperCase()})\n\n` +
      `• *Score:* ⭐ ${item.score ?? "N/A"}\n` +
      `• *${countLabel}*\n` +
      `• *Status:* ${item.status || "N/A"}\n` +
      `• *Genres:* ${genres}\n\n${synopsis}\n\n🔗 ${item.url || ""}`;
    const img = item.images?.jpg?.large_image_url || item.images?.jpg?.image_url;
    if (img) return message.sendFromUrl(img, { caption });
    return message.reply(caption);
  } catch (_) {
    return message.reply(`_Could not fetch ${type} info right now._`);
  }
}

System({
  pattern: "anime",
  fromMe: isPrivate,
  type: "search",
  desc: "Search anime details (.anime Naruto)",
}, async (message, match) => fetchJikanInfo(message, "anime", (match || "").trim(), "_Usage: .anime Attack on Titan_"));

System({
  pattern: "manga",
  fromMe: isPrivate,
  type: "search",
  desc: "Search manga details (.manga Berserk)",
}, async (message, match) => fetchJikanInfo(message, "manga", (match || "").trim(), "_Usage: .manga Berserk_"));

System({
  pattern: "(chara|character)",
  fromMe: isPrivate,
  type: "search",
  desc: "Search anime character (.chara Gojo)",
}, async (message, match) => {
  const query = (match || "").trim();
  if (!query) return message.reply("_Usage: .chara Gojo Satoru_");
  try {
    const { data } = await axios.get("https://api.jikan.moe/v4/characters", {
      params: { q: query, limit: 1 },
      timeout: 8000,
    });
    const c = data?.data?.[0];
    if (!c) return message.reply(`_No character found for "${query}"._`);
    const about = (c.about || "No bio available.").slice(0, 700);
    const caption = `✨ *${c.name}*${c.name_kanji ? ` (${c.name_kanji})` : ""}\n❤️ *Favorites:* ${c.favorites ?? 0}\n\n${about}\n\n🔗 ${c.url || ""}`;
    const img = c.images?.jpg?.image_url;
    if (img) return message.sendFromUrl(img, { caption });
    return message.reply(caption);
  } catch (_) {
    return message.reply("_Could not fetch character info right now._");
  }
});

System({
  pattern: "riddle",
  fromMe: isPrivate,
  type: "misc",
  desc: "Get a random riddle with answer",
}, async (message) => {
  try {
    const { data } = await axios.get("https://riddles-api.vercel.app/random", { timeout: 6000 });
    if (data?.riddle) return message.reply(`🧩 *Riddle:*\n${data.riddle}\n\n💡 *Answer:* ||${data.answer}||`);
  } catch (_) {}
  const r = FALLBACK_RIDDLES[Math.floor(Math.random() * FALLBACK_RIDDLES.length)];
  return message.reply(`🧩 *Riddle:*\n${r.riddle}\n\n💡 *Answer:* ||${r.answer}||`);
});

System({
  pattern: "bored",
  fromMe: isPrivate,
  type: "misc",
  desc: "Get a random activity suggestion when bored",
}, async (message) => {
  try {
    const { data } = await axios.get("https://bored-api.appbrewery.com/random", { timeout: 6000 });
    if (data?.activity) return message.reply(`🎯 *Activity:* ${data.activity}\n• *Type:* ${data.type || "general"}`);
  } catch (_) {}
  return message.reply(`🎯 *Activity:* ${FALLBACK_ACTIVITIES[Math.floor(Math.random() * FALLBACK_ACTIVITIES.length)]}`);
});

System({
  pattern: "horoscope",
  fromMe: isPrivate,
  type: "misc",
  desc: "Get today's horoscope (.horoscope leo)",
}, async (message, match) => {
  const sign = (match || "").trim().toLowerCase().split(/\s+/)[0];
  if (!ZODIAC_SIGNS.has(sign)) {
    return message.reply("_Usage: .horoscope <sign>_\n_Signs: aries, taurus, gemini, cancer, leo, virgo, libra, scorpio, sagittarius, capricorn, aquarius, pisces_");
  }
  try {
    const { data } = await axios.get("https://horoscope-app-api.vercel.app/api/v1/get-horoscope/daily", {
      params: { sign, day: "TODAY" },
      timeout: 8000,
    });
    const text = data?.data?.horoscope_data;
    if (!text) return message.reply("_Could not fetch horoscope right now._");
    return message.reply(`🔮 *${sign.toUpperCase()} — ${data?.data?.date || "Today"}*\n\n${text}`);
  } catch (_) {
    return message.reply("_Could not fetch horoscope right now._");
  }
});

System({
  pattern: "(ssweb|screenshot)",
  fromMe: isPrivate,
  type: "tools",
  desc: "Take a screenshot of a website (.ssweb https://example.com)",
}, async (message, match) => {
  let raw = (match || message.reply_message?.text || "").trim().split(/\s+/)[0];
  if (!raw) return message.reply("_Usage: .ssweb https://example.com_");
  if (!/^https?:\/\//i.test(raw)) raw = `https://${raw}`;
  try {
    const parsed = new URL(raw);
    if (!["http:", "https:"].includes(parsed.protocol)) {
      return message.reply("_Only http/https URLs are supported._");
    }
    const providers = [
      `https://image.thum.io/get/width/1280/crop/800/noanimate/${parsed.href}`,
      `https://s0.wp.com/mshots/v1/${encodeURIComponent(parsed.href)}?w=1280`,
    ];
    for (const url of providers) {
      try {
        const res = await axios.get(url, { responseType: "arraybuffer", timeout: 12000 });
        if (res.status === 200 && res.data && String(res.headers?.["content-type"] || "").startsWith("image/")) {
          return await message.send(Buffer.from(res.data), { caption: `🌐 *Screenshot:* ${parsed.href}` }, "image");
        }
      } catch (_) {}
    }
    try {
      const ml = await axios.get("https://api.microlink.io", {
        params: { url: parsed.href, screenshot: true, meta: false },
        timeout: 12000,
      });
      const shotUrl = ml.data?.data?.screenshot?.url;
      if (shotUrl) return await message.sendFromUrl(shotUrl, { caption: `🌐 *Screenshot:* ${parsed.href}` });
    } catch (_) {}
    return message.reply("_Could not capture screenshot right now._");
  } catch (_) {
    return message.reply("_Invalid URL._");
  }
});

System({
  pattern: "dns",
  fromMe: isPrivate,
  type: "tools",
  desc: "DNS record lookup (.dns example.com A/MX/TXT)",
}, async (message, match) => {
  const parts = (match || "").trim().split(/\s+/);
  const domain = (parts[0] || "").toLowerCase().replace(/^https?:\/\//, "").split("/")[0];
  const type = (parts[1] || "A").toUpperCase();
  if (!domain || !domain.includes(".")) return message.reply("_Usage: .dns example.com [A|AAAA|MX|TXT|NS|CNAME]_");
  try {
    const { data } = await axios.get("https://dns.google/resolve", {
      params: { name: domain, type },
      timeout: 6000,
    });
    const answers = (data?.Answer || []).slice(0, 10);
    if (!answers.length) return message.reply(`_No ${type} records found for ${domain}._`);
    const lines = answers.map((a) => `• \`${a.data}\` (TTL: ${a.TTL}s)`).join("\n");
    return message.reply(`🌐 *DNS ${type} — ${domain}*\n\n${lines}`);
  } catch (_) {
    return message.reply("_DNS lookup failed._");
  }
});

System({
  pattern: "headers",
  fromMe: isPrivate,
  type: "tools",
  desc: "Inspect HTTP response headers (.headers https://example.com)",
}, async (message, match) => {
  let raw = (match || "").trim().split(/\s+/)[0];
  if (!raw) return message.reply("_Usage: .headers https://example.com_");
  if (!/^https?:\/\//i.test(raw)) raw = `https://${raw}`;
  try {
    const parsed = new URL(raw);
    if (!["http:", "https:"].includes(parsed.protocol)) return message.reply("_Only http/https URLs are supported._");
    const res = await axios.head(parsed.href, { timeout: 7000, maxRedirects: 5, validateStatus: () => true });
    const lines = Object.entries(res.headers || {})
      .slice(0, 15)
      .map(([k, v]) => `• *${k}:* ${String(v).slice(0, 120)}`)
      .join("\n");
    return message.reply(`📡 *HTTP ${res.status} — ${parsed.hostname}*\n\n${lines || "_No headers returned._"}`);
  } catch (_) {
    return message.reply("_Could not fetch HTTP headers._");
  }
});

System({
  pattern: "(genpass|password)",
  fromMe: isPrivate,
  type: "tools",
  desc: "Generate a strong random password (.genpass 16)",
}, async (message, match) => {
  const n = Number((match || "").trim()) || 16;
  const len = Math.max(8, Math.min(64, n));
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*_-+=";
  let out = "";
  for (let i = 0; i < len; i++) {
    out += chars[crypto.randomInt(0, chars.length)];
  }
  return message.reply(`🔐 *Generated Password (${len} chars):*\n\`${out}\``);
});

System({
  pattern: "hex",
  fromMe: isPrivate,
  type: "tools",
  desc: "Encode or decode hex (.hex enc hello | .hex dec 68656c6c6f)",
}, async (message, match) => {
  const raw = (match || "").trim();
  const [mode = "", ...rest] = raw.split(/\s+/);
  const input = rest.join(" ") || (message.reply_message?.text || "");
  if (!raw || !input) return message.reply("_Usage: .hex enc hello  OR  .hex dec 68656c6c6f_");
  if (/^dec(ode)?$/i.test(mode)) {
    const clean = input.replace(/\s+/g, "");
    if (!/^[0-9a-fA-F]+$/.test(clean) || clean.length % 2 !== 0) {
      return message.reply("_Invalid hex string._");
    }
    return message.reply(`🔤 *Decoded:*\n${Buffer.from(clean, "hex").toString("utf8")}`);
  }
  const text = /^enc(ode)?$/i.test(mode) ? input : raw;
  return message.reply(`🔢 *Hex:*\n\`${Buffer.from(text, "utf8").toString("hex")}\``);
});

System({
  pattern: "book",
  fromMe: isPrivate,
  type: "search",
  desc: "Search books via OpenLibrary (.book Dune)",
}, async (message, match) => {
  const query = (match || "").trim();
  if (!query) return message.reply("_Usage: .book Dune_");
  try {
    const { data } = await axios.get("https://openlibrary.org/search.json", {
      params: { q: query, limit: 1 },
      timeout: 8000,
    });
    const b = data?.docs?.[0];
    if (!b) return message.reply(`_No book found for "${query}"._`);
    const authors = (b.author_name || []).slice(0, 3).join(", ") || "Unknown";
    const cap =
      `📚 *${b.title}*\n\n` +
      `• *Author:* ${authors}\n` +
      `• *First Published:* ${b.first_publish_year || "N/A"}\n` +
      `• *Editions:* ${b.edition_count || "N/A"}\n` +
      `🔗 https://openlibrary.org${b.key || ""}`;
    if (b.cover_i) {
      return message.sendFromUrl(`https://covers.openlibrary.org/b/id/${b.cover_i}-M.jpg`, { caption: cap });
    }
    return message.reply(cap);
  } catch (_) {
    return message.reply("_Book search failed._");
  }
});

System({
  pattern: "(itunes|songinfo)",
  fromMe: isPrivate,
  type: "search",
  desc: "Search song/track details on iTunes (.itunes Starboy)",
}, async (message, match) => {
  const query = (match || "").trim();
  if (!query) return message.reply("_Usage: .itunes Starboy_");
  try {
    const { data } = await axios.get("https://itunes.apple.com/search", {
      params: { term: query, media: "music", limit: 1 },
      timeout: 8000,
    });
    const t = data?.results?.[0];
    if (!t) return message.reply(`_No track found for "${query}"._`);
    const secs = t.trackTimeMillis ? Math.round(t.trackTimeMillis / 1000) : 0;
    const dur = secs ? `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}` : "N/A";
    const cap =
      `🎶 *${t.trackName}* — _${t.artistName}_\n\n` +
      `• *Album:* ${t.collectionName || "N/A"}\n` +
      `• *Genre:* ${t.primaryGenreName || "N/A"}\n` +
      `• *Duration:* ${dur}\n` +
      `• *Released:* ${(t.releaseDate || "").slice(0, 10) || "N/A"}\n` +
      `🔗 ${t.trackViewUrl || ""}`;
    const art = (t.artworkUrl100 || "").replace("100x100", "600x600");
    if (art) return message.sendFromUrl(art, { caption: cap });
    return message.reply(cap);
  } catch (_) {
    return message.reply("_iTunes search failed._");
  }
});

async function fetchDatamuse(message, paramKey, word, label, usage) {
  if (!word) return message.reply(usage);
  try {
    const { data } = await axios.get("https://api.datamuse.com/words", {
      params: { [paramKey]: word, max: 15 },
      timeout: 6000,
    });
    const list = (data || []).map((w) => w.word).filter(Boolean);
    if (!list.length) return message.reply(`_No ${label.toLowerCase()} found for "${word}"._`);
    return message.reply(`📝 *${label} for "${word}":*\n${list.join(", ")}`);
  } catch (_) {
    return message.reply("_Word lookup failed._");
  }
}

System({
  pattern: "synonym",
  fromMe: isPrivate,
  type: "search",
  desc: "Find synonyms for an English word (.synonym happy)",
}, async (message, match) => fetchDatamuse(message, "rel_syn", (match || "").trim().split(/\s+/)[0], "Synonyms", "_Usage: .synonym happy_"));

System({
  pattern: "rhyme",
  fromMe: isPrivate,
  type: "search",
  desc: "Find rhymes for an English word (.rhyme star)",
}, async (message, match) => fetchDatamuse(message, "rel_rhy", (match || "").trim().split(/\s+/)[0], "Rhymes", "_Usage: .rhyme star_"));

System({
  pattern: "holiday",
  fromMe: isPrivate,
  type: "search",
  desc: "Public holidays for a country (.holiday US 2026)",
}, async (message, match) => {
  const parts = (match || "").trim().split(/\s+/);
  const cc = (parts[0] || "").toUpperCase();
  const year = Number(parts[1]) || new Date().getFullYear();
  if (!/^[A-Z]{2}$/.test(cc)) return message.reply("_Usage: .holiday US [year]  (use 2-letter country code like US, IN, GB)_");
  try {
    const { data } = await axios.get(`https://date.nager.at/api/v3/PublicHolidays/${year}/${cc}`, { timeout: 8000 });
    if (!Array.isArray(data) || !data.length) return message.reply(`_No holidays found for ${cc} (${year})._`);
    const lines = data.slice(0, 20).map((h) => `• *${h.date}* — ${h.localName || h.name}`).join("\n");
    return message.reply(`📅 *Public Holidays — ${cc} (${year})*\n\n${lines}`);
  } catch (_) {
    return message.reply(`_Could not fetch holidays for ${cc} (${year})._`);
  }
});

System({
  pattern: "dadjoke",
  fromMe: isPrivate,
  type: "misc",
  desc: "Get a random dad joke",
}, async (message) => {
  try {
    const { data } = await axios.get("https://icanhazdadjoke.com/", {
      headers: { Accept: "application/json", "User-Agent": "PiviBot/1.0" },
      timeout: 6000,
    });
    if (data?.joke) return message.reply(`👨 *Dad Joke:*\n${data.joke}`);
  } catch (_) {}
  return message.reply("👨 *Dad Joke:*\nI used to hate facial hair, but then it grew on me.");
});

System({
  pattern: "(opentdb|quizq)",
  fromMe: isPrivate,
  type: "misc",
  desc: "Get a random OpenTDB trivia question with spoiler answer",
}, async (message) => {
  const decodeHtml = (s) => String(s || "")
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
  try {
    const { data } = await axios.get("https://opentdb.com/api.php?amount=1", { timeout: 6000 });
    const q = data?.results?.[0];
    if (!q) return message.reply("_Could not fetch trivia right now._");
    const opts = [...(q.incorrect_answers || []), q.correct_answer]
      .map(decodeHtml)
      .sort(() => Math.random() - 0.5);
    const list = opts.map((o, i) => `${i + 1}. ${o}`).join("\n");
    return message.reply(
      `🧠 *Trivia (${decodeHtml(q.category)} — ${q.difficulty})*\n\n` +
      `${decodeHtml(q.question)}\n\n${list}\n\n💡 *Answer:* ||${decodeHtml(q.correct_answer)}||`
    );
  } catch (_) {
    return message.reply("_Could not fetch trivia right now._");
  }
});

const HTTP_STATUS_MAP = {
  200: ["OK", "Request succeeded."],
  201: ["Created", "New resource created."],
  204: ["No Content", "Success with no response body."],
  301: ["Moved Permanently", "Resource permanently moved to a new URL."],
  302: ["Found", "Temporary redirect."],
  304: ["Not Modified", "Cached version is still valid."],
  400: ["Bad Request", "Server could not understand the request."],
  401: ["Unauthorized", "Authentication is required or failed."],
  403: ["Forbidden", "Client does not have access rights."],
  404: ["Not Found", "Requested resource could not be found."],
  405: ["Method Not Allowed", "HTTP method is not supported for this resource."],
  408: ["Request Timeout", "Server timed out waiting for the request."],
  409: ["Conflict", "Request conflicts with current state of the server."],
  413: ["Payload Too Large", "Request entity is larger than limits."],
  418: ["I'm a teapot", "The server refuses to brew coffee with a teapot."],
  429: ["Too Many Requests", "Rate limit exceeded."],
  500: ["Internal Server Error", "Server encountered an unexpected condition."],
  502: ["Bad Gateway", "Invalid response from upstream server."],
  503: ["Service Unavailable", "Server is temporarily overloaded or down."],
  504: ["Gateway Timeout", "Upstream server failed to respond in time."],
};

const FALLBACK_ANIME_QUOTES = [
  { quote: "Whatever you lose, you'll find it again. But what you throw away you'll never get back.", character: "Kenshin Himura", show: "Rurouni Kenshin" },
  { quote: "If you don't take risks, you can't create a future.", character: "Monkey D. Luffy", show: "One Piece" },
  { quote: "Hard work is worthless for those that don't believe in themselves.", character: "Naruto Uzumaki", show: "Naruto" },
];

System({
  pattern: "pypi",
  fromMe: isPrivate,
  type: "search",
  desc: "Look up a Python package on PyPI (.pypi requests)",
}, async (message, match) => {
  const pkg = (match || "").trim().split(/\s+/)[0];
  if (!pkg) return message.reply("_Usage: .pypi requests_");
  try {
    const { data } = await axios.get(`https://pypi.org/pypi/${encodeURIComponent(pkg)}/json`, { timeout: 7000 });
    const info = data?.info;
    if (!info) return message.reply(`_Package "${pkg}" not found on PyPI._`);
    return message.reply(
      `🐍 *${info.name}* \`v${info.version}\`\n\n` +
      `• *Summary:* ${info.summary || "N/A"}\n` +
      `• *Author:* ${info.author || info.maintainer || "N/A"}\n` +
      `• *License:* ${info.license || "N/A"}\n` +
      `• *Python:* ${info.requires_python || "Any"}\n` +
      `🔗 ${info.project_url || info.home_page || ""}`
    );
  } catch (_) {
    return message.reply(`_Package "${pkg}" not found on PyPI._`);
  }
});

System({
  pattern: "jwt",
  fromMe: isPrivate,
  type: "tools",
  desc: "Decode a JWT token header and payload (.jwt <token>)",
}, async (message, match) => {
  const token = (match || message.reply_message?.text || "").trim();
  const parts = token.split(".");
  if (parts.length < 2) return message.reply("_Usage: .jwt <header.payload.signature>_");
  try {
    const decodePart = (p) => JSON.parse(Buffer.from(p.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"));
    const header = decodePart(parts[0]);
    const payload = decodePart(parts[1]);
    return message.reply(
      `🔑 *JWT Decoded* _(signature not verified)_\n\n*Header:*\n\`\`\`json\n${JSON.stringify(header, null, 2)}\n\`\`\`\n\n*Payload:*\n\`\`\`json\n${JSON.stringify(payload, null, 2)}\n\`\`\``
    );
  } catch (_) {
    return message.reply("_Invalid JWT token._");
  }
});

System({
  pattern: "(jsonfmt|prettyjson)",
  fromMe: isPrivate,
  type: "tools",
  desc: "Validate and pretty-print JSON",
}, async (message, match) => {
  const raw = (match || message.reply_message?.text || "").trim();
  if (!raw) return message.reply('_Usage: .jsonfmt {"a":1,"b":2}_');
  try {
    const formatted = JSON.stringify(JSON.parse(raw), null, 2);
    return message.reply("```json\n" + formatted.slice(0, 3500) + "\n```");
  } catch (e) {
    return message.reply(`❌ *Invalid JSON:* ${e.message}`);
  }
});

System({
  pattern: "httpcode",
  fromMe: isPrivate,
  type: "tools",
  desc: "Look up an HTTP status code (.httpcode 404)",
}, async (message, match) => {
  const code = Number((match || "").trim());
  const entry = HTTP_STATUS_MAP[code];
  if (!entry) return message.reply("_Usage: .httpcode 404 (common codes: 200, 201, 301, 400, 401, 403, 404, 429, 500, 502, 503)_");
  return message.reply(`📡 *HTTP ${code} — ${entry[0]}*\n${entry[1]}`);
});

System({
  pattern: "leet",
  fromMe: isPrivate,
  type: "tools",
  desc: "Convert text to 1337speak (.leet hello world)",
}, async (message, match) => {
  const text = (match || message.reply_message?.text || "").trim();
  if (!text) return message.reply("_Usage: .leet hello world_");
  const map = { a: "4", e: "3", i: "1", o: "0", s: "5", t: "7", b: "8", g: "9" };
  return message.reply(text.replace(/[aeiostbg]/gi, (ch) => map[ch.toLowerCase()] || ch));
});

System({
  pattern: "clap",
  fromMe: isPrivate,
  type: "tools",
  desc: "Add clap emojis between words (.clap wake up)",
}, async (message, match) => {
  const text = (match || message.reply_message?.text || "").trim();
  if (!text) return message.reply("_Usage: .clap good job_");
  return message.reply(text.split(/\s+/).join(" 👏 "));
});

System({
  pattern: "(charcodes|charcode)",
  fromMe: isPrivate,
  type: "tools",
  desc: "Show character codes for text (.charcodes ABC)",
}, async (message, match) => {
  const text = (match || message.reply_message?.text || "").trim();
  if (!text) return message.reply("_Usage: .ascii Hello_");
  const codes = [...text.slice(0, 64)].map((ch) => `${ch}:${ch.charCodeAt(0)}`).join("  ");
  return message.reply(`💻 *Char Codes:*\n${codes}`);
});

System({
  pattern: "bmi",
  fromMe: isPrivate,
  type: "tools",
  desc: "Calculate BMI (.bmi <weight_kg> <height_cm>)",
}, async (message, match) => {
  const [wStr, hStr] = (match || "").trim().split(/\s+/);
  const w = Number(wStr);
  const h = Number(hStr);
  if (!w || !h || w <= 0 || h <= 0) return message.reply("_Usage: .bmi 70 175  (weight in kg, height in cm)_");
  const hm = h > 3 ? h / 100 : h;
  const bmi = w / (hm * hm);
  const cat = bmi < 18.5 ? "Underweight" : bmi < 25 ? "Normal weight" : bmi < 30 ? "Overweight" : "Obese";
  return message.reply(`⚖️ *BMI:* ${bmi.toFixed(1)} — *${cat}*`);
});

System({
  pattern: "(aniquote|quoteanime)",
  fromMe: isPrivate,
  type: "misc",
  desc: "Get a random anime quote",
}, async (message) => {
  try {
    const { data } = await axios.get("https://yurippe.vercel.app/api/quotes?random=1", { timeout: 6000 });
    const q = Array.isArray(data) ? data[0] : data;
    if (q?.quote) return message.reply(`🎌 _"${q.quote}"_\n\n— *${q.character || "Unknown"}* (${q.show || "Anime"})`);
  } catch (_) {}
  const f = FALLBACK_ANIME_QUOTES[Math.floor(Math.random() * FALLBACK_ANIME_QUOTES.length)];
  return message.reply(`🎌 _"${f.quote}"_\n\n— *${f.character}* (${f.show})`);
});

System({
  pattern: "astronauts",
  fromMe: isPrivate,
  type: "search",
  desc: "See who is currently in space",
}, async (message) => {
  try {
    const { data } = await axios.get("http://api.open-notify.org/astros.json", { timeout: 6000 });
    const people = (data?.people || []).map((p) => `• *${p.name}* (${p.craft})`).join("\n");
    return message.reply(`🚀 *People Currently in Space (${data?.number || 0}):*\n\n${people || "None listed."}`);
  } catch (_) {
    return message.reply("_Could not fetch space crew info right now._");
  }
});

const NEWTON_OPS = new Set([
  "abs", "arccos", "arcsin", "arctan", "area", "cos",
  "derive", "factor", "integrate", "log", "simplify", "sin",
  "tan", "tangent", "zeroes",
]);

System({
  pattern: "newton",
  fromMe: isPrivate,
  type: "tools",
  desc: "Symbolic math via Newton API (.newton derive x^2+2x)",
}, async (message, match) => {
  const raw = (match || "").trim();
  const [op = "", ...rest] = raw.split(/[\s|]+/);
  const mode = op.toLowerCase();
  const expr = rest.join(" ").trim();
  if (!NEWTON_OPS.has(mode) || !expr) {
    return message.reply(
      `_Usage: .newton <op> <expr>_\n_Example: .newton derive x^2+2x_\n*Ops:* ${[...NEWTON_OPS].join(", ")}`
    );
  }
  try {
    const { data } = await axios.get(`https://newton.now.sh/api/v2/${mode}/${encodeURIComponent(expr)}`, { timeout: 8000 });
    return message.reply(`🧮 *Newton (${mode}):*\n\`${data.expression}\` → *${data.result}*`);
  } catch (_) {
    return message.reply("_Newton math lookup failed._");
  }
});

System({
  pattern: "steam",
  fromMe: isPrivate,
  type: "search",
  desc: "Search Steam Store game details (.steam Elden Ring)",
}, async (message, match) => {
  const query = (match || "").trim();
  if (!query) return message.reply("_Usage: .steam Elden Ring_");
  try {
    const { data: search } = await axios.get("https://store.steampowered.com/api/storesearch", {
      params: { term: query, l: "english", cc: "US" },
      timeout: 8000,
    });
    const first = search?.items?.[0];
    if (!first) return message.reply(`_No Steam game found for "${query}"._`);
    const { data: det } = await axios.get("https://store.steampowered.com/api/appdetails", {
      params: { appids: first.id, l: "english", cc: "US" },
      timeout: 8000,
    });
    const g = det?.[String(first.id)]?.data;
    if (!g) return message.reply(`_Could not load Steam details for "${first.name}"._`);
    const price = g.is_free ? "Free" : (g.price_overview?.final_formatted || "N/A");
    const plats = ["windows", "mac", "linux"].filter((p) => g.platforms?.[p]).map((p) => p[0].toUpperCase() + p.slice(1)).join(", ") || "N/A";
    const cap =
      `🎮 *${g.name}*\n\n` +
      `• *Price:* ${price}\n` +
      `• *Metascore:* ${g.metacritic?.score ?? "N/A"}\n` +
      `• *Platforms:* ${plats}\n` +
      `• *Release:* ${g.release_date?.date || "N/A"}\n` +
      `• *Developer:* ${(g.developers || []).join(", ") || "N/A"}\n\n` +
      `${(g.short_description || "").slice(0, 400)}\n\n🔗 https://store.steampowered.com/app/${g.steam_appid}`;
    if (g.header_image) return message.sendFromUrl(g.header_image, { caption: cap });
    return message.reply(cap);
  } catch (_) {
    return message.reply("_Steam Store search failed._");
  }
});

System({
  pattern: "deezer",
  fromMe: isPrivate,
  type: "search",
  desc: "Search tracks on Deezer (.deezer Blinding Lights)",
}, async (message, match) => {
  const query = (match || "").trim();
  if (!query) return message.reply("_Usage: .deezer Blinding Lights_");
  try {
    const { data } = await axios.get("https://api.deezer.com/2.0/search", {
      params: { q: query, limit: 5 },
      timeout: 8000,
    });
    const items = data?.data || [];
    if (!items.length) return message.reply(`_No Deezer results for "${query}"._`);
    const lines = items.map((t, i) => {
      const m = Math.floor((t.duration || 0) / 60);
      const s = String((t.duration || 0) % 60).padStart(2, "0");
      return `*${i + 1}.* ${t.title} — _${t.artist?.name || "Unknown"}_ (${m}:${s})\n🔗 ${t.link}`;
    }).join("\n\n");
    return message.reply(`🎵 *Deezer Search: ${query}*\n\n${lines}`);
  } catch (_) {
    return message.reply("_Deezer search failed._");
  }
});

System({
  pattern: "(gutendex|gutenberg)",
  fromMe: isPrivate,
  type: "search",
  desc: "Search free Project Gutenberg ebooks (.gutenberg Dracula)",
}, async (message, match) => {
  const query = (match || "").trim();
  if (!query) return message.reply("_Usage: .gutenberg Dracula_");
  try {
    const { data } = await axios.get("https://gutendex.com/books/", {
      params: { search: query },
      timeout: 8000,
    });
    const b = data?.results?.[0];
    if (!b) return message.reply(`_No Gutenberg book found for "${query}"._`);
    const authors = (b.authors || []).map((a) => a.name).join(", ") || "Unknown";
    const subjects = (b.subjects || []).slice(0, 3).join(", ") || "N/A";
    const readUrl = b.formats?.["text/html"] || b.formats?.["application/epub+zip"] || `https://www.gutenberg.org/ebooks/${b.id}`;
    return message.reply(
      `📖 *${b.title}*\n\n` +
      `• *Author:* ${authors}\n` +
      `• *Downloads:* ${b.download_count ?? 0}\n` +
      `• *Subjects:* ${subjects}\n` +
      `🔗 ${readUrl}`
    );
  } catch (_) {
    return message.reply("_Project Gutenberg search failed._");
  }
});

System({
  pattern: "wiktionary",
  fromMe: isPrivate,
  type: "search",
  desc: "Look up a word on Wiktionary (.wiktionary serendipity)",
}, async (message, match) => {
  const word = (match || "").trim().split(/\s+/)[0];
  if (!word) return message.reply("_Usage: .wiktionary serendipity_");
  try {
    const { data } = await axios.get(`https://en.wiktionary.org/api/rest_v1/page/definition/${encodeURIComponent(word)}`, {
      headers: { "User-Agent": "PiviBot/1.0" },
      timeout: 8000,
    });
    const entries = data?.en || Object.values(data || {})[0];
    if (!Array.isArray(entries) || !entries.length) return message.reply(`_No Wiktionary entry for "${word}"._`);
    const out = entries.slice(0, 3).map((e) => {
      const defs = (e.definitions || []).slice(0, 2).map((d) => `  • ${d.definition.replace(/<[^>]+>/g, "")}`).join("\n");
      return `*${e.partOfSpeech}:*\n${defs}`;
    }).join("\n\n");
    return message.reply(`📘 *Wiktionary — ${word}*\n\n${out}`);
  } catch (_) {
    return message.reply(`_No Wiktionary entry for "${word}"._`);
  }
});

System({
  pattern: "wikiquote",
  fromMe: isPrivate,
  type: "search",
  desc: "Search Wikiquote pages (.wikiquote Albert Einstein)",
}, async (message, match) => {
  const query = (match || "").trim();
  if (!query) return message.reply("_Usage: .wikiquote Albert Einstein_");
  try {
    const { data } = await axios.get("https://en.wikiquote.org/w/api.php", {
      params: { action: "query", list: "search", srsearch: query, srlimit: 1, format: "json" },
      headers: { "User-Agent": "PiviBot/1.0" },
      timeout: 8000,
    });
    const hit = data?.query?.search?.[0];
    if (!hit) return message.reply(`_No Wikiquote page found for "${query}"._`);
    const { data: ext } = await axios.get("https://en.wikiquote.org/w/api.php", {
      params: { action: "query", prop: "extracts", explaintext: 1, exintro: 0, exchars: 1200, titles: hit.title, format: "json" },
      headers: { "User-Agent": "PiviBot/1.0" },
      timeout: 8000,
    });
    const page = Object.values(ext?.query?.pages || {})[0];
    const text = (page?.extract || "").trim().slice(0, 1100);
    return message.reply(`💬 *Wikiquote — ${hit.title}*\n\n${text || "_No extract available._"}\n\n🔗 https://en.wikiquote.org/wiki/${encodeURIComponent(hit.title.replace(/ /g, "_"))}`);
  } catch (_) {
    return message.reply("_Wikiquote lookup failed._");
  }
});

System({
  pattern: "yesno",
  fromMe: isPrivate,
  type: "misc",
  desc: "Ask a Yes/No/Maybe question (.yesno Should I sleep?)",
}, async (message, match) => {
  const q = (match || "").trim();
  const answers = ["✅ Yes!", "❌ No.", "🤔 Maybe...", "💯 Definitely yes!", "🙅 Probably not."];
  const pick = answers[Math.floor(Math.random() * answers.length)];
  return message.reply(q ? `❓ *Q:* ${q}\n🎱 *A:* ${pick}` : `🎱 ${pick}`);
});

System({
  pattern: "magicconch",
  fromMe: isPrivate,
  type: "misc",
  desc: "Ask the Magic Conch Shell (.magicconch Will I win?)",
}, async (message, match) => {
  const q = (match || "").trim();
  if (!q) return message.reply("_Ask the Magic Conch a question! Example: .magicconch Should I order pizza?_");
  const replies = [
    "Maybe someday.",
    "Nothing.",
    "Neither.",
    "Follow the seahorse.",
    "I don't think so.",
    "No.",
    "Yes.",
    "Try asking again.",
  ];
  const ans = replies[Math.floor(Math.random() * replies.length)];
  return message.reply(`🐚 *Magic Conch says:* "${ans}"`);
});

System({
  pattern: "how",
  fromMe: isPrivate,
  type: "misc",
  desc: "Fun percentage meter (.how cool Alex)",
}, async (message, match) => {
  const raw = (match || "").trim();
  const [trait = "", ...rest] = raw.split(/\s+/);
  if (!trait) return message.reply("_Usage: .how cool Alex_");
  const target = rest.join(" ") || "You";
  const pct = Math.floor(Math.random() * 101);
  return message.reply(`📊 *${target}* is *${pct}%* ${trait}!`);
});

System({
  pattern: "whenwill",
  fromMe: isPrivate,
  type: "misc",
  desc: "Predict when something will happen (.whenwill I be rich?)",
}, async (message, match) => {
  const q = (match || "").trim();
  if (!q) return message.reply("_Usage: .whenwill I finish my project?_");
  const n = Math.floor(Math.random() * 12) + 1;
  const units = ["minutes", "hours", "days", "weeks", "months", "years"];
  const unit = units[Math.floor(Math.random() * units.length)];
  return message.reply(`⏳ *${q}*\n→ In about *${n} ${unit}*!`);
});

System({
  pattern: "vowel",
  fromMe: isPrivate,
  type: "tools",
  desc: "Replace all vowels in text (.vowel i Hello world)",
}, async (message, match) => {
  const raw = (match || "").trim();
  const [v = "", ...rest] = raw.split(/\s+/);
  const text = rest.join(" ") || (message.reply_message?.text || "");
  if (!/^[aeiou]$/i.test(v) || !text) {
    return message.reply("_Usage: .vowel <a|e|i|o|u> <text>_");
  }
  const lower = v.toLowerCase();
  const upper = v.toUpperCase();
  const out = text.replace(/[aeiou]/g, lower).replace(/[AEIOU]/g, upper);
  return message.reply(out);
});

const ZODIAC_DATA = [
  { name: "Capricorn", symbol: "♑", element: "Earth", start: [12, 22], end: [1, 19] },
  { name: "Aquarius", symbol: "♒", element: "Air", start: [1, 20], end: [2, 18] },
  { name: "Pisces", symbol: "♓", element: "Water", start: [2, 19], end: [3, 20] },
  { name: "Aries", symbol: "♈", element: "Fire", start: [3, 21], end: [4, 19] },
  { name: "Taurus", symbol: "♉", element: "Earth", start: [4, 20], end: [5, 20] },
  { name: "Gemini", symbol: "♊", element: "Air", start: [5, 21], end: [6, 20] },
  { name: "Cancer", symbol: "♋", element: "Water", start: [6, 21], end: [7, 22] },
  { name: "Leo", symbol: "♌", element: "Fire", start: [7, 23], end: [8, 22] },
  { name: "Virgo", symbol: "♍", element: "Earth", start: [8, 23], end: [9, 22] },
  { name: "Libra", symbol: "♎", element: "Air", start: [9, 23], end: [10, 22] },
  { name: "Scorpio", symbol: "♏", element: "Water", start: [10, 23], end: [11, 21] },
  { name: "Sagittarius", symbol: "♐", element: "Fire", start: [11, 22], end: [12, 21] },
];

System({
  pattern: "zodiac",
  fromMe: isPrivate,
  type: "misc",
  desc: "Find zodiac sign from birth date (.zodiac 08-15)",
}, async (message, match) => {
  const m = (match || "").trim().match(/^(\d{1,2})[-/](\d{1,2})$/);
  if (!m) return message.reply("_Usage: .zodiac MM-DD (example: .zodiac 08-15)_");
  const month = Number(m[1]);
  const day = Number(m[2]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return message.reply("_Invalid month or day._");
  const sign = ZODIAC_DATA.find((z) => {
    const [sm, sd] = z.start;
    const [em, ed] = z.end;
    if (sm > em) return (month === sm && day >= sd) || (month === em && day <= ed);
    return (month === sm && day >= sd) || (month === em && day <= ed) || (month > sm && month < em);
  });
  if (!sign) return message.reply("_Could not determine zodiac sign._");
  return message.reply(`${sign.symbol} *${sign.name}*\n• *Element:* ${sign.element}\n• *Dates:* ${sign.start.join("/")} – ${sign.end.join("/")}`);
});

System({
  pattern: "wikihow",
  fromMe: isPrivate,
  type: "search",
  desc: "Search how-to guides on WikiHow (.wikihow tie a tie)",
}, async (message, match) => {
  const query = (match || "").trim();
  if (!query) return message.reply("_Usage: .wikihow tie a tie_");
  try {
    const { data } = await axios.get("https://www.wikihow.com/api.php", {
      params: { action: "query", list: "search", srsearch: query, srlimit: 5, format: "json" },
      headers: { "User-Agent": "PiviBot/1.0" },
      timeout: 8000,
    });
    const hits = data?.query?.search || [];
    if (!hits.length) return message.reply(`_No WikiHow guides found for "${query}"._`);
    const lines = hits.map((h, i) => `*${i + 1}.* How to ${h.title}\n🔗 https://www.wikihow.com/${encodeURIComponent(h.title.replace(/ /g, "-"))}`).join("\n\n");
    return message.reply(`📖 *WikiHow: ${query}*\n\n${lines}`);
  } catch (_) {
    return message.reply("_WikiHow search failed._");
  }
});

System({
  pattern: "paste",
  fromMe: isPrivate,
  type: "tools",
  desc: "Upload text to dpaste and get a shareable link",
}, async (message, match) => {
  const text = (match || message.reply_message?.text || "").trim();
  if (!text) return message.reply("_Usage: .paste <text> (or reply to a message)_");
  try {
    const body = new URLSearchParams({ content: text, syntax: "text", expiry_days: "7" });
    const { data } = await axios.post("https://dpaste.com/api/v2/", body.toString(), {
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      timeout: 8000,
    });
    return message.reply(`📋 *Paste created (7 days):*\n${String(data).trim()}`);
  } catch (_) {
    return message.reply("_Could not create paste right now._");
  }
});

System({
  pattern: "cmdcount",
  fromMe: isPrivate,
  type: "tools",
  desc: "Show total registered commands by category",
}, async (message) => {
  const sys = require("../lib/system");
  const cmds = (sys.commands || []).filter((c) => c.pattern && !c.dontAddCommandList);
  const counts = {};
  for (const c of cmds) {
    const t = (c.type || "misc").toLowerCase();
    counts[t] = (counts[t] || 0) + 1;
  }
  const lines = Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => `• *${k}:* ${v}`)
    .join("\n");
  return message.reply(`📊 *Total Commands:* *${cmds.length}*\n\n${lines}`);
});

System({
  pattern: "namegen",
  fromMe: isPrivate,
  type: "misc",
  desc: "Generate random character/fantasy names (.namegen 5)",
}, async (message, match) => {
  const count = Math.max(1, Math.min(10, Number((match || "").trim()) || 5));
  const first = ["Ael", "Kael", "Lyra", "Soren", "Vex", "Orin", "Zara", "Nyx", "Cael", "Mira", "Talia", "Dorian"];
  const last = ["thorn", "vale", "crest", "wind", "shade", "spark", "weaver", "brook", "flame", "stone"];
  const names = Array.from({ length: count }, () => {
    const f = first[Math.floor(Math.random() * first.length)];
    const l = last[Math.floor(Math.random() * last.length)];
    return `• ${f}${l}`;
  });
  return message.reply(`✨ *Generated Names:*\n${names.join("\n")}`);
});

System({
  pattern: "devto",
  fromMe: isPrivate,
  type: "search",
  desc: "Fetch top Dev.to articles (.devto javascript)",
}, async (message, match) => {
  const tag = (match || "").trim().toLowerCase().split(/\s+/)[0];
  try {
    const { data } = await axios.get("https://dev.to/api/articles", {
      params: { per_page: 5, ...(tag ? { tag } : {}) },
      timeout: 8000,
    });
    if (!Array.isArray(data) || !data.length) return message.reply(`_No Dev.to articles found${tag ? ` for #${tag}` : ""}._`);
    const lines = data.map((a, i) => `*${i + 1}.* ${a.title}\n👤 ${a.user?.name || "Unknown"} · ❤️ ${a.public_reactions_count || 0}\n🔗 ${a.url}`).join("\n\n");
    return message.reply(`💻 *Dev.to${tag ? ` (#${tag})` : ""}:*\n\n${lines}`);
  } catch (_) {
    return message.reply("_Could not fetch Dev.to articles._");
  }
});

System({
  pattern: "roman",
  fromMe: isPrivate,
  type: "tools",
  desc: "Convert integer <-> Roman numerals (.roman 2026 | .roman MMXXVI)",
}, async (message, match) => {
  const raw = (match || "").trim().toUpperCase();
  if (!raw) return message.reply("_Usage: .roman 2026  OR  .roman MMXXVI_");
  const table = [
    [1000, "M"], [900, "CM"], [500, "D"], [400, "CD"],
    [100, "C"], [90, "XC"], [50, "L"], [40, "XL"],
    [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"],
  ];
  if (/^\d+$/.test(raw)) {
    let n = Number(raw);
    if (n < 1 || n > 3999) return message.reply("_Number must be between 1 and 3999._");
    let out = "";
    for (const [val, sym] of table) {
      while (n >= val) { out += sym; n -= val; }
    }
    return message.reply(`🏛️ *${raw}* → *${out}*`);
  }
  if (/^[IVXLCDM]+$/.test(raw)) {
    const vals = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };
    let total = 0;
    for (let i = 0; i < raw.length; i++) {
      const cur = vals[raw[i]];
      const next = vals[raw[i + 1]] || 0;
      total += cur < next ? -cur : cur;
    }
    return message.reply(`🏛️ *${raw}* → *${total}*`);
  }
  return message.reply("_Enter a number (1-3999) or valid Roman numeral._");
});

System({
  pattern: "case",
  fromMe: isPrivate,
  type: "tools",
  desc: "Convert text case (.case title hello world)",
}, async (message, match) => {
  const raw = (match || "").trim();
  const [mode = "", ...rest] = raw.split(/\s+/);
  const text = (rest.join(" ") || message.reply_message?.text || "").trim();
  if (!mode || !text) return message.reply("_Usage: .case <upper|lower|title|camel|snake> <text>_");
  const m = mode.toLowerCase();
  if (m === "upper") return message.reply(text.toUpperCase());
  if (m === "lower") return message.reply(text.toLowerCase());
  if (m === "title") return message.reply(text.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()));
  if (m === "snake") return message.reply(text.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, ""));
  if (m === "camel") {
    const words = text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    return message.reply(words.map((w, i) => (i === 0 ? w : w[0].toUpperCase() + w.slice(1))).join(""));
  }
  return message.reply("_Modes: upper, lower, title, camel, snake_");
});

System({
  pattern: "affirm",
  fromMe: isPrivate,
  type: "misc",
  desc: "Get a positive daily affirmation",
}, async (message) => {
  try {
    const { data } = await axios.get("https://www.affirmations.dev/", { timeout: 5000 });
    if (data?.affirmation) return message.reply(`🌟 *Affirmation:*\n_${data.affirmation}_`);
  } catch (_) {}
  return message.reply("🌟 *Affirmation:*\n_You are capable of solving hard problems one step at a time._");
});

const tls = require("tls");

System({
  pattern: "(stackoverflow|so)",
  fromMe: isPrivate,
  type: "search",
  desc: "Search StackOverflow questions (.so async await error)",
}, async (message, match) => {
  const q = (match || "").trim();
  if (!q) return message.reply("_Usage: .so javascript promise all_");
  try {
    const { data } = await axios.get("https://api.stackexchange.com/2.3/search/advanced", {
      params: { order: "desc", sort: "relevance", q, site: "stackoverflow", pagesize: 5 },
      timeout: 8000,
    });
    const items = data?.items || [];
    if (!items.length) return message.reply(`_No StackOverflow results for "${q}"._`);
    const lines = items.map((it, i) => `*${i + 1}.* ${it.title}\n• Score: ${it.score} · Answers: ${it.answer_count} · ${it.is_answered ? "✅ Answered" : "❓ Open"}\n🔗 ${it.link}`).join("\n\n");
    return message.reply(`💻 *StackOverflow: ${q}*\n\n${lines}`);
  } catch (_) {
    return message.reply("_StackOverflow search failed._");
  }
});

System({
  pattern: "crates",
  fromMe: isPrivate,
  type: "search",
  desc: "Search Rust crates on crates.io (.crates serde)",
}, async (message, match) => {
  const q = (match || "").trim();
  if (!q) return message.reply("_Usage: .crates serde_");
  try {
    const { data } = await axios.get("https://crates.io/api/v1/crates", {
      params: { q, per_page: 5 },
      headers: { "User-Agent": "PiviBot/1.0" },
      timeout: 8000,
    });
    const list = data?.crates || [];
    if (!list.length) return message.reply(`_No Rust crates found for "${q}"._`);
    const lines = list.map((c, i) => `*${i + 1}.* *${c.name}* \`v${c.max_version}\` (⬇ ${c.downloads})\n${(c.description || "").trim().slice(0, 100)}\n🔗 https://crates.io/crates/${c.id}`).join("\n\n");
    return message.reply(`🦀 *crates.io: ${q}*\n\n${lines}`);
  } catch (_) {
    return message.reply("_crates.io search failed._");
  }
});

System({
  pattern: "docker",
  fromMe: isPrivate,
  type: "search",
  desc: "Search Docker Hub images (.docker nginx)",
}, async (message, match) => {
  const q = (match || "").trim();
  if (!q) return message.reply("_Usage: .docker nginx_");
  try {
    const { data } = await axios.get("https://hub.docker.com/v2/search/repositories/", {
      params: { query: q, page_size: 5 },
      timeout: 8000,
    });
    const list = data?.results || [];
    if (!list.length) return message.reply(`_No Docker images found for "${q}"._`);
    const lines = list.map((r, i) => `*${i + 1}.* *${r.repo_name}*${r.is_official ? " ✅" : ""}\n⭐ ${r.star_count || 0} · ⬇ ${r.pull_count || 0}\n${(r.short_description || "").slice(0, 100)}`).join("\n\n");
    return message.reply(`🐳 *Docker Hub: ${q}*\n\n${lines}`);
  } catch (_) {
    return message.reply("_Docker Hub search failed._");
  }
});

System({
  pattern: "ghrepo",
  fromMe: isPrivate,
  type: "search",
  desc: "Search GitHub repositories (.ghrepo baileys)",
}, async (message, match) => {
  const q = (match || "").trim();
  if (!q) return message.reply("_Usage: .ghrepo baileys_");
  try {
    const { data } = await axios.get("https://api.github.com/search/repositories", {
      params: { q, per_page: 5, sort: "stars" },
      headers: { "User-Agent": "PiviBot/1.0" },
      timeout: 8000,
    });
    const list = data?.items || [];
    if (!list.length) return message.reply(`_No GitHub repos found for "${q}"._`);
    const lines = list.map((r, i) => `*${i + 1}.* *${r.full_name}* (⭐ ${r.stargazers_count})\n${(r.description || "No description").slice(0, 100)}\n🔗 ${r.html_url}`).join("\n\n");
    return message.reply(`🐙 *GitHub Repos: ${q}*\n\n${lines}`);
  } catch (_) {
    return message.reply("_GitHub search failed._");
  }
});

System({
  pattern: "ghuser",
  fromMe: isPrivate,
  type: "search",
  desc: "Look up a GitHub user profile (.ghuser torvalds)",
}, async (message, match) => {
  const user = (match || "").trim().split(/\s+/)[0];
  if (!user) return message.reply("_Usage: .ghuser torvalds_");
  try {
    const { data: u } = await axios.get(`https://api.github.com/users/${encodeURIComponent(user)}`, {
      headers: { "User-Agent": "PiviBot/1.0" },
      timeout: 8000,
    });
    const cap =
      `🐙 *${u.name || u.login}* (@${u.login})\n\n` +
      `• *Bio:* ${u.bio || "N/A"}\n` +
      `• *Repos:* ${u.public_repos} · *Followers:* ${u.followers} · *Following:* ${u.following}\n` +
      `• *Location:* ${u.location || "N/A"}\n` +
      `🔗 ${u.html_url}`;
    if (u.avatar_url) return message.sendFromUrl(u.avatar_url, { caption: cap });
    return message.reply(cap);
  } catch (_) {
    return message.reply(`_GitHub user "${user}" not found._`);
  }
});

System({
  pattern: "meal",
  fromMe: isPrivate,
  type: "search",
  desc: "Search meal recipes on TheMealDB (.meal pasta)",
}, async (message, match) => {
  const q = (match || "").trim();
  if (!q) return message.reply("_Usage: .meal Arrabiata_");
  try {
    const { data } = await axios.get("https://www.themealdb.com/api/json/v1/1/search.php", { params: { s: q }, timeout: 8000 });
    const m = data?.meals?.[0];
    if (!m) return message.reply(`_No meal found for "${q}"._`);
    const cap =
      `🍽️ *${m.strMeal}* (${m.strCategory} · ${m.strArea})\n\n` +
      `${(m.strInstructions || "").slice(0, 900)}\n\n` +
      `${m.strYoutube ? `🎥 ${m.strYoutube}` : ""}`;
    if (m.strMealThumb) return message.sendFromUrl(m.strMealThumb, { caption: cap });
    return message.reply(cap);
  } catch (_) {
    return message.reply("_Meal search failed._");
  }
});

System({
  pattern: "cocktail",
  fromMe: isPrivate,
  type: "search",
  desc: "Search drink recipes on TheCocktailDB (.cocktail mojito)",
}, async (message, match) => {
  const q = (match || "").trim();
  if (!q) return message.reply("_Usage: .cocktail mojito_");
  try {
    const { data } = await axios.get("https://www.thecocktaildb.com/api/json/v1/1/search.php", { params: { s: q }, timeout: 8000 });
    const d = data?.drinks?.[0];
    if (!d) return message.reply(`_No drink found for "${q}"._`);
    const ing = [];
    for (let i = 1; i <= 15; i++) {
      if (d[`strIngredient${i}`]) ing.push(`${d[`strMeasure${i}`] || ""} ${d[`strIngredient${i}`]}`.trim());
    }
    const cap =
      `🍹 *${d.strDrink}* (${d.strAlcoholic} · ${d.strGlass})\n\n` +
      `• *Ingredients:* ${ing.join(", ")}\n\n` +
      `${(d.strInstructions || "").slice(0, 600)}`;
    if (d.strDrinkThumb) return message.sendFromUrl(d.strDrinkThumb, { caption: cap });
    return message.reply(cap);
  } catch (_) {
    return message.reply("_Drink search failed._");
  }
});

System({
  pattern: "actor",
  fromMe: isPrivate,
  type: "search",
  desc: "Search TV/film actors via TVMaze (.actor Bryan Cranston)",
}, async (message, match) => {
  const q = (match || "").trim();
  if (!q) return message.reply("_Usage: .actor Bryan Cranston_");
  try {
    const { data } = await axios.get("https://api.tvmaze.com/search/people", { params: { q }, timeout: 8000 });
    const p = data?.[0]?.person;
    if (!p) return message.reply(`_No actor found for "${q}"._`);
    const cap =
      `🎭 *${p.name}*\n\n` +
      `• *Country:* ${p.country?.name || "N/A"}\n` +
      `• *Birthday:* ${p.birthday || "N/A"}\n` +
      `• *Gender:* ${p.gender || "N/A"}\n` +
      `🔗 ${p.url || ""}`;
    if (p.image?.medium) return message.sendFromUrl(p.image.medium, { caption: cap });
    return message.reply(cap);
  } catch (_) {
    return message.reply("_Actor search failed._");
  }
});

System({
  pattern: "distance",
  fromMe: isPrivate,
  type: "tools",
  desc: "Calculate distance between two cities (.distance London | Paris)",
}, async (message, match) => {
  const [c1 = "", c2 = ""] = (match || "").split("|").map((s) => s.trim());
  if (!c1 || !c2) return message.reply("_Usage: .distance London | Paris_");
  try {
    const geo = async (city) => {
      const { data } = await axios.get("https://nominatim.openstreetmap.org/search", {
        params: { q: city, format: "json", limit: 1 },
        headers: { "User-Agent": "PiviBot/1.0" },
        timeout: 7000,
      });
      return data?.[0] ? { lat: Number(data[0].lat), lon: Number(data[0].lon), name: data[0].display_name.split(",")[0] } : null;
    };
    const [a, b] = await Promise.all([geo(c1), geo(c2)]);
    if (!a || !b) return message.reply("_Could not find one or both locations._");
    const rad = (d) => (d * Math.PI) / 180;
    const dLat = rad(b.lat - a.lat);
    const dLon = rad(b.lon - a.lon);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
    const km = 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
    const mi = km * 0.621371;
    return message.reply(`📏 *${a.name}* ↔ *${b.name}*\n• *${km.toFixed(1)} km* (${mi.toFixed(1)} miles)`);
  } catch (_) {
    return message.reply("_Distance lookup failed._");
  }
});

System({
  pattern: "kanye",
  fromMe: isPrivate,
  type: "misc",
  desc: "Get a random Kanye West quote",
}, async (message) => {
  try {
    const { data } = await axios.get("https://api.kanye.rest/", { timeout: 5000 });
    if (data?.quote) return message.reply(`🎤 _"${data.quote}"_\n— *Kanye West*`);
  } catch (_) {}
  return message.reply("🎤 _\"Everything I'm not made me everything I am.\"_\n— *Kanye West*");
});

System({
  pattern: "stoic",
  fromMe: isPrivate,
  type: "misc",
  desc: "Get a random Stoic philosophy quote",
}, async (message) => {
  try {
    const { data } = await axios.get("https://stoic-quotes.com/api/quote", { timeout: 5000 });
    if (data?.text) return message.reply(`🏛️ _"${data.text}"_\n— *${data.author || "Stoic"}*`);
  } catch (_) {}
  return message.reply("🏛️ _\"We suffer more often in imagination than in reality.\"_\n— *Seneca*");
});

System({
  pattern: "devquote",
  fromMe: isPrivate,
  type: "misc",
  desc: "Get a random programming quote",
}, async (message) => {
  const quotes = [
    ["Programs must be written for people to read, and only incidentally for machines to execute.", "Harold Abelson"],
    ["First, solve the problem. Then, write the code.", "John Johnson"],
    ["Simplicity is the soul of efficiency.", "Austin Freeman"],
    ["Make it work, make it right, make it fast.", "Kent Beck"],
    ["Code is like humor. When you have to explain it, it's bad.", "Cory House"],
  ];
  const [q, a] = quotes[Math.floor(Math.random() * quotes.length)];
  return message.reply(`💻 _"${q}"_\n— *${a}*`);
});

System({
  pattern: "mac",
  fromMe: isPrivate,
  type: "tools",
  desc: "Look up MAC address vendor (.mac 44:38:39:ff:ef:57)",
}, async (message, match) => {
  const mac = (match || "").trim().split(/\s+/)[0];
  if (!mac) return message.reply("_Usage: .mac 44:38:39:ff:ef:57_");
  try {
    const { data } = await axios.get(`https://api.macvendors.com/${encodeURIComponent(mac)}`, { timeout: 6000 });
    return message.reply(`🔌 *MAC:* \`${mac}\`\n• *Vendor:* ${data}`);
  } catch (_) {
    return message.reply(`_No vendor found for MAC "${mac}"._`);
  }
});

System({
  pattern: "ssl",
  fromMe: isPrivate,
  type: "tools",
  desc: "Check SSL/TLS certificate expiry (.ssl google.com)",
}, async (message, match) => {
  const host = (match || "").trim().toLowerCase().replace(/^https?:\/\//, "").split(/[/:]/)[0];
  if (!host || !host.includes(".")) return message.reply("_Usage: .ssl google.com_");
  try {
    const cert = await new Promise((resolve, reject) => {
      const sock = tls.connect({ host, port: 443, servername: host, timeout: 6000 }, () => {
        const c = sock.getPeerCertificate();
        sock.end();
        resolve(c);
      });
      sock.on("error", reject);
      sock.on("timeout", () => { sock.destroy(); reject(new Error("timeout")); });
    });
    if (!cert || !cert.valid_to) return message.reply(`_No SSL certificate found for ${host}._`);
    const days = Math.round((new Date(cert.valid_to) - Date.now()) / 86400000);
    return message.reply(
      `🔒 *SSL Certificate — ${host}*\n\n` +
      `• *Issuer:* ${cert.issuer?.O || cert.issuer?.CN || "Unknown"}\n` +
      `• *Valid From:* ${cert.valid_from}\n` +
      `• *Expires:* ${cert.valid_to} (*${days} days left*)`
    );
  } catch (_) {
    return message.reply(`_SSL check failed for ${host}._`);
  }
});

System({
  pattern: "subnet",
  fromMe: isPrivate,
  type: "tools",
  desc: "IPv4 CIDR subnet calculator (.subnet 192.168.1.0/24)",
}, async (message, match) => {
  const m = (match || "").trim().match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)\/(\d+)$/);
  if (!m) return message.reply("_Usage: .subnet 192.168.1.0/24_");
  const octs = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
  const prefix = Number(m[5]);
  if (octs.some((o) => o > 255) || prefix < 0 || prefix > 32) return message.reply("_Invalid CIDR notation._");
  const ipInt = ((octs[0] << 24) | (octs[1] << 16) | (octs[2] << 8) | octs[3]) >>> 0;
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  const net = (ipInt & mask) >>> 0;
  const bcast = (net | (~mask >>> 0)) >>> 0;
  const toIp = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join(".");
  const total = 2 ** (32 - prefix);
  const usable = prefix >= 31 ? total : Math.max(0, total - 2);
  return message.reply(
    `🌐 *Subnet ${match.trim()}*\n\n` +
    `• *Network:* ${toIp(net)}\n` +
    `• *Broadcast:* ${toIp(bcast)}\n` +
    `• *Netmask:* ${toIp(mask)}\n` +
    `• *Usable Hosts:* ${usable.toLocaleString()}`
  );
});

System({
  pattern: "chmod",
  fromMe: isPrivate,
  type: "tools",
  desc: "Convert Unix chmod permissions (.chmod 755 | .chmod rwxr-xr-x)",
}, async (message, match) => {
  const raw = (match || "").trim();
  if (/^[0-7]{3}$/.test(raw)) {
    const sym = [...raw].map((d) => {
      const n = Number(d);
      return (n & 4 ? "r" : "-") + (n & 2 ? "w" : "-") + (n & 1 ? "x" : "-");
    }).join("");
    return message.reply(`🔐 *${raw}* → \`${sym}\``);
  }
  if (/^[rwx-]{9}$/.test(raw)) {
    const oct = [0, 3, 6].map((i) => (raw[i] === "r" ? 4 : 0) + (raw[i + 1] === "w" ? 2 : 0) + (raw[i + 2] === "x" ? 1 : 0)).join("");
    return message.reply(`🔐 \`${raw}\` → *${oct}*`);
  }
  return message.reply("_Usage: .chmod 755  OR  .chmod rwxr-xr-x_");
});

System({
  pattern: "cron",
  fromMe: isPrivate,
  type: "tools",
  desc: "Explain a 5-field cron expression (.cron */5 * * * *)",
}, async (message, match) => {
  const parts = (match || "").trim().split(/\s+/);
  if (parts.length !== 5) return message.reply("_Usage: .cron <min> <hour> <dom> <month> <dow>  (e.g. .cron */5 * * * *)_");
  const labels = ["Minute (0-59)", "Hour (0-23)", "Day of Month (1-31)", "Month (1-12)", "Day of Week (0-6)"];
  const lines = parts.map((p, i) => `• *${labels[i]}:* \`${p === "*" ? "every" : p}\``).join("\n");
  return message.reply(`⏰ *Cron:* \`${parts.join(" ")}\`\n\n${lines}`);
});

System({
  pattern: "tarot",
  fromMe: isPrivate,
  type: "misc",
  desc: "Draw a random Tarot card",
}, async (message) => {
  const cards = [
    ["The Fool", "New beginnings, spontaneity, a leap of faith", "Recklessness, fear of the unknown"],
    ["The Magician", "Skill, willpower, manifestation", "Manipulation, untapped potential"],
    ["The High Priestess", "Intuition, mystery, inner wisdom", "Secrets, ignoring intuition"],
    ["The Empress", "Creativity, abundance, nurturing", "Creative block, dependence"],
    ["The Emperor", "Structure, authority, stability", "Rigidity, control issues"],
    ["The Lovers", "Harmony, choices, alignment", "Disharmony, indecision"],
    ["The Chariot", "Determination, victory, momentum", "Lack of direction, burnout"],
    ["Strength", "Courage, patience, inner strength", "Self-doubt, impatience"],
    ["The Hermit", "Reflection, solitude, guidance", "Isolation, withdrawal"],
    ["Wheel of Fortune", "Luck, cycles, turning point", "Resistance to change, bad timing"],
    ["The Star", "Hope, inspiration, renewal", "Discouragement, lost faith"],
    ["The Sun", "Joy, success, clarity", "Temporary setback, ego"],
  ];
  const [name, up, rev] = cards[Math.floor(Math.random() * cards.length)];
  const reversed = Math.random() < 0.35;
  return message.reply(
    `🔮 *Tarot Draw:* *${name}* (${reversed ? "Reversed" : "Upright"})\n` +
    `• *Meaning:* ${reversed ? rev : up}`
  );
});

System({
  pattern: "fortune",
  fromMe: isPrivate,
  type: "misc",
  desc: "Open a virtual fortune cookie",
}, async (message) => {
  const fortunes = [
    "A small change in routine will bring a surprisingly good result.",
    "Someone is grateful for something you did recently.",
    "Your next big idea is closer than you think.",
    "Patience today will save you hours tomorrow.",
    "An unexpected message will brighten your week.",
    "Trust your instincts on the decision you've been postponing.",
  ];
  const lucky = Array.from({ length: 6 }, () => Math.floor(Math.random() * 49) + 1).sort((a, b) => a - b);
  const msg = fortunes[Math.floor(Math.random() * fortunes.length)];
  return message.reply(`🥠 *Fortune Cookie:*\n_${msg}_\n\n🍀 *Lucky numbers:* ${lucky.join(", ")}`);
});

System({
  pattern: "genshin",
  fromMe: isPrivate,
  type: "search",
  desc: "Genshin Impact character info (.genshin hu-tao)",
}, async (message, match) => {
  const name = (match || "").trim().toLowerCase().replace(/\s+/g, "-");
  if (!name) return message.reply("_Usage: .genshin raiden-shogun  (or: hu-tao, zhongli, nahida)_");
  try {
    const { data: c } = await axios.get(`https://genshin.jmp.blue/characters/${encodeURIComponent(name)}`, { timeout: 8000 });
    return message.reply(
      `⚔️ *${c.name}* (${"⭐".repeat(c.rarity || 5)})\n\n` +
      `• *Vision:* ${c.vision || "N/A"}\n` +
      `• *Weapon:* ${c.weapon || "N/A"}\n` +
      `• *Nation:* ${c.nation || "N/A"}\n` +
      `• *Title:* ${c.title || "N/A"}\n` +
      `• *Constellation:* ${c.constellation || "N/A"}\n\n` +
      `${c.description || ""}`
    );
  } catch (_) {
    return message.reply(`_Genshin character "${name}" not found._`);
  }
});

System({
  pattern: "element",
  fromMe: isPrivate,
  type: "search",
  desc: "Periodic table element lookup (.element gold | .element 79 | .element Au)",
}, async (message, match) => {
  const q = (match || "").trim();
  if (!q) return message.reply("_Usage: .element gold  OR  .element 79  OR  .element Au_");
  try {
    const { data } = await axios.get(`https://api.popcat.xyz/periodic-table`, {
      params: { element: q },
      timeout: 7000,
    });
    if (!data?.name) return message.reply(`_Element "${q}" not found._`);
    return message.reply(
      `⚛️ *${data.name}* (${data.symbol}) — #${data.atomic_number}\n\n` +
      `• *Atomic Mass:* ${data.atomic_mass}\n` +
      `• *Period / Phase:* ${data.period} · ${data.phase || "N/A"}\n` +
      `• *Discovered By:* ${data.discovered_by || "Unknown"}\n\n` +
      `${(data.summary || "").slice(0, 500)}`
    );
  } catch (_) {
    return message.reply(`_Could not find element "${q}"._`);
  }
});

System({
  pattern: "nato",
  fromMe: isPrivate,
  type: "tools",
  desc: "Convert text to NATO phonetic alphabet (.nato SOS)",
}, async (message, match) => {
  const text = (match || message.reply_message?.text || "").trim().toUpperCase();
  if (!text) return message.reply("_Usage: .nato ALPHA_");
  const nato = {
    A: "Alpha", B: "Bravo", C: "Charlie", D: "Delta", E: "Echo", F: "Foxtrot",
    G: "Golf", H: "Hotel", I: "India", J: "Juliett", K: "Kilo", L: "Lima",
    M: "Mike", N: "November", O: "Oscar", P: "Papa", Q: "Quebec", R: "Romeo",
    S: "Sierra", T: "Tango", U: "Uniform", V: "Victor", W: "Whiskey", X: "X-ray",
    Y: "Yankee", Z: "Zulu",
    "0": "Zero", "1": "One", "2": "Two", "3": "Three", "4": "Four",
    "5": "Five", "6": "Six", "7": "Seven", "8": "Eight", "9": "Nine",
  };
  return message.reply([...text].map((c) => nato[c] || c).join(" "));
});

System({
  pattern: "braille",
  fromMe: isPrivate,
  type: "tools",
  desc: "Convert text to Unicode Braille (.braille hello)",
}, async (message, match) => {
  const text = (match || message.reply_message?.text || "").trim().toLowerCase();
  if (!text) return message.reply("_Usage: .braille hello_");
  const map = {
    a: "⠁", b: "⠃", c: "⠉", d: "⠙", e: "⠑", f: "⠋", g: "⠛", h: "⠓", i: "⠊", j: "⠚",
    k: "⠅", l: "⠇", m: "⠍", n: "⠝", o: "⠕", p: "⠏", q: "⠟", r: "⠗", s: "⠎", t: "⠞",
    u: "⠥", v: "⠧", w: "⠺", x: "⠭", y: "⠽", z: "⠵", " ": " ",
  };
  return message.reply([...text].map((c) => map[c] ?? c).join(""));
});

System({
  pattern: "tinytext",
  fromMe: isPrivate,
  type: "tools",
  desc: "Convert text to tiny superscript text (.tinytext hello)",
}, async (message, match) => {
  const text = (match || message.reply_message?.text || "").trim().toLowerCase();
  if (!text) return message.reply("_Usage: .tinytext hello world_");
  const src = "abcdefghijklmnopqrstuvwxyz0123456789";
  const dst = "ᵃᵇᶜᵈᵉᶠᵍʰⁱʲᵏˡᵐⁿᵒᵖᵠʳˢᵗᵘᵛʷˣʸᶻ⁰¹²³⁴⁵⁶⁷⁸⁹";
  return message.reply([...text].map((c) => {
    const i = src.indexOf(c);
    return i >= 0 ? dst[i] : c;
  }).join(""));
});

System({
  pattern: "uwu",
  fromMe: isPrivate,
  type: "misc",
  desc: "Uwuify text (.uwu hello world)",
}, async (message, match) => {
  const text = (match || message.reply_message?.text || "").trim();
  if (!text) return message.reply("_Usage: .uwu hello world_");
  const faces = ["UwU", "OwO", ">w<", "^w^"];
  const out = text
    .replace(/[rl]/g, "w")
    .replace(/[RL]/g, "W")
    .replace(/n([aeiou])/gi, "ny$1")
    .replace(/ove/gi, "uv");
  return message.reply(`${out} ${faces[Math.floor(Math.random() * faces.length)]}`);
});

System({
  pattern: "pirate",
  fromMe: isPrivate,
  type: "misc",
  desc: "Translate text into pirate speak (.pirate hello friend)",
}, async (message, match) => {
  const text = (match || message.reply_message?.text || "").trim();
  if (!text) return message.reply("_Usage: .pirate hello my friend_");
  const out = text
    .replace(/\bhello\b|\bhi\b/gi, "ahoy")
    .replace(/\bfriend\b|\bbuddy\b/gi, "matey")
    .replace(/\bmy\b/gi, "me")
    .replace(/\byou\b/gi, "ye")
    .replace(/\byour\b/gi, "yer")
    .replace(/\bis\b|\bare\b/gi, "be")
    .replace(/\bmoney\b/gi, "doubloons");
  return message.reply(`🏴‍☠️ ${out}, arr!`);
});

System({
  pattern: "kaomoji",
  fromMe: isPrivate,
  type: "misc",
  desc: "Get a random kaomoji text emoticon",
}, async (message) => {
  const list = [
    "¯\\_(ツ)_/¯", "(╯°□°）╯︵ ┻━┻", "┬─┬ノ( º _ ºノ)", "(づ｡◕‿‿◕｡)づ",
    "(ง •̀_•́)ง", "(ಥ﹏ಥ)", "(☞ﾟヮﾟ)☞", "(•_•) ( •_•)>⌐■-■ (⌐■_■)",
    "(ﾉ◕ヮ◕)ﾉ*:･ﾟ✧", "(っ˘ڡ˘ς)", "ಠ_ಠ", "(☞ ͡° ͜ʖ ͡°)☞",
  ];
  return message.reply(list[Math.floor(Math.random() * list.length)]);
});

System({
  pattern: "dnd",
  fromMe: isPrivate,
  type: "misc",
  desc: "Roll D&D dice (.dnd 2d20+5)",
}, async (message, match) => {
  const m = (match || "1d20").trim().match(/^(\d+)d(\d+)([+-]\d+)?$/i);
  if (!m) return message.reply("_Usage: .dnd 2d20+5 (max 20 dice, 1000 sides)_");
  const count = Math.min(20, Math.max(1, Number(m[1])));
  const sides = Math.min(1000, Math.max(2, Number(m[2])));
  const mod = Number(m[3] || 0);
  const rolls = Array.from({ length: count }, () => Math.floor(Math.random() * sides) + 1);
  const sum = rolls.reduce((a, b) => a + b, 0) + mod;
  return message.reply(`🎲 *${count}d${sides}${mod ? (mod > 0 ? `+${mod}` : mod) : ""}:* [${rolls.join(", ")}] → *${sum}*`);
});

System({
  pattern: "prime",
  fromMe: isPrivate,
  type: "tools",
  desc: "Check if a number is prime & factorize it (.prime 360)",
}, async (message, match) => {
  const n = Number((match || "").trim());
  if (!Number.isInteger(n) || n < 2 || n > 1e12) return message.reply("_Usage: .prime <integer between 2 and 1,000,000,000,000>_");
  let rem = n;
  const factors = [];
  for (let d = 2; d * d <= rem; d++) {
    while (rem % d === 0) {
      factors.push(d);
      rem /= d;
    }
  }
  if (rem > 1) factors.push(rem);
  const isPrime = factors.length === 1;
  return message.reply(`🔢 *${n}*: ${isPrime ? "✅ *Prime*" : `❌ *Composite*\n• *Factors:* ${factors.join(" × ")}`}`);
});

System({
  pattern: "fib",
  fromMe: isPrivate,
  type: "tools",
  desc: "Generate Fibonacci sequence (.fib 12)",
}, async (message, match) => {
  const n = Math.max(1, Math.min(50, Number((match || "").trim()) || 10));
  const seq = [0, 1];
  for (let i = 2; i < n; i++) seq.push(seq[i - 1] + seq[i - 2]);
  return message.reply(`🌀 *Fibonacci (${n}):*\n${seq.slice(0, n).join(", ")}`);
});

System({
  pattern: "percent",
  fromMe: isPrivate,
  type: "tools",
  desc: "Calculate percentage (.percent 45 200)",
}, async (message, match) => {
  const [a, b] = (match || "").trim().split(/\s+/).map(Number);
  if (isNaN(a) || isNaN(b) || b === 0) return message.reply("_Usage: .percent <part> <total>  (e.g. .percent 45 200)_");
  return message.reply(`📐 *${a}* is *${((a / b) * 100).toFixed(2)}%* of *${b}*`);
});

System({
  pattern: "tip",
  fromMe: isPrivate,
  type: "tools",
  desc: "Calculate tip & split bill (.tip 120 15 4)",
}, async (message, match) => {
  const [bill, pct = 15, people = 1] = (match || "").trim().split(/\s+/).map(Number);
  if (!bill || bill <= 0 || pct < 0 || people < 1) return message.reply("_Usage: .tip <bill> [tip_%] [people]  (e.g. .tip 120 15 4)_");
  const tipAmt = bill * (pct / 100);
  const total = bill + tipAmt;
  return message.reply(
    `🧾 *Bill Split*\n• *Bill:* ${bill.toFixed(2)}\n• *Tip (${pct}%):* ${tipAmt.toFixed(2)}\n• *Total:* ${total.toFixed(2)}\n• *Per Person (${people}):* *${(total / people).toFixed(2)}*`
  );
});

System({
  pattern: "rgb",
  fromMe: isPrivate,
  type: "tools",
  desc: "Convert RGB <-> Hex (.rgb 52 152 219 | .rgb #3498db)",
}, async (message, match) => {
  const raw = (match || "").trim();
  const hexM = raw.match(/^#?([0-9a-fA-F]{6})$/);
  if (hexM) {
    const h = hexM[1];
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    return message.reply(`🎨 \`#${h.toUpperCase()}\` → \`rgb(${r}, ${g}, ${b})\``);
  }
  const rgbM = raw.match(/^(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})$/);
  if (rgbM) {
    const [r, g, b] = [Number(rgbM[1]), Number(rgbM[2]), Number(rgbM[3])];
    if ([r, g, b].some((v) => v > 255)) return message.reply("_RGB values must be 0-255._");
    const hex = [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("").toUpperCase();
    return message.reply(`🎨 \`rgb(${r}, ${g}, ${b})\` → \`#${hex}\``);
  }
  return message.reply("_Usage: .rgb 52 152 219  OR  .rgb #3498db_");
});

System({
  pattern: "timezone",
  fromMe: isPrivate,
  type: "tools",
  desc: "Check current time in a timezone (.timezone America/New_York)",
}, async (message, match) => {
  const tz = (match || "UTC").trim();
  try {
    const now = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      dateStyle: "full",
      timeStyle: "medium",
    }).format(new Date());
    return message.reply(`🕒 *${tz}:*\n${now}`);
  } catch (_) {
    return message.reply("_Invalid IANA timezone. Examples: UTC, Asia/Kolkata, America/New_York, Europe/London, Asia/Tokyo_");
  }
});

System({
  pattern: "regex",
  fromMe: isPrivate,
  type: "tools",
  desc: "Test a regex pattern (.regex \\d+ | Order 42 and 99)",
}, async (message, match) => {
  const idx = (match || "").indexOf("|");
  if (idx === -1) return message.reply("_Usage: .regex <pattern> | <text>  (e.g. .regex \\d+ | Order 42 and 99)_");
  const pat = match.slice(0, idx).trim();
  const text = match.slice(idx + 1).trim();
  if (!pat || pat.length > 100) return message.reply("_Invalid or too-long pattern._");
  try {
    const re = new RegExp(pat, "g");
    const matches = [...text.matchAll(re)].slice(0, 20).map((m) => `\`${m[0]}\``);
    return message.reply(`🔎 *Regex:* \`/${pat}/g\`\n• *Matches (${matches.length}):* ${matches.length ? matches.join(", ") : "_none_"}`);
  } catch (e) {
    return message.reply(`_Regex error: ${e.message}_`);
  }
});

System({
  pattern: "diff",
  fromMe: isPrivate,
  type: "tools",
  desc: "Compare two strings (.diff hello world | hello there)",
}, async (message, match) => {
  const [a = "", b = ""] = (match || "").split("|").map((s) => s.trim());
  if (!a || !b) return message.reply("_Usage: .diff first text | second text_");
  if (a === b) return message.reply("✅ *Exact match!* Both texts are identical.");
  const wa = a.split(/\s+/);
  const wb = b.split(/\s+/);
  const onlyA = wa.filter((w) => !wb.includes(w));
  const onlyB = wb.filter((w) => !wa.includes(w));
  return message.reply(`📝 *Diff:*\n• *Removed:* ${onlyA.join(", ") || "_none_"}\n• *Added:* ${onlyB.join(", ") || "_none_"}`);
});

System({
  pattern: "semver",
  fromMe: isPrivate,
  type: "tools",
  desc: "Compare two semantic versions (.semver 1.10.0 1.2.5)",
}, async (message, match) => {
  const [v1 = "", v2 = ""] = (match || "").trim().split(/\s+/);
  const parse = (v) => v.replace(/^v/i, "").split(".").map(Number);
  if (!v1 || !v2) return message.reply("_Usage: .semver 1.10.0 1.2.5_");
  const a = parse(v1);
  const b = parse(v2);
  if (a.some(isNaN) || b.some(isNaN)) return message.reply("_Invalid version format._");
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const diff = (a[i] || 0) - (b[i] || 0);
    if (diff !== 0) return message.reply(`📦 \`${v1}\` is *${diff > 0 ? "newer than" : "older than"}* \`${v2}\``);
  }
  return message.reply(`📦 \`${v1}\` is *equal to* \`${v2}\``);
});

System({
  pattern: "urlparse",
  fromMe: isPrivate,
  type: "tools",
  desc: "Parse a URL into its components (.urlparse https://example.com:8080/a?b=1)",
}, async (message, match) => {
  const raw = (match || "").trim().split(/\s+/)[0];
  if (!raw) return message.reply("_Usage: .urlparse https://example.com/path?x=1_");
  try {
    const u = new URL(raw);
    const params = [...u.searchParams.entries()].map(([k, v]) => `  • ${k} = ${v}`).join("\n");
    return message.reply(
      `🔗 *URL Breakdown*\n` +
      `• *Protocol:* ${u.protocol}\n` +
      `• *Host:* ${u.hostname}\n` +
      `• *Port:* ${u.port || "(default)"}\n` +
      `• *Path:* ${u.pathname}\n` +
      `• *Params:*\n${params || "  _(none)_"}`
    );
  } catch (_) {
    return message.reply("_Invalid URL (include http:// or https://)._");
  }
});

System({
  pattern: "zen",
  fromMe: isPrivate,
  type: "misc",
  desc: "Get a random GitHub Zen engineering proverb",
}, async (message) => {
  try {
    const { data } = await axios.get("https://api.github.com/zen", {
      headers: { "User-Agent": "PiviBot/1.0" },
      timeout: 5000,
    });
    if (data) return message.reply(`🧘 *GitHub Zen:*\n_${String(data).trim()}_`);
  } catch (_) {}
  return message.reply("🧘 *GitHub Zen:*\n_Design for failure._");
});

System({
  pattern: "ron",
  fromMe: isPrivate,
  type: "misc",
  desc: "Get a random Ron Swanson quote",
}, async (message) => {
  try {
    const { data } = await axios.get("https://ron-swanson-quotes.herokuapp.com/v2/quotes", { timeout: 5000 });
    if (Array.isArray(data) && data[0]) return message.reply(`🥩 _"${data[0]}"_\n— *Ron Swanson*`);
  } catch (_) {}
  return message.reply("🥩 _\"Never half-ass two things. Whole-ass one thing.\"_\n— *Ron Swanson*");
});

// --- BINGO GAME (inspired by Taylor-V2 game-bingo.js) ---
const bingoGames = new Map();

function bingoPlayerId(m) {
  return String(m?.sender || (m?.fromMe ? m?.client?.user?.id : m?.chat) || "").split("@")[0].split(":")[0];
}

function makeBingoCard() {
  const arr = Array.from({ length: 25 }, (_, i) => i + 1);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function hasBingo(card) {
  for (let r = 0; r < 5; r++) {
    if ([0, 1, 2, 3, 4].every((c) => card[r * 5 + c] === 0)) return true;
  }
  for (let c = 0; c < 5; c++) {
    if ([0, 1, 2, 3, 4].every((r) => card[r * 5 + c] === 0)) return true;
  }
  if ([0, 6, 12, 18, 24].every((i) => card[i] === 0)) return true;
  if ([4, 8, 12, 16, 20].every((i) => card[i] === 0)) return true;
  return false;
}

async function renderBingoCardPng(card, label = "BINGO") {
  const sq = 88;
  const pad = 20;
  const headerH = 56;
  const w = pad * 2 + sq * 5;
  const h = pad * 2 + headerH + sq * 5;
  const letters = ["B", "I", "N", "G", "O"];
  let cells = "";
  for (let i = 0; i < 5; i++) {
    const hx = pad + i * sq + sq / 2;
    cells += `<text x="${hx}" y="${pad + 38}" font-family="Arial, sans-serif" font-size="28" font-weight="bold" text-anchor="middle" fill="#f8fafc">${letters[i]}</text>`;
  }
  for (let i = 0; i < 25; i++) {
    const r = Math.floor(i / 5);
    const c = i % 5;
    const x = pad + c * sq;
    const y = pad + headerH + r * sq;
    const marked = card[i] === 0;
    const fill = marked ? "#16a34a" : "#1e293b";
    const txt = marked ? "X" : String(card[i]);
    cells += `<rect x="${x + 3}" y="${y + 3}" width="${sq - 6}" height="${sq - 6}" rx="10" fill="${fill}" stroke="#475569" stroke-width="2"/>`;
    cells += `<text x="${x + sq / 2}" y="${y + sq / 2 + 10}" font-family="Arial, sans-serif" font-size="28" font-weight="bold" text-anchor="middle" fill="#ffffff">${txt}</text>`;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" rx="16" fill="#0f172a"/>${cells}</svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

function applyBingoCall(game, num) {
  game.called.add(num);
  const winners = [];
  for (const p of game.players) {
    const card = game.cards[p];
    const idx = card.indexOf(num);
    if (idx !== -1) card[idx] = 0;
    if (hasBingo(card)) winners.push(p);
  }
  return winners;
}

System({
  pattern: "bingo",
  fromMe: isPrivate,
  allowBot: true,
  type: "game",
  desc: "Play 5x5 Bingo solo vs bot or in a group (.bingo bot | .bingo join | .bingo 12)",
}, async (message, match) => {
  const chat = message.chat || message.jid;
  const pid = bingoPlayerId(message);
  const arg = (match || "").trim().toLowerCase();
  const game = bingoGames.get(chat);

  if (arg === "end" || arg === "stop") {
    if (!game) return message.reply("_No active Bingo game in this chat._");
    bingoGames.delete(chat);
    return message.reply("🛑 *Bingo game ended.*");
  }

  if (arg === "card") {
    if (!game || !game.started || !game.cards[pid]) return message.reply("_You are not in an active Bingo game._");
    const buf = await renderBingoCardPng(game.cards[pid]);
    return message.send(buf, { caption: `🎱 *Your Bingo Card* (${game.called.size}/25 called)` }, "image");
  }

  if (arg === "join") {
    if (!game) return message.reply("_No Bingo lobby open. Start one with `.bingo` or `.bingo bot`._");
    if (game.started) return message.reply("_Bingo already started!_");
    if (game.players.includes(pid)) return message.reply("_You already joined!_");
    game.players.push(pid);
    return message.reply(`✅ Joined Bingo! Players: *${game.players.length}*. Send \`.bingo go\` to start!`);
  }

  if (arg === "go" || (!arg && game && !game.started)) {
    if (!game) return message.reply("_Start a lobby first with `.bingo` or play solo with `.bingo bot`._");
    if (game.started) return message.reply("_Bingo already started! Call a number 1–25 with `.bingo <num>`._");
    if (game.players.length === 1) game.players.push("BOT");
    for (const p of game.players) game.cards[p] = makeBingoCard();
    game.started = true;
    game.turn = 0;
    const first = game.players[0];
    if (game.cards[pid]) {
      const buf = await renderBingoCardPng(game.cards[pid]);
      await message.send(buf, { caption: `🎱 *Bingo Started!* (${game.players.length} players)\nTurn: *${first === "BOT" ? "BOT" : `@${first}`}*\nCall a number 1–25 with \`.bingo <number>\`` }, "image");
    } else {
      await message.reply(`🎱 *Bingo Started!* Turn: *${first === "BOT" ? "BOT" : `@${first}`}*`);
    }
    return;
  }

  const numMatch = arg.match(/^(?:call\s+)?(\d{1,2})$/);
  if (numMatch) {
    if (!game || !game.started) return message.reply("_No active Bingo game. Start one with `.bingo bot` or `.bingo`._");
    const num = Number(numMatch[1]);
    if (num < 1 || num > 25) return message.reply("_Pick a number between 1 and 25._");
    if (game.players[game.turn] !== pid) return message.reply(`_Wait for your turn! Current turn: @${game.players[game.turn]}._`);
    if (game.called.has(num)) return message.reply(`_Number *${num}* was already called!_`);

    let winners = applyBingoCall(game, num);
    if (winners.length) {
      bingoGames.delete(chat);
      const winText = winners.map((w) => (w === "BOT" ? "🤖 *BOT*" : `@${w}`)).join(", ");
      const buf = game.cards[pid] ? await renderBingoCardPng(game.cards[pid]) : null;
      if (buf) return message.send(buf, { caption: `🎉 *BINGO!* Called *${num}* — Winner: ${winText}!` }, "image");
      return message.reply(`🎉 *BINGO!* Called *${num}* — Winner: ${winText}!`);
    }
    if (game.called.size >= 25) {
      bingoGames.delete(chat);
      return message.reply("🤝 *Bingo Draw!* All 25 numbers were called.");
    }

    game.turn = (game.turn + 1) % game.players.length;
    let extra = `🎱 Called *${num}*!`;

    if (game.players[game.turn] === "BOT") {
      const pool = game.cards.BOT.filter((n) => n !== 0 && !game.called.has(n));
      const botNum = pool[Math.floor(Math.random() * pool.length)];
      winners = applyBingoCall(game, botNum);
      extra += `\n🤖 Bot called *${botNum}*!`;
      if (winners.length) {
        bingoGames.delete(chat);
        const winText = winners.map((w) => (w === "BOT" ? "🤖 *BOT*" : `@${w}`)).join(", ");
        const buf = game.cards[pid] ? await renderBingoCardPng(game.cards[pid]) : null;
        if (buf) return message.send(buf, { caption: `${extra}\n\n🎉 *BINGO!* Winner: ${winText}!` }, "image");
        return message.reply(`${extra}\n\n🎉 *BINGO!* Winner: ${winText}!`);
      }
      if (game.called.size >= 25) {
        bingoGames.delete(chat);
        return message.reply(`${extra}\n\n🤝 *Bingo Draw!*`);
      }
      game.turn = (game.turn + 1) % game.players.length;
    }

    const buf = game.cards[pid] ? await renderBingoCardPng(game.cards[pid]) : null;
    const nextP = game.players[game.turn];
    const cap = `${extra}\nNext turn: *${nextP === "BOT" ? "BOT" : `@${nextP}`}* (${game.called.size}/25 called)`;
    if (buf) return message.send(buf, { caption: cap }, "image");
    return message.reply(cap);
  }

  // Start new game or bot game
  if (game) return message.reply("_A Bingo game is already active here. Use `.bingo card`, `.bingo <1-25>`, or `.bingo end`._");
  const vsBot = arg === "bot" || arg === "solo";
  const newGame = {
    players: vsBot ? [pid, "BOT"] : [pid],
    cards: {},
    called: new Set(),
    started: vsBot,
    turn: 0,
  };
  if (vsBot) {
    newGame.cards[pid] = makeBingoCard();
    newGame.cards.BOT = makeBingoCard();
    bingoGames.set(chat, newGame);
    const buf = await renderBingoCardPng(newGame.cards[pid]);
    return message.send(buf, { caption: "🎱 *Bingo vs Bot Started!*\nCall a number 1–25 with `.bingo 12`" }, "image");
  }
  bingoGames.set(chat, newGame);
  return message.reply("🎱 *Bingo Lobby Open!*\nOthers can join with `.bingo join`, then send `.bingo go` to start (or `.bingo bot` for solo).");
});

System({
  pattern: "acronym",
  fromMe: isPrivate,
  type: "tools",
  desc: "Look up common tech/internet acronyms (.acronym API)",
}, async (message, match) => {
  const key = (match || "").trim().toUpperCase();
  const dict = {
    API: "Application Programming Interface",
    REST: "Representational State Transfer",
    JSON: "JavaScript Object Notation",
    HTTP: "HyperText Transfer Protocol",
    HTTPS: "HyperText Transfer Protocol Secure",
    DNS: "Domain Name System",
    CPU: "Central Processing Unit",
    GPU: "Graphics Processing Unit",
    RAM: "Random Access Memory",
    SSD: "Solid State Drive",
    SQL: "Structured Query Language",
    JWT: "JSON Web Token",
    SSH: "Secure Shell",
    CLI: "Command-Line Interface",
    GUI: "Graphical User Interface",
    SDK: "Software Development Kit",
    CRUD: "Create, Read, Update, Delete",
    DOM: "Document Object Model",
    URL: "Uniform Resource Locator",
    VPN: "Virtual Private Network",
  };
  if (!key) return message.reply("_Usage: .acronym API_");
  if (dict[key]) return message.reply(`📖 *${key}* = ${dict[key]}`);
  return message.reply(`_Acronym "${key}" not in built-in glossary. Try .wiki ${key} or .urban ${key}_`);
});

System({
  pattern: "passcheck",
  fromMe: isPrivate,
  type: "tools",
  desc: "Check password strength offline (.passcheck MyP@ss123)",
}, async (message, match) => {
  const pw = (match || "").trim();
  if (!pw) return message.reply("_Usage: .passcheck <password>_");
  let pool = 0;
  if (/[a-z]/.test(pw)) pool += 26;
  if (/[A-Z]/.test(pw)) pool += 26;
  if (/\d/.test(pw)) pool += 10;
  if (/[^a-zA-Z0-9]/.test(pw)) pool += 32;
  const entropy = pw.length * Math.log2(Math.max(1, pool));
  const rating = entropy < 35 ? "🔴 Weak" : entropy < 60 ? "🟡 Moderate" : entropy < 80 ? "🟢 Strong" : "🟣 Very Strong";
  return message.reply(
    `🔐 *Password Strength:* ${rating}\n` +
    `• *Length:* ${pw.length} chars\n` +
    `• *Estimated Entropy:* ~${Math.round(entropy)} bits`
  );
});

System({
  pattern: "piglatin",
  fromMe: isPrivate,
  type: "misc",
  desc: "Convert English text to Pig Latin (.piglatin hello world)",
}, async (message, match) => {
  const text = (match || message.reply_message?.text || "").trim();
  if (!text) return message.reply("_Usage: .piglatin hello world_");
  const out = text.split(/\s+/).map((w) => {
    const m = w.match(/^([^a-zA-Z]*)([a-zA-Z]+)([^a-zA-Z]*)$/);
    if (!m) return w;
    const [, pre, core, post] = m;
    if (/^[aeiou]/i.test(core)) return `${pre}${core}yay${post}`;
    const c = core.match(/^([^aeiou]+)(.*)$/i);
    return c ? `${pre}${c[2]}${c[1].toLowerCase()}ay${post}` : w;
  }).join(" ");
  return message.reply(out);
});

System({
  pattern: "vaporwave",
  fromMe: isPrivate,
  type: "misc",
  desc: "Convert text to full-width aesthetic text (.vaporwave chill)",
}, async (message, match) => {
  const text = (match || message.reply_message?.text || "").trim();
  if (!text) return message.reply("_Usage: .vaporwave aesthetic_");
  const out = [...text].map((ch) => {
    const code = ch.charCodeAt(0);
    if (ch === " ") return "\u3000";
    if (code >= 33 && code <= 126) return String.fromCharCode(code + 0xfee0);
    return ch;
  }).join("");
  return message.reply(out);
});

System({
  pattern: "shuffle",
  fromMe: isPrivate,
  type: "tools",
  desc: "Shuffle words or items (.shuffle apple, banana, cherry)",
}, async (message, match) => {
  const raw = (match || "").trim();
  if (!raw) return message.reply("_Usage: .shuffle apple, banana, cherry_");
  const items = raw.includes(",") ? raw.split(",").map((s) => s.trim()).filter(Boolean) : raw.split(/\s+/);
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return message.reply(`🔀 ${items.join(", ")}`);
});

System({
  pattern: "roll",
  fromMe: isPrivate,
  type: "misc",
  desc: "Roll a random number (.roll 1 100)",
}, async (message, match) => {
  const parts = (match || "").trim().split(/\s+/).map(Number);
  const min = parts.length >= 2 && !isNaN(parts[0]) ? Math.min(parts[0], parts[1]) : 1;
  const max = parts.length >= 2 && !isNaN(parts[1]) ? Math.max(parts[0], parts[1]) : (!isNaN(parts[0]) && parts[0] > 1 ? parts[0] : 100);
  const val = Math.floor(Math.random() * (max - min + 1)) + min;
  return message.reply(`🎯 Rolled *${val}* (${min}–${max})`);
});

System({
  pattern: "excuse",
  fromMe: isPrivate,
  type: "misc",
  desc: "Get a funny developer/work excuse",
}, async (message) => {
  const list = [
    "It worked on my machine!",
    "That's not a bug, it's an undocumented feature.",
    "Must be a caching issue — try hard-refreshing.",
    "DNS propagation is taking longer than expected.",
    "A cosmic ray must have flipped a bit in production.",
    "Someone must have changed the environment variables.",
  ];
  return message.reply(`🤷 *Excuse:* _"${list[Math.floor(Math.random() * list.length)]}"_`);
});

System({
  pattern: "icebreaker",
  fromMe: isPrivate,
  type: "misc",
  desc: "Get a random conversation starter question",
}, async (message) => {
  const qs = [
    "What's a skill you'd love to master instantly if you could?",
    "What's the best meal you've ever had?",
    "If you could live in any fictional universe, which one would you pick?",
    "What's a small thing that always makes your day better?",
    "What's the most interesting documentary or video you watched recently?",
    "If you had an extra hour every day, how would you spend it?",
  ];
  return message.reply(`💬 *Icebreaker:*\n${qs[Math.floor(Math.random() * qs.length)]}`);
});
