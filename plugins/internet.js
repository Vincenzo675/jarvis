/*------------------------------------------------------------------------------------------------------------------------------------------------------


Copyright (C) 2023 Vince.
Licensed under the  GPL-3.0 License;
you may not use this file except in compliance with the License.
Pivi - Vince


------------------------------------------------------------------------------------------------------------------------------------------------------*/

const axios = require("axios");
const { System, isPrivate } = require("../lib/");

const FALLBACK_QUOTES = [
  { q: "The only way to do great work is to love what you do.", a: "Steve Jobs" },
  { q: "Simplicity is the soul of efficiency.", a: "Austin Freeman" },
  { q: "First, solve the problem. Then, write the code.", a: "John Johnson" },
  { q: "It always seems impossible until it's done.", a: "Nelson Mandela" },
];

System({
  pattern: "npm",
  fromMe: isPrivate,
  type: "search",
  desc: "Search npm package details",
}, async (message, match) => {
  const pkg = (match || "").trim();
  if (!pkg) return message.reply("_Usage: .npm axios_");
  try {
    const { data } = await axios.get(`https://registry.npmjs.org/${encodeURIComponent(pkg)}`, { timeout: 8000 });
    const latest = data["dist-tags"]?.latest;
    const info = latest ? data.versions?.[latest] : null;
    return message.reply(
      `📦 *npm: ${data.name}*\n\n` +
      `• *Latest:* ${latest || "N/A"}\n` +
      `• *License:* ${data.license || info?.license || "N/A"}\n` +
      `• *Author:* ${data.author?.name || info?.author?.name || "N/A"}\n` +
      `• *Description:* ${data.description || "N/A"}\n` +
      `• *Link:* https://www.npmjs.com/package/${data.name}`
    );
  } catch (_) {
    return message.reply(`_Package "${pkg}" not found on npm._`);
  }
});

System({
  pattern: "github",
  fromMe: isPrivate,
  type: "search",
  desc: "Look up a GitHub user or repo (.github user or user/repo)",
}, async (message, match) => {
  const target = (match || "").trim();
  if (!target) return message.reply("_Usage: .github torvalds or .github owner/repo_");
  try {
    if (target.includes("/")) {
      const { data } = await axios.get(`https://api.github.com/repos/${target}`, { timeout: 8000 });
      return message.reply(
        `🐙 *GitHub Repo: ${data.full_name}*\n\n` +
        `• *Description:* ${data.description || "N/A"}\n` +
        `• *Language:* ${data.language || "N/A"}\n` +
        `• *Stars:* ${data.stargazers_count} | *Forks:* ${data.forks_count}\n` +
        `• *Issues:* ${data.open_issues_count}\n` +
        `• *URL:* ${data.html_url}`
      );
    }
    const { data } = await axios.get(`https://api.github.com/users/${encodeURIComponent(target)}`, { timeout: 8000 });
    return message.reply(
      `🐙 *GitHub User: ${data.login}*\n\n` +
      `• *Name:* ${data.name || "N/A"}\n` +
      `• *Bio:* ${data.bio || "N/A"}\n` +
      `• *Public Repos:* ${data.public_repos}\n` +
      `• *Followers:* ${data.followers} | *Following:* ${data.following}\n` +
      `• *URL:* ${data.html_url}`
    );
  } catch (_) {
    return message.reply(`_GitHub user or repository "${target}" not found._`);
  }
});

System({
  pattern: "define",
  fromMe: isPrivate,
  type: "search",
  desc: "Look up an English word definition",
}, async (message, match) => {
  const word = (match || message.reply_message?.text || "").trim().split(/\s+/)[0];
  if (!word) return message.reply("_Usage: .define serendipity_");
  try {
    const { data } = await axios.get(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`, { timeout: 8000 });
    const entry = data?.[0];
    if (!entry) return message.reply(`_No definition found for "${word}"._`);
    const phonetic = entry.phonetic || entry.phonetics?.find((p) => p.text)?.text || "";
    const meanings = (entry.meanings || []).slice(0, 3).map((m) => {
      const def = m.definitions?.[0];
      return `*${m.partOfSpeech}:* ${def?.definition || ""}${def?.example ? `\n  _Ex: "${def.example}"_` : ""}`;
    }).join("\n\n");
    return message.reply(`📖 *${entry.word}* ${phonetic}\n\n${meanings}`);
  } catch (_) {
    return message.reply(`_No definition found for "${word}"._`);
  }
});

System({
  pattern: "country",
  fromMe: isPrivate,
  type: "search",
  desc: "Get country information",
}, async (message, match) => {
  const name = (match || "").trim();
  if (!name) return message.reply("_Usage: .country Japan_");
  try {
    const { data } = await axios.get(`https://restcountries.com/v3.1/name/${encodeURIComponent(name)}`, { timeout: 8000 });
    const c = data?.[0];
    if (!c) return message.reply(`_Country "${name}" not found._`);
    const currencies = c.currencies ? Object.values(c.currencies).map((x) => `${x.name} (${x.symbol || ""})`).join(", ") : "N/A";
    const languages = c.languages ? Object.values(c.languages).join(", ") : "N/A";
    return message.reply(
      `${c.flag || "🌍"} *${c.name?.common || name}*\n\n` +
      `• *Official:* ${c.name?.official || "N/A"}\n` +
      `• *Capital:* ${(c.capital || []).join(", ") || "N/A"}\n` +
      `• *Region:* ${c.region || "N/A"} (${c.subregion || ""})\n` +
      `• *Population:* ${c.population?.toLocaleString() || "N/A"}\n` +
      `• *Languages:* ${languages}\n` +
      `• *Currency:* ${currencies}`
    );
  } catch (_) {
    return message.reply(`_Country "${name}" not found._`);
  }
});

System({
  pattern: "ip",
  fromMe: isPrivate,
  type: "tools",
  desc: "Look up IP or domain geolocation",
}, async (message, match) => {
  const query = (match || "").trim();
  if (!query) return message.reply("_Usage: .ip 8.8.8.8 or .ip google.com_");
  try {
    const { data } = await axios.get(`http://ip-api.com/json/${encodeURIComponent(query)}`, { timeout: 8000 });
    if (data.status !== "success") return message.reply(`_Lookup failed: ${data.message || "invalid query"}_`);
    return message.reply(
      `🛰️ *IP Info: ${data.query}*\n\n` +
      `• *Country:* ${data.country} (${data.countryCode})\n` +
      `• *Region:* ${data.regionName}, ${data.city}\n` +
      `• *ISP:* ${data.isp}\n` +
      `• *Org:* ${data.org || "N/A"}\n` +
      `• *Timezone:* ${data.timezone}`
    );
  } catch (_) {
    return message.reply("_Failed to look up IP information._");
  }
});

System({
  pattern: "quote",
  fromMe: isPrivate,
  type: "misc",
  desc: "Get an inspirational English quote",
}, async (message) => {
  try {
    const { data } = await axios.get("https://zenquotes.io/api/random", { timeout: 5000 });
    const item = data?.[0];
    if (item?.q) return message.reply(`💬 _"${item.q}"_\n\n— *${item.a || "Unknown"}*`);
  } catch (_) {}
  const fb = FALLBACK_QUOTES[Math.floor(Math.random() * FALLBACK_QUOTES.length)];
  return message.reply(`💬 _"${fb.q}"_\n\n— *${fb.a}*`);
});
