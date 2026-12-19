/*------------------------------------------------------------------------------------------------------------------------------------------------------


Copyright (C) 2023 Vince.
Licensed under the  GPL-3.0 License;
you may not use this file except in compliance with the License.
Pivi - Vince 


------------------------------------------------------------------------------------------------------------------------------------------------------*/


const {
    yts,
    System,
    config,
    YtInfo,
    toAudio,
    youtube,
    isPrivate,
} = require('../lib/');
const { isUrl, getBuffer, AddMp3Meta, extractUrlsFromText } = require('./client/');



const sentYtIds = new Set();

function rememberYtMsg(sent) {
    const id = sent?.key?.id || sent?.id;
    if (id) {
        sentYtIds.add(id);
        if (sentYtIds.size > 200) sentYtIds.delete(sentYtIds.values().next().value);
    }
    return sent;
}

System({
      pattern: '(video|ytv)',
      fromMe: isPrivate,
      type: 'download',
      desc: 'YouTube video downloader'
}, async (message, match) => {
    match = match || message.reply_message?.text;
    if (!match) return await message.reply('Give a YouTube video *Url* or *Query*');
    try {
      const matchUrl = (await extractUrlsFromText(match))?.[0];
      if (matchUrl && isUrl(matchUrl)) {
          const { title, url } = await youtube(matchUrl, "video");
          await message.reply(`_*downloading ${title}*_`);
          return await message.send({ url }, { caption: '*made with 🤍*', quoted: message.data }, 'video');
      } else {
          const result = await yts(match);
          if (!result?.length) return await message.reply("No YouTube videos found");
          const data = await youtube(result[0].url, "video");
          await message.reply(`_*downloading ${data.title}*_`);
          return await message.send({ url: data.url }, { caption: '*made with 🤍*', quoted: message.data }, 'video');
      }
    } catch (_) {
      return await message.reply("_Failed to download YouTube video._");
    }
});

System({
      pattern: '(yta|song)',
      fromMe: isPrivate,
      type: 'download',
      desc: 'YouTube audio downloader'
}, async (message, match) => {
      match = match || message.reply_message?.text;
      if (!match) return await message.reply('Give a YouTube video *Url* or *Query*');
      try {
        const matchUrl = (await extractUrlsFromText(match))?.[0];
        if (matchUrl && isUrl(matchUrl)) {
            const { url } = await youtube(matchUrl);
            const { title, author, thumbnail } = await YtInfo(matchUrl);
            await message.reply("_*" + "downloading " + title + "*_");
            const aud = await AddMp3Meta(await toAudio(await getBuffer(url)), await getBuffer(thumbnail), { title: title, body: author });
            return await message.reply(aud, { mimetype: 'audio/mpeg' }, "audio");
        } else {
            const results = await yts(match);
            if (!results?.length) return await message.reply("No YouTube videos found");
            const { title, author, thumbnail, url } = results[0];
            await message.reply("_*" + "downloading " + title + "*_");
            const aud = await AddMp3Meta(await toAudio(await getBuffer((await youtube(url)).url)), await getBuffer(thumbnail), { title: title, body: author?.name || author || "Unknown" });
            return await message.reply(aud, { mimetype: 'audio/mpeg' }, "audio");
        }
      } catch (_) {
        return await message.reply("_Failed to download YouTube audio._");
      }
});

System({
    pattern: 'play',
    fromMe: isPrivate,
    desc: 'YouTube video player',
    type: 'download',
}, async (message, match) => {
      if (!match) return await message.reply('_Give a *Query* to play the song or video_');
      if (isUrl(match)) {
          let matchUrl = (await extractUrlsFromText(match))[0];
          const yt = await YtInfo(matchUrl);
          let txt = `*_${yt.title}_*\n\n\n\`\`\`1.⬢\`\`\` *audio*\n\`\`\`2.⬢\`\`\` *video*\n\n_*Send a number as a reply to download*_`;
          return rememberYtMsg(await message.reply({ url : yt.thumbnail }, { caption: txt }, 'image'));
      } else {
          const results = await yts(match);
          if (!results?.length) return await message.reply("No YouTube videos found");
          const yt = results[0];
          let txt = `*_${yt.title}_*\n\n\n\`\`\`1.⬢\`\`\` *audio*\n\`\`\`2.⬢\`\`\` *video*\n\n_*Send a number as a reply to download*_`;
          return rememberYtMsg(await message.reply({ url : yt.image }, { caption: txt }, 'image'));
      }
});
  
  System({
    on: 'text',
    fromMe: isPrivate,
    allowBot: true,
    dontAddCommandList: true,
  }, async (message) => {
    if (sentYtIds.has(message.id) || !message.quoted) return false;
    const quotedText = message.reply_message?.text || message.reply_message?.caption || "";
    if (!quotedText.includes('⬢')) return false;
    const choice = (message.body || "").trim();
    if (choice !== '1' && choice !== '2') return false;
    const query = quotedText.split('\n')[0].replace(/[*_]/g, '').trim();
    if (!query) return false;
    const results = await yts(query);
    if (!results?.length) return await message.reply("No YouTube videos found");
    const ytItem = results[0];
    if (choice === '1') {
      const msg = rememberYtMsg(await message.send(`_*Now playing : ${ytItem.title} 🎶*_`));
      const data = config.AUDIO_DATA.split(';');
      const aud = await AddMp3Meta(await toAudio(await getBuffer((await youtube(ytItem.url)).url), 'mp3'), await getBuffer(data[2]), { title: data[0], body: data[1] });
      return rememberYtMsg(await message.reply(aud, { mimetype: 'audio/mpeg', quoted: msg }, "audio"));
    }
    const q = rememberYtMsg(await message.send(`_*Now playing : ${ytItem.title} 🎶*_`));
    return rememberYtMsg(await message.send(
      await getBuffer((await youtube(ytItem.url, "video")).url), { caption: `_*${ytItem.title}*_`, quoted: q }, 'video'));
  });
  
  System({
       pattern: 'yts',
       fromMe: isPrivate,
       desc: "yt search",
       type: "search",
  }, async (message, match) => {
      if (!match) return await message.reply('Please provide an *Query or Url*');    
      if (isUrl(match)) {
        let matchUrl = (await extractUrlsFromText(match))[0];
        const yt = await YtInfo(matchUrl);
        return rememberYtMsg(await message.reply({ url: yt.thumbnail }, { caption: `*_${yt.title}_*\n\n\n\`\`\`1.⬢\`\`\` *audio*\n\`\`\`2.⬢\`\`\` *video*\n\n_*Send a number as a reply to download*_` }, 'image'));
      } else {
        const result = (await yts(match) || []).slice(0, 12);
        if (!result.length) return await message.reply("No YouTube videos found");
        if (result.length === 1) {
          const yt = result[0];
          return rememberYtMsg(await message.reply({ url: yt.image }, { caption: `*_${yt.title}_*\n\n\n\`\`\`1.⬢\`\`\` *audio*\n\`\`\`2.⬢\`\`\` *video*\n\n_*Send a number as a reply to download*_` }, 'image'));
        }
        const options = result.map((u) => ({ displayText: `${u.title}`, id: `play ${u.url}` }));
        return await message.send(`*YouTube Search*\n\n*Query:* ${match}`, { values: options, withPrefix: true, participates: [message.sender] }, "poll");
      }
  });
