/*------------------------------------------------------------------------------------------------------------------------------------------------------


Copyright (C) 2023 Vince.
Licensed under the  GPL-3.0 License;
you may not use this file except in compliance with the License.
Pivi - Vince 


------------------------------------------------------------------------------------------------------------------------------------------------------*/

const axios = require("axios");
const {
    gtts,
    isJid,
    System,
    config,
    toAudio,
    isPrivate 
} = require("../lib/");
const { isUrl, extractUrlsFromText } = require('./client/');
  
  
System({
    pattern: "wm",
    fromMe: isPrivate,
    desc: "wame generator",
    type: "misc",
}, async (message, match) => {
    if (!message.quoted) return message.reply("_*Reply to a user*_");
    let sender = message.reply_message?.sender || message.mention?.[0] || message.text;
    if (!isJid(sender)) return message.reply("*Can't find number*");
    return await message.reply('https://wa.me/' + sender.split('@')[0]);
});


System({
  pattern: 'ss',
  fromMe: true,
  desc: 'Takes a screenshot of a website',
  type: 'misc',
}, async (message, match) => {
  let url = (await extractUrlsFromText(match || message.reply_message?.text || ""))[0];
  if (!url) return await message.reply(`*Please provide a URL*`);
  if (!isUrl(url)) return await message.reply(`*Please provide a valid URL*`);
  const candidates = [
    ...(typeof global.api === "string" && global.api ? [global.api + "tools/ssweb?q=" + encodeURIComponent(url)] : []),
    `https://image.thum.io/get/width/1280/crop/800/noanimate/${url}`,
    `https://s0.wp.com/mshots/v1/${encodeURIComponent(url)}?w=1280`,
  ];
  for (const shotUrl of candidates) {
    try {
      const res = await axios.get(shotUrl, { responseType: "arraybuffer", timeout: 12000 });
      if (res.status === 200 && res.data && String(res.headers?.["content-type"] || "").startsWith("image/")) {
        return await message.send(Buffer.from(res.data), { caption: `*Screenshot of ${url}*` }, "image");
      }
    } catch (_) {}
  }
  try {
    const ml = await axios.get("https://api.microlink.io", {
      params: { url, screenshot: true, meta: false },
      timeout: 12000,
    });
    const mlUrl = ml.data?.data?.screenshot?.url;
    if (mlUrl) return await message.sendFromUrl(mlUrl, { caption: `*Screenshot of ${url}*` });
  } catch (_) {}
  return await message.reply("_Could not capture screenshot right now._");
});

  System({
      pattern: "save", 
      fromMe: true,
      desc: "used to save messages", 
      type: "misc",
  }, async (message) => {
     if (!message.quoted) return;
     return await message.client.forwardMessage(message.user.jid, message.reply_message.data);
  });


System({
    pattern: 'whois',
    fromMe: isPrivate,
    desc: 'to find who is',
    type: 'whatsapp',
}, async (message, match) => {
    const num = (match || '').replace(/[^0-9]/g, '');
    let user = message.mention?.jid?.[0]
        || (message.quoted ? message.reply_message.sender : (num ? `${num}@s.whatsapp.net` : ''))
        || (message.isPm ? message.jid : '');
    if (!user) return message.reply('_Reply to someone or mention_\n*Example:* .whois @user');

    let [pp, name] = await Promise.all([message.getPP(user), message.store.getName(user)]);
    let [statusObj] = await message.client.fetchStatus(user).catch(() => ([{ status: 'private' }]));
    let aboutText = (statusObj?.status && statusObj.status.status) || 'private';
    let setAtDate = statusObj?.status && statusObj.status.setAt;
    let formattedSetAt = setAtDate ? new Date(setAtDate).toLocaleString('en-US', { year: 'numeric', month: 'long', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }) : 'Not available';
    
    const business = await message.client.getBusinessProfile(user).catch(() => null);
    const isBusiness = !!(business && business.wid);

    let caption = `*Name:* ${name}\n`;
    caption += `*About:* ${aboutText}\n*About Set Date:* ${formattedSetAt}\n`;
    caption += `*WhatsApp:* https://wa.me/${user.split('@')[0]}\n`;
    caption += `*Account Type:* ${isBusiness ? 'Business 💼' : 'Personal 👤'}`;

    if (isBusiness) {
        const toTime = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
        const hours = (business.business_hours?.business_config || []).map(d => {
            if (d.mode === 'open_24h') return `${d.day_of_week}: 24 hours`;
            if (d.mode === 'appointment_only') return `${d.day_of_week}: by appointment`;
            return `${d.day_of_week}: ${toTime(d.open_time)} - ${toTime(d.close_time)}`;
        }).join('\n');

        caption += `\n\n*── Business Info ──*`;
        if (business.category) caption += `\n*Category:* ${business.category}`;
        if (business.description) caption += `\n*Description:* ${business.description}`;
        if (business.address) caption += `\n*Address:* ${business.address}`;
        if (business.email) caption += `\n*Email:* ${business.email}`;
        if (business.website?.length) caption += `\n*Website:* ${business.website.join('\n')}`;
        if (business.business_hours?.timezone) caption += `\n*Timezone:* ${business.business_hours.timezone}`;
        if (hours) caption += `\n*Hours:*\n${hours}`;
    }

    return await message.send({ url: pp }, { caption, quoted: message }, 'image');
});
  
  System({
      pattern: 'textos',
      fromMe: isPrivate,
      desc: 'It converts text to sound.',
      type: 'converter'
  }, async (message, match) => {
      let input = (match || "").trim();
      const quotedText = (message.reply_message?.text || "").trim();
      if (!input && !quotedText) return await message.reply('_Need Text!_\n_Example: .textos Hello_\n_.textos Hello {en}_');
      let LANG = (config.LANG || "en").toLowerCase();
      const lang = input.match(/\{([a-z-]+)\}/i);
      if (lang) {
        input = input.replace(lang[0], '').trim();
        LANG = lang[1].toLowerCase();
      }
      const textToSpeak = input || quotedText;
      if (!textToSpeak) return await message.reply('_Need Text!_\n_Example: .textos Hello_');
      try {
        const response = await gtts(textToSpeak, LANG);
        const audio = await toAudio(response, 'opus');
        return await message.reply(audio, { mimetype: 'audio/ogg; codecs=opus', ptt: true }, "audio");
      } catch (_) {
        return await message.reply('_Failed to generate speech. Check the language code or try again._');
      }
  });
  
