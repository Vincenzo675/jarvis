/*------------------------------------------------------------------------------------------------------------------------------------------------------


Copyright (C) 2023 Vince.
Licensed under the  GPL-3.0 License;
you may not use this file except in compliance with the License.
Pivi - Vince 


------------------------------------------------------------------------------------------------------------------------------------------------------*/


const axios = require("axios");
const cheerio = require("cheerio");
const { System, isPrivate } = require("../lib/");
const { IronMan, getJson } = require('./client/');

System({
  pattern: 'ig',
  fromMe: isPrivate,
  desc: 'Instagram profile details',
  type: 'stalk',
}, async (m, match) => {
  const user = (match || "").trim().replace(/^@/, "");
  if (!user) return m.reply("*Need a username*\n_Example: .ig instagram_");
  if (typeof global.api === "string" && global.api) {
    try {
      const res = await getJson(global.api + 'stalk/ig?query=' + encodeURIComponent(user));
      const { status, msg } = res?.result || {};
      if (status === 200 && msg) {
        const cap = '\n'
          + '➤ *Username    :* ' + msg.username + '\n'
          + '➤ *Display Name:* ' + msg.displayName + '\n'
          + '➤ *Followers   :* ' + msg.followers + '\n'
          + '➤ *Following   :* ' + msg.following + '\n'
          + '➤ *Posts       :* ' + msg.posts + '\n\n'
          + '*Bio:*\n' + (msg.bio || '_No bio available_') + '\n';
        return await m.send({ url: msg.profilePic || 'https://cdn.pixabay.com/photo/2018/11/13/21/43/avatar-3814049_640.png' }, { caption: cap, quoted: m, footer: '*Made with <3*' }, "image");
      }
      if (msg) return m.reply(msg);
    } catch (_) {}
  }
  return m.reply("_Instagram profile lookup is currently unavailable._");
});


System({
    pattern: 'gitinfo',
    fromMe: isPrivate,
    desc: 'github user details',
    type: 'stalk',
}, async (message, match) => {
    const user = (match || "").trim().replace(/^@/, "");
    if (!user) return await message.reply("*_Need Github UserName_*");
    try {
      const { data } = await axios.get(`https://api.github.com/users/${encodeURIComponent(user)}`, {
        headers: { "User-Agent": "PiviBot/1.0" },
        timeout: 8000,
      });
      if (!data?.login) return await message.reply(`_GitHub user "${user}" not found._`);
      const GhUserPP = data.avatar_url || "https://graph.org/file/924bcf22ea2aab5208489.jpg";
      const userInfo = `\n⎔ *Username* : ${data.login} \n⎔ *Name* : ${data.name || "Not Available"} \n⎔ *Bio* : ${data.bio || "Not Available"} \n\n➭ *ID* : ${data.id}\n➭ *Followers* : ${data.followers}\n➭ *Following* : ${data.following}\n➭ *Type* : ${data.type}\n➭ *Company* : ${data.company || "Not Available"}\n➭ *Public Repos* : ${data.public_repos}\n➭ *Public Gists* : ${data.public_gists}\n➭ *Email* : ${data.email || "Not Available"}\n➭ *Twitter* : ${data.twitter_username || "Not Available"}\n➭ *Location* : ${data.location || "Not Available"}\n➭ *Blog* : ${data.blog || "Not Available"}\n➭ *Profile URL* : ${data.html_url}\n➭ *Created At* : ${data.created_at}\n\n`;
      return await message.send({ url: GhUserPP }, { caption: userInfo }, "image");
    } catch (_) {
      return await message.reply(`_GitHub user "${user}" not found._`);
    }
});

