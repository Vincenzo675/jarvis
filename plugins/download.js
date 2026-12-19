/*------------------------------------------------------------------------------------------------------------------------------------------------------


Copyright (C) 2023 Vince.
Licensed under the  GPL-3.0 License;
you may not use this file except in compliance with the License.
Pivi - Vince 


------------------------------------------------------------------------------------------------------------------------------------------------------*/

const { System, isPrivate, config, toAudio, instaDL, aptoide, pinDl, spotifyMetaData, getPlaylistData, tiktokDl, spotifyAlbum } = require("../lib/");
const { extractUrlsFromText, sleep, getJson, isUrl, IronMan, getBuffer, resolveInstagramShare, isNeedResolve, lookupMime, sendTikTokResult } = require('./client/');

System({
    pattern: "(tbox|terabox)",
    fromMe: isPrivate,
    type: "download",
	desc: "download terabox file"
  }, async (msg, match) => {
	match = (await extractUrlsFromText(match || msg.reply_message?.text || ""))[0];
	if (!match || !match.includes("tera")) return msg.reply("*Reply to Terabox url or provide a Terabox url*");
	if (typeof global.api !== "string" || !global.api) return msg.reply("_Terabox download service is unavailable._");
	try {
	  const { result } = await (await fetch(global.api + "download/terabox?url=" + encodeURIComponent(match))).json();
	  if (!result?.length) return msg.reply("*No files found in this Terabox link*");
	  for (const { filename, downloadUrl } of result) {
		const { body } = await fetch(downloadUrl);
		await msg.reply({ stream: require('stream').Readable.fromWeb(body) }, {
			fileName: filename,
		    mimetype: lookupMime(filename),
		    caption: '*Enjoy brother 🤍*'
		}, 'document');
	  }
	  return msg;
	} catch (_) {
	  return msg.reply("*Failed to download from Terabox.*");
	}
});

System({
  pattern: 'spotify',
  fromMe: isPrivate,
  type: 'download',
  desc: 'Downloads song from Spotify'
}, async (message, match, m) => {
  const link = (await extractUrlsFromText(match || message.reply_message?.text || ''))[0];
  if (!link || !link.includes('spotify.com/')) return await message.reply("Give a valid Spotify *Url*");
  const formatTime = (ms) => {
    if (!ms) return "0:00";
    const totalSec = Math.floor(ms / 1000);
    const mins = Math.floor(totalSec / 60);
    const secs = String(totalSec % 60).padStart(2, "0");
    return `${mins}:${secs}`;
  };
  if (link.includes('/playlist/')) {
    const data = await getPlaylistData(link);
    if (!data || !data.tracks?.length) return await message.reply("*No tracks found in this Spotify playlist.*");
    const totalDurationMs = data.tracks.reduce((acc, t) => acc + (t.durationMs || 0), 0);
    const options = data.tracks.slice(0, 12).map((u) => {
      const duration = u.durationFormatted || formatTime(u.durationMs);
      const rawLabel = `*# Title :* ${u.title}\n*Author :* ${u.artist}\n*Duration :* ${duration}`;
      return {
        displayText: rawLabel.length > 98 ? `${rawLabel.slice(0, 94)}...` : rawLabel,
        id: `spotify ${u.spotifyUrl}`
      };
    });
    const pollHeader = [`*𝘚𝘱𝘰𝘵𝘪𝘧𝘺 𝘗𝘭𝘢𝘺𝘭𝘪𝘴𝘵*`, ``, `*▢ Title :* ${data.name}`, `*▢ Author :* ${data.owner}`, `*▢ Tracks :* ${data.totalTracksReturned}${data.totalTracksReturned > 12 ? " (Showing top 12)" : ""}`, `*▢ Duration :* ${data.totalDurationFormatted || formatTime(totalDurationMs)}`, data.description ? `*▢ Bio :* ${data.description}` : null, ``, `_Select a track below to download:_`].filter(line => line !== null).join("\n");
    return await message.send(
      pollHeader, {
        values: options,
        withPrefix: true,
        participates: [message.sender]
      }, "poll");
  } else if (link.includes('/album/')) {
    const album = await spotifyAlbum(link);
    if (!album || !album.tracks?.length) return await message.reply("*No tracks found in this Spotify album.*");
    const meta = (!album.title || !album.description) ? await spotifyMetaData(link).catch(() => null) : null;
    const title = album.title || meta?.title || "Unknown";
    const description = album.description || meta?.description;
    const totalDurationMs = album.tracks.reduce((acc, t) => acc + (t.duration || 0), 0);
    const options = album.tracks.slice(0, 12).map((u) => {
      const name = u.name.replace(/\s*\(From ".*?"\)/i, '');
      const rawLabel = `*# Title :* ${name}\n*Duration :* ${formatTime(u.duration)}`;
      return {
        displayText: rawLabel.length > 98 ? `${rawLabel.slice(0, 94)}...` : rawLabel,
        id: `spotify ${u.url}`
      };
    });
    const pollHeader = [`*𝘚𝘱𝘰𝘵𝘪𝘧𝘺 𝘈𝘭𝘣𝘶𝘮*`, ``, `*▢ Title :* ${title}`, `*▢ Tracks :* ${album.tracks.length}${album.tracks.length > 12 ? " (Showing top 12)" : ""}`, `*▢ Duration :* ${formatTime(totalDurationMs)}`, description ? `*▢ Bio :* ${description}` : null, ``, `_Select a track below to download:_`].filter(line => line !== null).join("\n");
    return await message.send(
      pollHeader, {
        values: options,
        withPrefix: true,
        participates: [message.sender]
      }, "poll");
  };
  const meta = await spotifyMetaData(link);
  if (!meta?.title) return await message.reply("*Could not fetch Spotify track metadata.*");
  let txt = `*_${meta.title}_*\n*_${meta.description || ""}_*\n\n\n\`\`\`1.⬢\`\`\` *audio*\n\`\`\`2.⬢\`\`\` *video*\n\n_*Send a number as a reply to download*_`;
  return await message.reply({ url: meta.thumbnail }, { caption: txt }, 'image');
});

