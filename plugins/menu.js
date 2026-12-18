/*------------------------------------------------------------------------------------------------------------------------------------------------------


Copyright (C) 2023 Vince.
Licensed under the  GPL-3.0 License;
you may not use this file except in compliance with the License.
Pivi - Vince 


------------------------------------------------------------------------------------------------------------------------------------------------------*/

const plugins = require("../lib/system");
const { System, isPrivate, config } = require("../lib");
const os = require("os");
const { uptime } = os;
const { version } = require('../package.json');
const { isUrl, clockString } = require('./client/');

const menuSessions = new Map();
const sentBotIds = new Set();
const MAX_MENU_SESSIONS = 100;

function normalizeCategory(type) {
    const t = (type || "misc").toLowerCase();
    return t === "tool" ? "tools" : t;
}

function cmdBadges(command) {
    let badges = "";
    if (command.onlyGroup) badges += " Ⓖ";
    if (command.fromMe === true && !isPrivate) badges += " Ⓞ";
    return badges;
}

function getCategorizedCommands(filterType = null) {
    const normalizedFilter = filterType ? normalizeCategory(filterType) : null;
    const byCategory = new Map();
    for (const command of plugins.commands) {
        if (!command.pattern || command.dontAddCommandList) continue;
        const match = command.pattern.toString().match(/(\W*)([A-Za-züşiğ öç1234567890]*)/);
        const cmd = match && match[2] ? match[2].trim() : "";
        if (!cmd) continue;

        const type = normalizeCategory(command.type);
        if (type === "anime") continue;
        if (normalizedFilter && type !== normalizedFilter) continue;

        if (!byCategory.has(type)) byCategory.set(type, []);
        byCategory.get(type).push({ cmd, desc: command.desc || "", badges: cmdBadges(command) });
    }

    const categories = [...byCategory.keys()].sort();
    for (const cat of categories) {
        byCategory.get(cat).sort((a, b) => a.cmd.localeCompare(b.cmd));
    }
    return { categories, byCategory };
}

const CATEGORY_ICONS = {
    ai: "🤖",
    converter: "🎨",
    download: "📥",
    game: "🎮",
    greetings: "👋",
    group: "👥",
    manage: "🛠️",
    misc: "✨",
    news: "📰",
    privacy: "🔒",
    search: "🔍",
    server: "🖥️",
    stalk: "👀",
    support: "💬",
    tools: "🧰",
    whatsapp: "📱"
};

function getCategoryIcon(cat) {
    return CATEGORY_ICONS[cat] || "📌";
}

function getGreeting(hour) {
    if (hour < 12) return "Good Morning 🌅";
    if (hour < 17) return "Good Afternoon ☀️";
    if (hour < 20) return "Good Evening 🌇";
    return "Good Night 🌙";
}

function buildHeader(message) {
    const [botName, ownerName] = config.BOT_INFO.split(';');
    const now = new Date(new Date().toLocaleString("en-US", { timeZone: config.TIMEZONE }));
    const date = now.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
    const time = now.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true });
    const day = now.toLocaleDateString("en-US", { weekday: "long" });
    const user = (message.pushName || "User").replace(/[\r\n]+/gm, "").trim();
    const tag = "@" + String(message.sender || "").split("@")[0].split(":")[0];
    const mode = (config.WORK_TYPE || "private").toUpperCase();
    const totalCmds = plugins.commands.filter(c => c.pattern && !c.dontAddCommandList).length;

    return `╭─「 *\`U S E R\`* 」
│ • *Name:* ${user}
│ • *Tag:* ${tag}
│ • *Mode:* ${mode}
│ • *Prefix:* ${message.prefix || "."}
╰────

╭─「 *\`T O D A Y\`* 」
│ • *${getGreeting(now.getHours())}*
│ • *Day:* ${day}
│ • *Date:* ${date}
│ • *Time:* ${time}
╰────

╭─「 *\`I N F O\`* 」
│ • *Bot Name:* ${(botName || "Pivi").trim()}
│ • *Owner:* ${(ownerName || "Vince").trim()}
│ • *Platform:* ${os.platform().toUpperCase()}
│ • *Node:* ${process.version.toUpperCase()}
│ • *Uptime:* ${clockString(uptime())}
│ • *Version:* v${version}
╰────`;
}

function formatCategoryBlock(cat, cmds, prefix = ".") {
    const icon = getCategoryIcon(cat);
    const p = prefix || ".";
    let block = `╭─「 ${icon} *\`${cat.toUpperCase()}\`* 」\n`;
    for (const { cmd, desc, badges = "" } of cmds) {
        block += `│ • *${p}${cmd}*${badges}${desc ? ` — _${desc}_` : ""}\n`;
    }
    block += `╰────`;
    return block;
}

