/*------------------------------------------------------------------------------------------------------------------------------------------------------


Copyright (C) 2023 Vince.
Licensed under the  GPL-3.0 License;
you may not use this file except in compliance with the License.
Pivi - Vince 


------------------------------------------------------------------------------------------------------------------------------------------------------*/

const axios = require("axios");
const cheerio = require("cheerio");
const { System, isPrivate, mediafireDl } = require("../lib/");
const { extractUrlsFromText } = require('./client/');

async function mediafireFallback(url) {
    const cleanPath = url.replace(/^https?:\/\/(www\.)?mediafire\.com\//i, "");
    const { data } = await axios.get(
        `https://www-mediafire-com.translate.goog/${cleanPath}?_x_tr_sl=en&_x_tr_tl=fr&_x_tr_hl=en&_x_tr_pto=wapp`,
        { headers: { "User-Agent": "Mozilla/5.0" }, timeout: 10000 }
    );
    const $ = cheerio.load(data);
    const link = ($("#downloadButton").attr("href") || $("#download_link > a.retry").attr("href") || "").trim();
    if (!link) return [];
    const name = $("div.dl-info > div.intro div.filename").text().trim() || "mediafire-file";
    const size = $("div.dl-info > ul.details li:first-child span").text().trim() || "";
    return [{ name, link, mime: "application/octet-stream", size }];
}

System({
    pattern: "mediafire",
    fromMe: isPrivate,
    desc: "MediaFire downloader",
    type: "download"
}, async (message, match) => {
    match = match || message.reply_message?.text;
    if (!match) return await message.reply("_Provide a MediaFire URL._");
    const mediafireUrl = (await extractUrlsFromText(match))?.[0];
    if (!mediafireUrl || !mediafireUrl.includes("mediafire")) return await message.reply("_It's not a valid MediaFire URL._");
    try {
        let result = await mediafireDl(mediafireUrl).catch(() => []);
        if (!Array.isArray(result) || !result.length) {
            result = await mediafireFallback(mediafireUrl);
        }
        if (!result.length) return await message.reply("_Could not extract download link from MediaFire._");
        for (const documentData of result) {
            const downloadMessage = await message.reply(`_*Downloading --> ${documentData.name}*_`);
            await message.send({
                url: documentData.link
            }, {
                mimetype: documentData.mime || "application/octet-stream",
                fileName: documentData.name,
                fileSize: documentData.size,
                quoted: downloadMessage
            }, "document");
            await downloadMessage.edit("_*Download complete!*_");
        }
        return message;
    } catch (_) {
        return await message.reply("_Failed to download from MediaFire._");
    }
});