System({
  pattern: 'tkt',
  fromMe: isPrivate,
  desc: 'TikTok Stalk',
  type: 'stalk',
}, async (message, match) => {
  const username = (match || "").trim().replace(/^@/, "");
  if (!username) return await message.reply("*Need a TikTok username*");
  try {
    const response = await axios.get(IronMan(`ironman/stalk/tiktok?id=${encodeURIComponent(username)}`), { timeout: 8000 });
    const { user, stats } = response.data || {};
    if (user && stats) {
      const caption = `*⭑⭑⭑⭑ᴛɪᴋᴛᴏᴋ ꜱᴛᴀʟᴋ ʀᴇꜱᴜʟᴛ⭑⭑⭑⭑*\n\n`
        + `*➥ᴜꜱᴇʀɴᴀᴍᴇ:* ${user.uniqueId}\n`
        + `*➥ɴɪᴄᴋɴᴀᴍᴇ:* ${user.nickname}\n`
        + `*➥ʙɪᴏ:* ${user.signature || "N/A"}\n`
        + `*➥ᴠᴇʀɪꜰɪᴇᴅ:* ${user.verified}\n`
        + `*➥ꜰᴏʟʟᴏᴡᴇʀꜱ:* ${stats.followerCount}\n`
        + `*➥ꜰᴏʟʟᴏᴡɪɴɢ:* ${stats.followingCount}\n`
        + `*➥ʜᴇᴀʀᴛꜱ:* ${stats.heartCount}\n`
        + `*➥ᴠɪᴅᴇᴏꜱ:* ${stats.videoCount}`;
      return await message.send({ url: user.avatarLarger }, { caption }, "image");
    }
  } catch (_) {}
  try {
    const { data: html } = await axios.get(`https://www.tiktokstalk.com/user/${encodeURIComponent(username)}`, {
      headers: { "User-Agent": "Mozilla/5.0" },
      timeout: 8000,
    });
    const $ = cheerio.load(html);
    const uname = $(".user-info .title h1").text().trim();
    const fname = $(".user-info .title h2").text().trim();
    const bio = $(".user-info .description p").text().trim();
    const avatar = $(".user-info figure img").attr("src");
    const likes = $(".number-box .count:eq(0)").text().trim();
    const followers = $(".number-box .count:eq(1)").text().trim();
    const following = $(".number-box .count:eq(2)").text().trim();
    if (!uname && !fname) return await message.reply(`_TikTok user "${username}" not found._`);
    const caption = `*TikTok Stalk*\n\n• *Username:* ${uname || username}\n• *Name:* ${fname || "N/A"}\n• *Bio:* ${bio || "N/A"}\n• *Followers:* ${followers || "N/A"}\n• *Following:* ${following || "N/A"}\n• *Likes:* ${likes || "N/A"}`;
    if (avatar) return await message.send({ url: avatar }, { caption }, "image");
    return await message.reply(caption);
  } catch (_) {
    return await message.reply(`_Could not fetch TikTok profile for "${username}"._`);
  }
});

System({
    pattern: 'telegram',
    fromMe: isPrivate,
    desc: 'telegram profile details',
    type: 'stalk',
}, async (message, match) => {
    const user = (match || "").trim();
    if (!user) return await message.reply("*Need a username*\n_Example: .telegram @Telegram_");
    if (typeof global.api === "string" && global.api) {
      try {
        const res = await getJson(global.api + "stalk/telegram?query=" + encodeURIComponent(user));
        const result = res?.result;
        if (result?.userName) {
          return await message.reply({ url: result.profile }, { caption: `*User name :* ${result.userName}\n*Nick name :* ${result.nickName}\n*About :* ${result.about}\n*Via telegram :* ${result.telegram}`}, "image");
        }
      } catch (_) {}
    }
    try {
      const clean = user.replace(/^@/, "");
      const { data: html } = await axios.get(`https://t.me/${encodeURIComponent(clean)}`, { timeout: 8000 });
      const $ = cheerio.load(html);
      const title = $(".tgme_page_title span").text().trim();
      const desc = $(".tgme_page_description").text().trim();
      const extra = $(".tgme_page_extra").text().trim();
      const photo = $(".tgme_page_photo_image").attr("src");
      if (!title) return await message.reply(`_Telegram user "${clean}" not found._`);
      const cap = `*Telegram Profile*\n• *Name:* ${title}\n• *Username:* @${clean}\n${extra ? `• *Info:* ${extra}\n` : ""}${desc ? `• *About:* ${desc}` : ""}`;
      if (photo) return await message.send({ url: photo }, { caption: cap }, "image");
      return await message.reply(cap);
    } catch (_) {
      return await message.reply("_Could not fetch Telegram profile._");
    }
});


System({
  pattern: 'gm',
  fromMe: isPrivate,
  desc: 'Gmail profile details',
  type: 'stalk',
}, async (m, match) => {
  const email = (match || "").trim();
  if (!email) return m.reply("*Need an email*\n_Example: .gm user@gmail.com_");
  if (typeof global.api !== "string" || !global.api) return m.reply("_Gmail stalk service is unavailable._");
  try {
    const res = await getJson(`${global.api}stalk/gmail?query=${encodeURIComponent(email)}`);
    const p = res?.result;
    if (!p?.email) return m.reply("Profile not found.");
    const cap = '*Gmail stalk 🔮*\n\n' + Object.entries({
      Email: p.email, ID: p.googleID, Edit: p.lastEditProfile, Type: p.userTypes,
      Chat: p.googleChat?.customerID, Plus: p.googlePlus?.enterpriseUser,
      Maps: p.mapsData?.profilePage, IP: p.ipAddress, Cal: p.calendar
    }).filter(([_, v]) => v).map(([k, v]) => `*${k}:* ${v}`).join('\n');
    return await m.send({ url: p.photoProfile || 'https://cdn.pixabay.com/photo/2018/11/13/21/43/avatar-3814049_640.png' }, { caption: cap, quoted: m, footer: '*PIVI*' }, "image");
  } catch (_) {
    return m.reply("_Could not fetch Gmail profile._");
  }
});