function rememberBotMsg(sent) {
    const item = Array.isArray(sent) ? sent[0] : sent;
    const id = item?.key?.id || item?.id;
    if (id) {
        sentBotIds.add(id);
        if (sentBotIds.size > MAX_MENU_SESSIONS * 3) {
            sentBotIds.delete(sentBotIds.values().next().value);
        }
    }
    return id;
}

function saveMenuSession(sent, categories, prefix = ".") {
    const id = rememberBotMsg(sent);
    if (!id) return;
    if (menuSessions.size >= MAX_MENU_SESSIONS) {
        const oldestKey = menuSessions.keys().next().value;
        menuSessions.delete(oldestKey);
    }
    menuSessions.set(id, { categories, prefix: prefix || "." });
}

function formatFullMenu(message, categories, byCategory) {
    const prefix = message.prefix || ".";
    let full = `${buildHeader(message)}\n\n`;
    for (const cat of categories) {
        const cmds = byCategory.get(cat);
        if (cmds?.length) full += `${formatCategoryBlock(cat, cmds, prefix)}\n\n`;
    }
    return full.trim();
}

function buildCategoryListText(message, categories, byCategory) {
    const prefix = message.prefix || ".";
    let menu = `${buildHeader(message)}\n\n╭─「 *\`M E N U\`* 」\n`;
    categories.forEach((cat, i) => {
        const num = String(i + 1).padStart(2, "0");
        const label = cat.charAt(0).toUpperCase() + cat.slice(1);
        menu += `│ • *${num}.* ${getCategoryIcon(cat)} ${label} _(${byCategory.get(cat).length})_\n`;
    });
    menu += `│ • *00.* 📜 All Commands (${prefix}allmenu)\n╰────\n_💡 Reply to this message with a number (e.g. 1) to open a menu_`;
    return menu;
}

async function sendClassicMenu(message) {
    const { categories, byCategory } = getCategorizedCommands();
    const menu = buildCategoryListText(message, categories, byCategory);
    const url = config.BOT_INFO.split(';')[2] || "";
    const cleanUrl = url.replace(/&gif/g, '').trim();
    const isGif = url.includes('&gif');

    let sent;
    if (isUrl(cleanUrl)) {
        try {
            const options = isGif ? { gifPlayback: true, caption: menu } : { caption: menu };
            sent = await message.sendFromUrl(cleanUrl, options);
        } catch (_) {
            sent = await message.send(menu);
        }
    } else {
        sent = await message.send(menu);
    }
    saveMenuSession(sent, categories, message.prefix);
    return sent;
}

System({
    pattern: 'menulist',
    fromMe: isPrivate,
    allowBot: true,
    dontAddCommandList: true
}, async (message) => sendClassicMenu(message));

System({
    pattern: 'allmenu',
    fromMe: isPrivate,
    allowBot: true,
    dontAddCommandList: true
}, async (message) => {
    const { categories, byCategory } = getCategorizedCommands();
    const sent = await message.reply(formatFullMenu(message, categories, byCategory));
    rememberBotMsg(sent);
    return sent;
});

System({
    pattern: 'menu(?:$|\\s)',
    fromMe: isPrivate,
    allowBot: true,
    dontAddCommandList: true
}, async (message, match) => {
    const prefix = message.prefix || ".";
    const rawArg = (match || "").trim();
    const cleanNum = rawArg.replace(/\.$/, "");

    if (/^\d{1,3}$/.test(cleanNum)) {
        const choice = Number(cleanNum);
        const { categories, byCategory } = getCategorizedCommands();
        if (choice === 0) {
            const sent = await message.reply(formatFullMenu(message, categories, byCategory));
            rememberBotMsg(sent);
            return sent;
        }
        if (choice >= 1 && choice <= categories.length) {
            const selected = categories[choice - 1];
            const sent = await message.reply(formatCategoryBlock(selected, byCategory.get(selected) || [], prefix));
            rememberBotMsg(sent);
            return sent;
        }
        return await message.reply(`_Please choose a number between 0 and ${categories.length}._`);
    }

    const filterType = rawArg ? normalizeCategory(rawArg) : null;
    if (filterType === "all") {
        const { categories, byCategory } = getCategorizedCommands();
        const sent = await message.reply(formatFullMenu(message, categories, byCategory));
        rememberBotMsg(sent);
        return sent;
    }
    if (filterType === "list" || filterType === "classic" || filterType === "text") {
        return await sendClassicMenu(message);
    }

    if (filterType) {
        const { categories, byCategory } = getCategorizedCommands(filterType);
        if (!categories.length) {
            return await message.reply(`_No category found for "${rawArg}"._`);
        }
        const text = `${buildHeader(message)}\n\n${formatCategoryBlock(categories[0], byCategory.get(categories[0]), prefix)}`;
        const sent = await message.send(text);
        rememberBotMsg(sent);
        return sent;
    }

    return await sendClassicMenu(message);
});