System({
    pattern: "(ts|tg)",
    fromMe: isPrivate,
    type: "download",
    desc: "Download Sticker From Telegram"
}, async (message, match, client) => {
    match = match || message.reply_message?.text;
    if (!match) return await message.reply("_Enter a tg sticker url_\nEg: https://t.me/addstickers/Vc_me_dance_pack_by_fStikBot");
    const packid = match.split("/addstickers/")[1];
    if (!packid) return await message.reply("_Invalid tg sticker url_");
    const { result } = await getJson(`https://api.telegram.org/bot${config.TGTOKEN}/getStickerSet?name=${encodeURIComponent(packid)}`);
    if (!result) return await message.reply("_Sticker set not found_");
    if (result.stickers.some(s => s.is_animated)) return await message.reply("_Animated (.tgs) stickers are not supported_");
    const [packname, author] = config.STICKER_PACKNAME.split(";");
    const total = result.stickers.length;
    await message.reply(`*Pack :* ${result.title}\n*Total stickers :* ${total}\n_Sending as sticker pack..._`);
    const items = await Promise.all(result.stickers.map(async (s) => {
		await sleep(1500);
        const f = await getJson(`https://api.telegram.org/bot${config.TGTOKEN}/getFile?file_id=${s.file_id}`);
        return {
            data: `https://api.telegram.org/file/bot${config.TGTOKEN}/${f.result.file_path}`,
            emojis: [s.emoji || "😀"],
            packname,
            author
        };
    }));
    const chunks = [];
    for (let i = 0; i < items.length; i += 60) chunks.push(items.slice(i, i + 60));
    for (let i = 0; i < chunks.length; i++) {
        await message.reply({
                name: chunks.length > 1 ? `${result.title} ${i + 1}` : result.title,
                publisher: author || "Pivi",
                description: packname || result.title,
                stickers: chunks[i]
            }, 'stickerPack');
    }
    return await message.reply("Done 🤍");
});


