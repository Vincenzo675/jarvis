/*------------------------------------------------------------------------------------------------------------------------------------------------------


Copyright (C) 2023 Vince.
Licensed under the  GPL-3.0 License;
you may not use this file except in compliance with the License.
Pivi - Vince 


------------------------------------------------------------------------------------------------------------------------------------------------------*/

const plugins = require("../lib/system");
const { System, isPrivate, config } = require("../lib");
const { proto, generateWAMessageFromContent, prepareWAMessageMedia } = require("../lib/bailys");
const os = require("os");
const { uptime } = os;
const { version } = require('../package.json');
const { isUrl, clockString } = require('./client/');

const menuSessions = new Map();
const MAX_MENU_SESSIONS = 100;

function normalizeCategory(type) {
    const t = (type || "misc").toLowerCase();
    return t === "tool" ? "tools" : t;
}

const READ_MORE = String.fromCharCode(8206).repeat(4001);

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

function formatCategoryBlock(cat, cmds, prefix = "") {
    const icon = getCategoryIcon(cat);
    let block = `╭─「 ${icon} *\`${cat.toUpperCase()}\`* 」\n`;
    for (const { cmd, desc, badges = "" } of cmds) {
        block += `│ • *${prefix}${cmd}*${badges}${desc ? ` — _${desc}_` : ""}\n`;
    }
    block += `╰────`;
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

function buildCategoryListText(message, categories, byCategory) {
    let menu = `${buildHeader(message)}\n${READ_MORE}\n╭─「 *\`M E N U\`* 」\n`;
    categories.forEach((cat, i) => {
        const num = String(i + 1).padStart(2, "0");
        const label = cat.charAt(0).toUpperCase() + cat.slice(1);
        menu += `│ • *${num}.* ${getCategoryIcon(cat)} ${label} _(${byCategory.get(cat).length})_\n`;
    });
    menu += `│ • *00.* 📜 All Commands (${message.prefix || "."}allmenu)\n╰────\n_💡 Reply with a number (e.g. 1) to open a menu_`;
    return menu;
}

async function sendMenuList(message) {
    const { categories, byCategory } = getCategorizedCommands();
    const rows = categories.map((cat, i) => ({
        header: "",
        title: `${String(i + 1).padStart(2, "0")}. ${getCategoryIcon(cat)} ${cat.toUpperCase()} MENU`,
        description: `${byCategory.get(cat).length} commands`,
        id: `menu:${cat}`
    }));
    rows.push({
        header: "",
        title: "00. 📜 ALL COMMANDS",
        description: "Show every command in all categories",
        id: "menu:all"
    });

    try {
        const interactiveMessage = {
            body: { text: "╭─「 *`M E N U  L I S T`* 」\n│ • Tap below and select a category\n╰────" },
            footer: { text: "Pivi • Select 1 menu" },
            header: { hasMediaAttachment: false },
            nativeFlowMessage: {
                buttons: [
                    {
                        name: "single_select",
                        buttonParamsJson: JSON.stringify({
                            title: "📋 Select Category",
                            sections: [{ title: "Menu Categories", rows }]
                        })
                    }
                ],
                messageParamsJson: "",
            },
        };

        const messageContent = proto.Message.fromObject({
            viewOnceMessage: {
                message: {
                    messageContextInfo: {
                        deviceListMetadata: {},
                        deviceListMetadataVersion: 2,
                    },
                    interactiveMessage,
                },
            },
        });

        const msgs = await generateWAMessageFromContent(message.jid, messageContent, {
            quoted: message.data,
        });

        await message.client.relayMessage(message.jid, msgs.message, {
            messageId: msgs.key.id,
        });
        saveMenuSession(msgs, categories);
        return msgs;
    } catch (_) {
        const menu = buildCategoryListText(message, categories, byCategory);
        const url = config.BOT_INFO.split(';')[2] || "";
        const cleanUrl = url.replace(/&gif/g, '');
        const isGif = url.includes('&gif');

        let sent;
        if (isUrl(cleanUrl)) {
            const options = isGif ? { gifPlayback: true, caption: menu } : { caption: menu };
            sent = await message.sendFromUrl(cleanUrl, options);
        } else {
            sent = await message.send(menu);
        }
        saveMenuSession(sent, categories);
        return sent;
    }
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
    if (filterType === "list") {
        return await sendMenuList(message);
    }

    const { categories, byCategory } = getCategorizedCommands(filterType);

    if (filterType) {
        if (!categories.length) {
            return await message.reply(`_No category found for "${match.trim()}"._`);
        }
        const text = `${buildHeader(message)}\n\n${formatCategoryBlock(categories[0], byCategory.get(categories[0]), message.prefix)}`;
        return await message.send(text);
    }

    const url = config.BOT_INFO.split(';')[2] || "";
    const cleanUrl = url.replace(/&gif/g, '');
    const isGif = url.includes('&gif');

    try {
        let img = null;
        let video = null;
        if (isUrl(cleanUrl)) {
            const isVideo = isGif || /\.(mp4|mov|mkv|webm)(\?|$)/i.test(cleanUrl);
            if (isVideo) {
                video = await prepareWAMessageMedia({ video: { url: cleanUrl }, gifPlayback: isGif }, { upload: message.client.waUploadToServer });
            } else {
                img = await prepareWAMessageMedia({ image: { url: cleanUrl } }, { upload: message.client.waUploadToServer });
            }
        }

        const interactiveMessage = {
            body: { text: buildHeader(message) },
            footer: { text: "Pivi • Select an option below" },
            header: {
                hasMediaAttachment: !!(img?.imageMessage || video?.videoMessage),
                imageMessage: img?.imageMessage || null,
                videoMessage: video?.videoMessage || null,
            },
            nativeFlowMessage: {
                buttons: [
                    {
                        name: "quick_reply",
                        buttonParamsJson: JSON.stringify({
                            display_text: "📋 Show Menu",
                            id: "menu:list"
                        })
                    },
                    {
                        name: "quick_reply",
                        buttonParamsJson: JSON.stringify({
                            display_text: "📜 All Commands",
                            id: "menu:all"
                        })
                    }
                ],
                messageParamsJson: "",
            },
        };

        const messageContent = proto.Message.fromObject({
            viewOnceMessage: {
                message: {
                    messageContextInfo: {
                        deviceListMetadata: {},
                        deviceListMetadataVersion: 2,
                    },
                    interactiveMessage,
                },
            },
        });

        const msgs = await generateWAMessageFromContent(message.jid, messageContent, {
            quoted: message.data,
        });

        await message.client.relayMessage(message.jid, msgs.message, {
            messageId: msgs.key.id,
        });
        saveMenuSession(msgs, categories);
        return msgs;
    } catch (_) {
        return await sendMenuList(message);
    }
});