System({
    on: "text",
    fromMe: isPrivate,
    allowBot: true,
    dontAddCommandList: true
}, async (message, match) => {
    if (sentBotIds.has(message.id)) return;

    const contextInfo =
        message.data?.message?.extendedTextMessage?.contextInfo ||
        message.msg?.contextInfo ||
        null;
    const quotedId =
        message.reply_message?.id ||
        message.reply_message?.key?.id ||
        contextInfo?.stanzaId;
    if (!quotedId) return;

    const raw = (message.body || match || message.text || "").trim().replace(/\.$/, "");
    if (!/^\d{1,3}$/.test(raw)) return;

    let session = menuSessions.get(quotedId);
    if (!session) {
        const qm = message.reply_message;
        const rawQuoted = contextInfo?.quotedMessage;
        const quotedText = String(
            qm?.text ||
            qm?.caption ||
            qm?.msg?.caption ||
            qm?.msg?.text ||
            rawQuoted?.conversation ||
            rawQuoted?.extendedTextMessage?.text ||
            rawQuoted?.imageMessage?.caption ||
            rawQuoted?.videoMessage?.caption ||
            rawQuoted?.documentWithCaptionMessage?.message?.documentMessage?.caption ||
            ""
        ).toLowerCase();

        const looksLikeMenu =
            quotedText.includes("reply to this message with a number") ||
            quotedText.includes("reply with a number") ||
            (quotedText.includes("m e n u") && quotedText.includes("*01.*"));
        if (!looksLikeMenu) return;

        session = { categories: getCategorizedCommands().categories, prefix: message.prefix || "." };
    }

    const choice = Number(raw);
    const { categories } = session;
    const { byCategory } = getCategorizedCommands();
    const prefix = message.prefix || session.prefix || ".";

    if (choice === 0) {
        const sent = await message.reply(formatFullMenu(message, categories, byCategory));
        rememberBotMsg(sent);
        return sent;
    }

    if (choice < 1 || choice > categories.length) {
        const sent = await message.reply(`_Please reply with a number between 0 and ${categories.length}._`);
        rememberBotMsg(sent);
        return sent;
    }

    const selected = categories[choice - 1];
    const cmds = byCategory.get(selected) || [];
    const sent = await message.reply(formatCategoryBlock(selected, cmds, prefix));
    rememberBotMsg(sent);
    return sent;
});

System({
    pattern: "help",
    fromMe: isPrivate,
    type: "support",
    desc: "Show details for a specific command (.help menu)"
}, async (message, match) => {
    const query = (match || "").trim().toLowerCase();
    if (!query) return message.reply(`_Usage: ${message.prefix}help <command>_\n_Example: ${message.prefix}help chess_`);
    const found = plugins.commands.find((c) => {
        if (!c.pattern || c.dontAddCommandList) return false;
        const m = c.pattern.toString().match(/(\W*)([A-Za-züşiğ öç1234567890]*)/);
        const name = m && m[2] ? m[2].trim().toLowerCase() : "";
        return name === query || c.pattern.test(`${message.prefix}${query}`);
    });
    if (!found) return message.reply(`_Command "${query}" not found._`);
    const cat = normalizeCategory(found.type);
    return message.reply(
        `📖 *Command:* ${message.prefix}${query}\n` +
        `• *Category:* ${getCategoryIcon(cat)} ${cat}\n` +
        `• *Description:* ${found.desc || "No description"}\n` +
        `• *Group Only:* ${found.onlyGroup ? "Yes" : "No"}`
    );
});

System({
    pattern: "list",
    fromMe: isPrivate,
    dontAddCommandList: true
}, async (message, match) => {
    if (match === "cmd") return;
    let menu = "\nمصنوع من🤍\n\n";
    let cmnd = plugins.commands.filter(command => !command.dontAddCommandList && command.pattern);
    cmnd = cmnd.map(command => ({
        cmd: command.pattern.toString().match(/(\W*)([A-Za-züşiğ öç1234567890]*)/)[2],
        desc: command.desc || false
    }));
    cmnd.sort((a, b) => a.cmd.localeCompare(b.cmd));
    cmnd.forEach(({ cmd, desc }, num) => {
        menu += `*${(num + 1)}. ${cmd.trim()}*\n${desc ? `*use: ${desc}*\n\n\n` : '\n\n'}`;
    });
    if (config.MEDIA_DATA) {
        const [title, body, thumbnail] = config.MEDIA_DATA.split(";");
        await message.sendFromUrl(thumbnail, { caption: menu })
    } else {
        await message.send(menu);
    }
});