System({
  pattern: '(apk|app)',
  fromMe: isPrivate,
  type: 'download',
  desc: 'Downloads and sends an app '
}, async (message, match, m) => {
	match = message.quoted ? message.reply_message.text : match;
	const isPackage = /^\w+(\.\w+)+$/.test(match);
	const result = isPackage ? [{ packageName: match }] : await aptoide.search(match, 12);
	if (!result.length) return await message.reply("_*No results found*_");
	if (result.length > 1) {
		const values = result.map((v, i) => ({ displayText: `*${i + 1}. ${v.name}*\n\n📦 ${v.packageName}\n\n${v.summary}`, id: `apk ${v.packageName}` }));
		return await message.send(`〔 *APP SEARCH* 〕\n\n🔎 *Query:* ${match}\n📦 *Found:* ${result.length} apps\n\n👇 _Select an app to get its APK_\n`, { values, onlyOnce: false, withPrefix: true, participates: [message.sender] }, "poll");
	};
	await message.send('*Downloading :* ' + result[0].packageName);
	const app = await aptoide.apk(result[0].packageName);
	return await message.reply({ url: app.apk }, { mimetype: 'application/vnd.android.package-archive', fileName: `${app.name}.apk`, caption: `*App Name:* ${app.name}\n*Package:* ${app.packageName}\n*Version:* ${app.versionName}`, quoted: message.data }, "document");
});

System({
    pattern: '(fb|facebook)',
    fromMe: isPrivate,
    type: 'download',
    desc: 'Download Facebook video'
}, async (message, text) => {
    var match = (await extractUrlsFromText(text || message.reply_message?.text || ""))?.[0];
    if (!match) return await message.reply("*Need a Facebook public media link*\n_Example: .fb_\n*NOTE: ONLY VIDEO LINK*");
    if (typeof global.api !== "string" || !global.api) return await message.reply("_Facebook downloader service is unavailable._");
    try {
      const { result } = await getJson(global.api + "download/facebook?url=" + encodeURIComponent(match)) || {};
      if (!result || (!result.hd && !result.sd)) return await message.reply("Could not fetch video. Please check the link.");
      if (!message.isGroup) return await message.sendFromUrl(result.sd || result.hd, { quoted: message.data });
      await message.send("Choose Quality", { values: [{ displayText: "HD", id: `sendurl ${result.hd || result.sd}` }, { displayText: "SD", id: `sendurl ${result.sd || result.hd}` }], onlyOnce: true, withPrefix: true, participates: [message.sender] }, "poll");
    } catch (_) {
      return await message.reply("_Could not fetch Facebook video._");
    }
});



System({
    pattern: 'pinterest',
    fromMe: isPrivate,
    type: "download",
    desc: "pinterest downloader"
}, async (message, text, m) => {
    let match = (await extractUrlsFromText(text || message.reply_message?.text))[0];
    if (!match) return await message.reply('_Please provide a pinterest *url*_');
    if (!isUrl(match)) return await message.reply("_Please provide a valid pinterest *url*");
    if (!match.includes("pin.it")) return await message.reply("_Please provide a valid pinterest *url*");
    const result = await pinDl(match);
    return await message.sendFromUrl(result.url, { caption: "_*downloaded 🤍*_" });
});

System({
    pattern: 'insta',
    fromMe: isPrivate,
    type: 'download',
    desc: 'instagram downloader',
}, async (message, match) => {
    let url = (await extractUrlsFromText(match || message.reply_message?.text))[0];
    if (!url) return await message.reply('Please provide an Instagram *url*'); 
    if (!isUrl(url)) return await message.reply("Please provide a valid Instagram *url*");
    if (!url.includes("instagram.com")) return await message.reply("*Please provide a valid Instagram url*");
	if (isNeedResolve(url)) url = await resolveInstagramShare(url);
    const result = await instaDL(url);
    if (!result || result.length === 0) return await message.reply("*Exᴀᴍᴘʟᴇ: .story username/link*");
    if(result.length === 1) return await message.sendFromUrl(result[0].url, { caption: "*done ♥️*", quoted: message });
    const options = result.map((u, index) => ({ displayText:`${index + 1}/${result.length}`, id: `sendurl ${u.url}` }));
    return await message.send("\n*Instagram downloader*\n", { values: options, withPrefix: true, participates: [message.sender] }, "poll");
});

