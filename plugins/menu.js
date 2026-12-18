/*------------------------------------------------------------------------------------------------------------------------------------------------------


Copyright (C) 2023 Loki - Xer.
Licensed under the  GPL-3.0 License;
you may not use this file except in compliance with the License.
Jarvis - Loki-Xer 


------------------------------------------------------------------------------------------------------------------------------------------------------*/

const plugins = require("../lib/system");
const { System, isPrivate, config } = require("../lib");
const { uptime } = require("os");
const { version } = require('../package.json');
const { isUrl, clockString } = require('./client/');

const menuSessions = new Map();
const MAX_MENU_SESSIONS = 100;

function normalizeCategory(type) {
    const t = (type || "misc").toLowerCase();
    return t === "tool" ? "tools" : t;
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
        byCategory.get(type).push({ cmd, desc: command.desc || "" });
    }

    const categories = [...byCategory.keys()].sort();
    for (const cat of categories) {
        byCategory.get(cat).sort((a, b) => a.cmd.localeCompare(b.cmd));
    }
    return { categories, byCategory };
}

function buildHeader(message) {
    const [botName, ownerName] = config.BOT_INFO.split(';');
    const [date, time] = new Date().toLocaleString("en-IN", { timeZone: config.TIMEZONE }).split(",");
    return `╭━━━〔 ${botName || "Pivi"} ⁩〕━━━┈⊷
┃⛯╭──────────────
┃⛯│ *owner* : ${ownerName || botName || "Vince"}
┃⛯│ *user* : ${(message.pushName || "User").replace(/[\r\n]+/gm, "")}
┃⛯│ *plugins* : ${plugins.commands.length}
┃⛯│ *prefix* : ${message.prefix}
┃⛯│ *date* : ${date}
┃⛯│ *time* : ${time}
┃⛯│ *uptime* : ${clockString(uptime())}
┃⛯│ *version* : ᴠ${version}
┃⛯╰──────────────
╰━━━━━━━━━━━━━━━┈⊷`;
}

function formatCategoryBlock(cat, cmds, prefix = "") {
    let block = `╭━━━〔 *${cat.toUpperCase()} MENU* 〕━━━┈⊷\n`;
    for (const { cmd, desc } of cmds) {
        block += `┃ ☍ *${prefix}${cmd}*${desc ? ` — _${desc}_` : ""}\n`;
    }
    block += `╰━━━━━━━━━━━━━━━┈⊷`;
    return block;
}

function saveMenuSession(sent, categories) {
    const id = sent?.key?.id || sent?.id;
    if (!id) return;
    if (menuSessions.size >= MAX_MENU_SESSIONS) {
        const oldestKey = menuSessions.keys().next().value;
        menuSessions.delete(oldestKey);
    }
    menuSessions.set(id, { categories });
}

function formatFullMenu(message, categories, byCategory) {
    let full = `${buildHeader(message)}\n\n`;
    for (const cat of categories) {
        const cmds = byCategory.get(cat);
        if (cmds?.length) full += `${formatCategoryBlock(cat, cmds, message.prefix)}\n\n`;
    }
    return full.trim();
}

function buildMenuRows(categories, byCategory) {
    const rows = categories.map((cat, i) => ({
        title: `${i + 1}. ${cat.toUpperCase()} MENU`,
        rowId: `menu:${cat}`,
        description: `${byCategory.get(cat).length} commands`
    }));
    rows.push({
        title: "0. ALL COMMANDS",
        rowId: "menu:all",
        description: "Show every command in all categories"
    });
    return rows;
}

System({
    pattern: 'menu',
    fromMe: isPrivate,
    dontAddCommandList: true
}, async (message, match) => {
    const filterType = match ? normalizeCategory(match.trim()) : null;
    if (filterType === "all") {
        const { categories, byCategory } = getCategorizedCommands();
        return await message.reply(formatFullMenu(message, categories, byCategory));
    }

    const { categories, byCategory } = getCategorizedCommands(filterType);

    if (filterType) {
        if (!categories.length) {
            return await message.reply(`_No category found for "${match.trim()}"._`);
        }
        const text = `${buildHeader(message)}\n\n${formatCategoryBlock(categories[0], byCategory.get(categories[0]), message.prefix)}`;
        return await message.send(text);
    }

    const [botName] = config.BOT_INFO.split(';');
    const header = buildHeader(message);
    const rows = buildMenuRows(categories, byCategory);

    try {
        return await message.client.sendMessage(message.jid, {
            text: `${header}\n\n_Tap the button below to choose a menu._`,
            footer: "Made with 🤍",
            title: botName || "Pivi",
            buttonText: "📋 Show Menu",
            sections: [{ title: "Select a Menu", rows }]
        }, { quoted: message.data });
    } catch (_) {
        const pollOptions = [
            ...categories.map((cat, i) => ({ displayText: `${i + 1}. ${cat} (${byCategory.get(cat).length})`, id: `menu ${cat}` })),
            { displayText: "0. all commands", id: "menu all" }
        ];
        return await message.send(`${header}\n\n*Select a menu:*`, {
            values: pollOptions,
            withPrefix: true,
            participates: [message.sender]
        }, "poll");
    }
});

System({
    on: "all",
    fromMe: isPrivate,
    dontAddCommandList: true
}, async (message) => {
    const selectedRowId = message.data?.message?.listResponseMessage?.singleSelectReply?.selectedRowId;
    if (!selectedRowId || !selectedRowId.startsWith("menu:")) return;

    const selected = selectedRowId.slice(5);
    const { categories, byCategory } = getCategorizedCommands();

    if (selected === "all") {
        return await message.reply(formatFullMenu(message, categories, byCategory));
    }

    const cmds = byCategory.get(selected);
    if (!cmds?.length) {
        return await message.reply(`_No commands found in "${selected}"._`);
    }
    return await message.reply(formatCategoryBlock(selected, cmds, message.prefix));
});

System({
    on: "text",
    fromMe: isPrivate,
    dontAddCommandList: true
}, async (message, match) => {
    const quotedId = message.reply_message?.id || message.reply_message?.key?.id;
    if (!quotedId) return;

    const raw = (message.body || match || message.text || "").trim();
    if (!/^\d+$/.test(raw)) return;

    let session = menuSessions.get(quotedId);
    if (!session) {
        const quotedText = message.reply_message?.text || message.reply_message?.caption || "";
        if (!quotedText.includes("Reply to this message with a number:")) return;
        session = { categories: getCategorizedCommands().categories };
    }

    const choice = Number(raw);
    const { categories } = session;
    const { byCategory } = getCategorizedCommands();

    if (choice === 0) {
        return await message.reply(formatFullMenu(message, categories, byCategory));
    }

    if (choice < 1 || choice > categories.length) {
        return await message.reply(`_Please reply with a number between 0 and ${categories.length}._`);
    }

    const selected = categories[choice - 1];
    const cmds = byCategory.get(selected) || [];
    return await message.reply(formatCategoryBlock(selected, cmds, message.prefix));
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