System({
    pattern: 'menulist',
    fromMe: isPrivate,
    dontAddCommandList: true
}, async (message) => sendMenuList(message));

System({
    pattern: 'allmenu',
    fromMe: isPrivate,
    dontAddCommandList: true
}, async (message) => {
    const { categories, byCategory } = getCategorizedCommands();
    return await message.reply(formatFullMenu(message, categories, byCategory));
});

System({
    on: "all",
    fromMe: isPrivate,
    dontAddCommandList: true
}, async (message) => {
    const msgContent = message.data?.message;
    let selectedId = msgContent?.listResponseMessage?.singleSelectReply?.selectedRowId
        || msgContent?.templateButtonReplyMessage?.selectedId
        || msgContent?.buttonsResponseMessage?.selectedButtonId;

    if (!selectedId && msgContent?.interactiveResponseMessage?.nativeFlowResponseMessage?.paramsJson) {
        try {
            const parsed = JSON.parse(msgContent.interactiveResponseMessage.nativeFlowResponseMessage.paramsJson);
            selectedId = parsed?.id;
        } catch (_) {
            return;
        }
    }

    if (!selectedId || !selectedId.startsWith("menu:")) return;

    const selected = selectedId.slice(5);
    if (selected === "list") return await sendMenuList(message);

    const { categories, byCategory } = getCategorizedCommands();
    if (selected === "all") {
        return await message.reply(formatFullMenu(message, categories, byCategory));
    }

    const cmds = byCategory.get(selected);
    if (!cmds?.length) return await message.reply(`_No commands found in "${selected}"._`);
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
        if (!quotedText.toLowerCase().includes("reply with a number")) return;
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
