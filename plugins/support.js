/*------------------------------------------------------------------------------------------------------------------------------------------------------


Copyright (C) 2023 Vince.
Licensed under the  GPL-3.0 License;
you may not use this file except in compliance with the License.
Pivi - Vince 


------------------------------------------------------------------------------------------------------------------------------------------------------*/

const { System, isPrivate } = require("../lib/");
const { getJson } = require('./client/');

System({
    pattern: "allplugin",
    fromMe: isPrivate,
    desc: "To get all plugin of pivi",
    type: "support"
}, async (message) => {
    return await message.reply('*Find Your Favourite Plugins*\n\n*Browse plugins, copy your favourite, and install it. You can also add your own plugins!*\n\n*Explore and Sign Up:*\n\nhttps://jarvis-md.vercel.app/plugins');
});


System({
    pattern: "repo",
    fromMe: isPrivate,
    desc: "the bot repo link",
    type: "support"
}, async (message) => {
    try {
        const data = await getJson("https://api.github.com/repos/Vincenzo675/jarvis");
        if (!data || data.message === "Not Found") {
            return await message.reply("_Repository details are currently unavailable._");
        }
        const text = `\n${data.description || ""}\n\n\n▢ *Stars:* ${data.stargazers_count ?? 0}\n▢ *Forks:* ${data.forks_count ?? 0}\n▢ *Watchers:* ${data.watchers_count ?? 0}\n▢ *Language:* ${data.language || "JavaScript"}\n▢ *Open Issues:* ${data.open_issues_count ?? 0}\n\n*Repo:* ${data.html_url || "https://github.com/Vincenzo675/jarvis"}\n*Deploy:* https://jarvis-md.vercel.app/\n`;
        return await message.send(text);
    } catch (_) {
        return await message.reply("_Could not fetch repository details right now._");
    }
});
