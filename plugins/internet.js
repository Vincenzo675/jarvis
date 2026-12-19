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
    try {
      const { data } = await axios.get("https://registry.npmjs.org/-/v1/search", {
        params: { text: pkg, size: 5 },
        timeout: 8000,
      });
      const objs = data?.objects || [];
      if (!objs.length) return message.reply(`_Package "${pkg}" not found on npm._`);
      const lines = objs.map(({ package: p }, i) =>
        `*${i + 1}.* *${p.name}* (v${p.version})\n${(p.description || "").slice(0, 100)}\n🔗 ${p.links?.npm || `https://www.npmjs.com/package/${p.name}`}`
      ).join("\n\n");
      return message.reply(`📦 *npm Search: ${pkg}*\n\n${lines}`);
    } catch (_) {
      return message.reply(`_Package "${pkg}" not found on npm._`);
    }
  }
});

System({
  pattern: "github",
  fromMe: isPrivate,
  type: "search",
  desc: "Look up a GitHub user or repo (.github user or user/repo)",
}, async (message, match) => {
  let target = (match || "").trim();
  if (!target) return message.reply("_Usage: .github torvalds or .github owner/repo_");
  const urlMatch = target.match(/github\.com\/([^/\s]+)(?:\/([^/\s#?]+))?/i);
  if (urlMatch) {
    target = urlMatch[2] ? `${urlMatch[1]}/${urlMatch[2].replace(/\.git$/, "")}` : urlMatch[1];
  }
  const headers = { "User-Agent": "PiviBot/1.0" };
  try {
    if (target.includes("/")) {
      const [owner, repo] = target.split("/");
      const cleanRepo = (repo || "").replace(/\.git$/, "");
      const { data } = await axios.get(`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(cleanRepo)}`, { headers, timeout: 8000 });
      return message.reply(
        `🐙 *GitHub Repo: ${data.full_name}*\n\n` +
        `• *Description:* ${data.description || "N/A"}\n` +
        `• *Language:* ${data.language || "N/A"}\n` +
        `• *Stars:* ${data.stargazers_count} | *Forks:* ${data.forks_count}\n` +
        `• *Issues:* ${data.open_issues_count}\n` +
        `• *URL:* ${data.html_url}`
      );
    }
    const { data } = await axios.get(`https://api.github.com/users/${encodeURIComponent(target.replace(/^@/, ""))}`, { headers, timeout: 8000 });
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

System({
  pattern: "crypto",
  fromMe: isPrivate,
  type: "search",
  desc: "Check live crypto price (.crypto bitcoin)",
}, async (message, match) => {
  const coin = (match || "bitcoin").trim().toLowerCase();
  try {
    const { data } = await axios.get("https://api.coingecko.com/api/v3/simple/price", {
      params: { ids: coin, vs_currencies: "usd", include_24hr_change: "true" },
      timeout: 8000,
    });
    const info = data?.[coin];
    if (!info) return message.reply(`_Coin "${coin}" not found. Try full name like \`bitcoin\`, \`ethereum\`, \`solana\`._`);
    const chg = info.usd_24h_change?.toFixed(2) ?? "0.00";
    return message.reply(`🪙 *${coin.toUpperCase()}*\n• *Price:* $${info.usd.toLocaleString()} USD\n• *24h Change:* ${Number(chg) >= 0 ? "📈" : "📉"} ${chg}%`);
  } catch (_) {
    return message.reply("_Failed to fetch crypto price._");
  }
});

System({
  pattern: "recipe",
  fromMe: isPrivate,
  type: "search",
  desc: "Search global food recipes (.recipe pasta)",
}, async (message, match) => {
  const dish = (match || "").trim();
  if (!dish) return message.reply("_Usage: .recipe carbonara_");
  try {
    const { data } = await axios.get("https://www.themealdb.com/api/json/v1/1/search.php", {
      params: { s: dish },
      timeout: 8000,
    });
    const meal = data?.meals?.[0];
    if (!meal) return message.reply(`_No recipe found for "${dish}"._`);
    const cap = `🍽️ *${meal.strMeal}* (${meal.strCategory} • ${meal.strArea})\n\n${(meal.strInstructions || "").slice(0, 1200)}`;
    if (meal.strMealThumb) return message.sendFromUrl(meal.strMealThumb, { caption: cap });
    return message.reply(cap);
  } catch (_) {
    return message.reply(`_Failed to search recipe for "${dish}"._`);
  }
});

System({
  pattern: "space",
  fromMe: isPrivate,
  type: "search",
  desc: "See who is currently in space",
}, async (message) => {
  try {
    const { data } = await axios.get("http://api.open-notify.org/astros.json", { timeout: 8000 });
    const list = (data.people || []).map((p) => `• *${p.name}* (${p.craft})`).join("\n");
    return message.reply(`🚀 *People in Space (${data.number || 0}):*\n\n${list}`);
  } catch (_) {
    return message.reply("_Could not fetch astronaut data._");
  }
});

System({
  pattern: "iss",
  fromMe: isPrivate,
  type: "search",
  desc: "Get current International Space Station location",
}, async (message) => {
  try {
    const { data } = await axios.get("http://api.open-notify.org/iss-now.json", { timeout: 8000 });
    const pos = data.iss_position;
    return message.reply(`🛰️ *ISS Current Position:*\n• *Latitude:* ${pos.latitude}\n• *Longitude:* ${pos.longitude}`);
  } catch (_) {
    return message.reply("_Could not fetch ISS location._");
  }
});

System({
  pattern: "pokedex",
  fromMe: isPrivate,
  type: "search",
  desc: "Look up Pokémon stats and abilities (.pokedex pikachu)",
}, async (message, match) => {
  const name = (match || "").trim().toLowerCase();
  if (!name) return message.reply("_Usage: .pokedex pikachu_");
  try {
    const { data } = await axios.get(`https://pokeapi.co/api/v2/pokemon/${encodeURIComponent(name)}`, { timeout: 8000 });
    const types = (data.types || []).map((t) => t.type.name).join(", ");
    const abilities = (data.abilities || []).map((a) => a.ability.name).join(", ");
    const stats = (data.stats || []).map((s) => `${s.stat.name}: ${s.base_stat}`).join(" | ");
    const cap =
      `⚡ *Pokédex: ${data.name.toUpperCase()} (#${data.id})*\n\n` +
      `• *Type:* ${types}\n` +
      `• *Height / Weight:* ${data.height / 10}m / ${data.weight / 10}kg\n` +
      `• *Abilities:* ${abilities}\n` +
      `• *Stats:* ${stats}`;
    const img = data.sprites?.other?.["official-artwork"]?.front_default || data.sprites?.front_default;
    if (img) return message.sendFromUrl(img, { caption: cap });
    return message.reply(cap);
  } catch (_) {
    return message.reply(`_Pokémon "${name}" not found._`);
  }
});

System({
  pattern: "reddit",
  fromMe: isPrivate,
  type: "search",
  desc: "Get top SFW posts from a subreddit (.reddit programming)",
}, async (message, match) => {
  const sub = (match || "").trim().replace(/^r\//i, "");
  if (!sub) return message.reply("_Usage: .reddit programming_");
  try {
    const { data } = await axios.get(`https://www.reddit.com/r/${encodeURIComponent(sub)}/hot.json?limit=8`, {
      headers: { "User-Agent": "PiviBot/1.0" },
      timeout: 8000,
    });
    const posts = (data?.data?.children || [])
      .map((c) => c.data)
      .filter((p) => p && !p.over_18 && !p.stickied)
      .slice(0, 5);
    if (!posts.length) return message.reply(`_No SFW posts found in r/${sub}._`);
    const lines = posts.map((p, i) => `*${i + 1}.* ${p.title}\n   👍 ${p.ups} | 💬 ${p.num_comments}\n   https://redd.it/${p.id}`);
    return message.reply(`👽 *r/${sub} — Top Posts*\n\n${lines.join("\n\n")}`);
  } catch (_) {
    return message.reply(`_Subreddit r/${sub} not found._`);
  }
});

System({
  pattern: "(hn|hackernews)",
  fromMe: isPrivate,
  type: "search",
  desc: "Get top 5 Hacker News tech stories",
}, async (message) => {
  try {
    const { data: ids } = await axios.get("https://hacker-news.firebaseio.com/v0/topstories.json", { timeout: 8000 });
    const top5 = await Promise.all(
      (ids || []).slice(0, 5).map((id) =>
        axios.get(`https://hacker-news.firebaseio.com/v0/item/${id}.json`, { timeout: 6000 }).then((r) => r.data)
      )
    );
    const lines = top5.filter(Boolean).map((s, i) => `*${i + 1}.* ${s.title}\n   ⬆️ ${s.score || 0} | 💬 ${s.descendants || 0}\n   ${s.url || `https://news.ycombinator.com/item?id=${s.id}`}`);
    return message.reply(`🟧 *Hacker News — Top 5*\n\n${lines.join("\n\n")}`);
  } catch (_) {
    return message.reply("_Failed to fetch Hacker News stories._");
  }
});

System({
  pattern: "spacex",
  fromMe: isPrivate,
  type: "search",
  desc: "Get next SpaceX launch details",
}, async (message) => {
  try {
    const { data } = await axios.get("https://api.spacexdata.com/v5/launches/next", { timeout: 8000 });
    return message.reply(
      `🚀 *Next SpaceX Launch:*\n\n` +
      `• *Mission:* ${data.name || "N/A"}\n` +
      `• *Flight #:* ${data.flight_number || "N/A"}\n` +
      `• *Date (UTC):* ${data.date_utc || "TBD"}\n` +
      `• *Details:* ${data.details || "No details available yet."}`
    );
  } catch (_) {
    return message.reply("_Could not fetch SpaceX launch data._");
  }
});

System({
  pattern: "(quake|earthquake)",
  fromMe: isPrivate,
  type: "search",
  desc: "Get latest global M4.5+ earthquakes (USGS)",
}, async (message) => {
  try {
    const { data } = await axios.get("https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_day.geojson", { timeout: 8000 });
    const list = (data.features || []).slice(0, 5).map((f, i) => {
      const p = f.properties;
      return `*${i + 1}.* M${p.mag} — ${p.place}\n   🕒 ${new Date(p.time).toUTCString()}`;
    });
    return message.reply(`🌍 *Latest M4.5+ Earthquakes:*\n\n${list.join("\n\n") || "None in the last 24h."}`);
  } catch (_) {
    return message.reply("_Could not fetch USGS earthquake data._");
  }
});

System({
  pattern: "numberfact",
  fromMe: isPrivate,
  type: "misc",
  desc: "Get a trivia fact about a number (.numberfact 42)",
}, async (message, match) => {
  const num = (match || "random").trim();
  try {
    const { data } = await axios.get(`http://numbersapi.com/${encodeURIComponent(num)}`, { timeout: 6000 });
    return message.reply(`🔢 *Number Fact:*\n${data}`);
  } catch (_) {
    return message.reply("_Could not fetch a number fact._");
  }
});

System({
  pattern: "chuck",
  fromMe: isPrivate,
  type: "misc",
  desc: "Get a random Chuck Norris joke",
}, async (message) => {
  try {
    const { data } = await axios.get("https://api.chucknorris.io/jokes/random", { timeout: 6000 });
    if (data?.value) return message.reply(`🤠 *Chuck Norris:*\n_${data.value}_`);
  } catch (_) {}
  return message.reply("_Could not fetch a joke right now._");
});