System({
  pattern: "story",
  fromMe: isPrivate,
  type: "download",
  desc: "To download insta story",
}, async (message, match) => {
  match = match || message.reply_message?.text;
  if (!match) return await message.reply("*Exᴀᴍᴘʟᴇ: .story username/link*");
  if (!isUrl(match)) {
    try {
      const { media: result } = await getJson(IronMan("ironman/ig/story?user=" + encodeURIComponent(match))) || {};
      if (!result?.length) return await message.reply("*Exᴀᴍᴘʟᴇ: .story username/link*");
      if (result.length === 1) return await message.sendFromUrl(result[0], { caption: "*done ♥️*", quoted: message });
      const options = result.map((u, index) => ({ displayText:`${index + 1}/${result.length}`, id: `sendurl ${u}` }));
      if (message.isGroup) return await message.send("\n*Story downloader*\n", { values: options, withPrefix: true, participates: [message.sender] }, "poll");
      for (const media of result) {
        await message.sendFromUrl(media, { quoted: message.data });
      }
      return await message.reply("*done ♥️*");
    } catch (_) {
      return await message.reply("_Could not fetch Instagram story._");
    }
  }
  let url = (await extractUrlsFromText(match))[0];
  if (!url.includes("instagram.com")) return message.reply("_*Provide a valid Instagram story URL*_");
  if (isNeedResolve(url)) url = await resolveInstagramShare(url);
  const result = await instaDL(url);
  if (!result || result.length === 0) return await message.reply("*Exᴀᴍᴘʟᴇ: .story username/link*");
  if(result.length === 1) return await message.sendFromUrl(result[0].url, { caption: "*done ♥️*", quoted: message });
  const options = result.map((u, index) => ({ displayText:`${index + 1}/${result.length}`, id: `sendurl ${u.url}` }));
  return await message.send("\n*Story downloader*\n", { values: options, withPrefix: true, participates: [message.sender] }, "poll");
});

