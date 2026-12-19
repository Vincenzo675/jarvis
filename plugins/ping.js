/*------------------------------------------------------------------------------------------------------------------------------------------------------


Copyright (C) 2023 Vince.
Licensed under the  GPL-3.0 License;
you may not use this file except in compliance with the License.
Pivi - Vince 


------------------------------------------------------------------------------------------------------------------------------------------------------*/

const { performance } = require("perf_hooks");
const { System, isPrivate, bot } = require("../lib/");  

System({
    pattern: "(ping|speed)",
    fromMe: isPrivate,
    type: "misc",
    desc: "To check ping",
}, async (message) => {
    const start = performance.now();
    let latency = null;

    if (typeof message.client?.query === "function") {
        try {
            await message.client.query(
                {
                    tag: "iq",
                    attrs: {
                        to: global.Baileys?.S_WHATSAPP_NET || "@s.whatsapp.net",
                        type: "get",
                        xmlns: "w:p",
                    },
                    content: [{ tag: "ping", attrs: {} }],
                },
                5000
            );
            latency = performance.now() - start;
        } catch (_) {}
    }

    if (latency === null) {
        const fallbackStart = performance.now();
        if (typeof message.client?.sendPresenceUpdate === "function") {
            try {
                await message.client.sendPresenceUpdate("available", message.chat);
            } catch (_) {}
        }
        latency = performance.now() - fallbackStart;
    }

    const ms = Math.max(1, Math.round(latency));
    const text = `*☇ ꜱᴩᷨᴇͦᴇͭᴅ ☁ :* ${ms} *ᴍꜱ*`;
    try {
        return await message.reply(text);
    } catch (_) {
        return await message.send(text);
    }
});

System({
    pattern: "(vv|view)",
    fromMe: true,
    type: "whatsapp",
    desc: "get view ones message"
}, async (message) => {
   if (!message.reply_message.viewones) return await message.reply("_*Reply to a view once*_");
   return await message.client.forwardMessage(message.chat, message.reply_message.data, { readViewOnce: true, quoted: message.data });
});

System({
   pattern: "reboot",
   fromMe: true,
   desc: "to reboot your bot",
   type: "server",
}, async (message, match) => {
    await message.reply('_Rebooting..._');
    bot.restart();
    return message;
});