System ({
    pattern: 'gitdl',
    fromMe: isPrivate,
    desc: 'Repository Downloader',
    type: 'download',
}, async (message, match) => {
   match = (match || message.reply_message?.text || "").trim();
   const m = match.match(/(?:https|git)(?::\/\/|@)github\.com[/:]([^/:]+)\/([^/:\s#?]+?)(?:\.git)?(?:[/?#]|$)/i);
   if (!m) return await message.reply("*_Need A GitHub Repository Url_*\n_Example: .gitdl https://github.com/owner/repo_");
   const user = m[1];
   const repo = m[2].replace(/\.git$/i, "");
   const msg = await message.send("_*Downloading 🪲*_", { quoted: message.data });
   try {
     const zipUrl = `https://api.github.com/repos/${encodeURIComponent(user)}/${encodeURIComponent(repo)}/zipball`;
     const head = await fetch(zipUrl, { method: "HEAD", headers: { "User-Agent": "PiviBot/1.0" } });
     if (!head.ok) {
       return await msg.edit(`_Repository ${user}/${repo} not found or inaccessible._`);
     }
     const disp = head.headers.get("content-disposition") || "";
     const fileName = disp.match(/filename="?([^"]+)"?/i)?.[1] || `${repo}.zip`;
     await message.reply({ url: zipUrl }, { fileName, mimetype: "application/zip" }, "document");
     return await msg.edit("_*downloaded 🍓*_");
   } catch (_) {
     return await msg.edit("_Failed to download GitHub repository._");
   }
});

System({
    pattern: '(twitter|twdl)',
    fromMe: isPrivate,
    type: 'download',
    desc: 'Download Twitter video'
}, async (message, match, m) => {
    match = (message.quoted && message.reply_message?.text ? message.reply_message.text : match) || "";
    if (!match || (!match.includes('x.com') && !match.includes('twitter.com'))) return await message.send("_Need an X/Twitter media url_");
    const url = (await extractUrlsFromText(match))?.[0];
    if (!url) return await message.send("_Invalid X/Twitter url_");
    try {
      const fek = await getJson(IronMan(`ironman/dl/x?url=${encodeURIComponent(url)}`));
      if (!fek?.download) return await message.reply("_Could not fetch X/Twitter media._");
      return await message.sendFromUrl(fek.download);
    } catch (_) {
      return await message.reply("_Could not fetch X/Twitter media._");
    }
});

System({
    pattern: 'thread',
    fromMe: isPrivate,
    type: 'download',
    desc: 'Download threads media',
}, async (message, match) => {
    match = (message.quoted && message.reply_message?.text ? message.reply_message.text : match) || "";
    if (!match || !match.includes('threads')) return await message.send("_Need a threads media url_");
    const url = (await extractUrlsFromText(match.trim()))?.[0];
    if (!url) return await message.send("_Invalid Threads url_");
    try {
      const media = await getJson(IronMan(`ironman/dl/threads?url=${encodeURIComponent(url)}`)) || {};
      if (Array.isArray(media.video) && media.video.length) {
          for (const videoUrl of media.video) {
              await message.reply({ url: videoUrl }, { caption: "*Download🤍*" }, "video");
          }
          return message;
      }
      if (Array.isArray(media.image) && media.image.length) {
          for (const imageUrl of media.image) {
              await message.reply({ url: imageUrl }, { caption: "*Download🤍*" }, "image");
          }
          return message;
      }
      return await message.reply("_No media found in this Threads link._");
    } catch (_) {
      return await message.reply("_Could not fetch Threads media._");
    }
});

System({
	pattern: 'tiktok',
	fromMe: isPrivate,
	type: 'download',
	desc: 'Download TikTok video or image'
}, async (message, match, msg) => {
  match = (await extractUrlsFromText(match || message.reply_message?.text || ""))?.[0];
  if (!isUrl(match) || !match.includes("tiktok")) return message.reply("*Reply to TikTok URL or provide a TikTok URL*");
  try {
    const data = await tiktokDl(match);
    return await sendTikTokResult(message, data);
  } catch (_) {
    return message.reply("_Could not download TikTok media._");
  }
});

System({
    pattern: 'sendurl',
    fromMe: isPrivate,
    type: 'download',
    desc: 'Download url'
}, async (message, text) => {
    let match = await extractUrlsFromText(text);
    if (!match || !match.length) return await message.reply("*need a url*");
    let data = { key: { fromMe: false, participant: "0@s.whatsapp.net", remoteJid: "status@broadcast", id: message.client.generateMessageId() }, message: { extendedTextMessage: { "text": "\n*Made With Love 🤍*" }}};
    for (const imageUrl of match) {
        if (imageUrl) await message.sendFromUrl(imageUrl, { caption: "*Done ✨*", quoted: data });
    }
    return message;
});

System({
    pattern: 'snap',
    fromMe: isPrivate,
    type: 'download',
    desc: 'snap downloader'
}, async (message, match) => {
    const url = (await extractUrlsFromText(match || message.reply_message?.text || ""))?.[0];
    if (!url || !isUrl(url) || !url.includes("snapchat.com")) return await message.reply("*Please provide a valid Snapchat url*");
    if (typeof global.api !== "string" || !global.api) return await message.reply("_Snapchat downloader service is unavailable._");
    try {
      const { result: data } = await getJson(global.api + "download/snapchat?url=" + encodeURIComponent(url)) || {};
      if (!data || data.length === 0) return await message.reply("*No content found at the provided URL*");
      for (const imageUrl of data) {
          if (imageUrl?.url) await message.sendFromUrl(imageUrl.url, { quoted: message.data });
      }
      return await message.reply("*Done ✨*");
    } catch (_) {
      return await message.reply("_Could not fetch Snapchat media._");
    }
});
