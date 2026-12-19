/*------------------------------------------------------------------------------------------------------------------------------------------------------


Copyright (C) 2023 Vince.
Licensed under the  GPL-3.0 License;
you may not use this file except in compliance with the License.
Pivi - Vince 


------------------------------------------------------------------------------------------------------------------------------------------------------*/


const { System, isPrivate, bing, bingSearch } = require("../lib/");


System({
  pattern: 'img',
  fromMe: isPrivate,
  desc: 'Search google images',
  type: 'search',
}, async (message, match) => {
  let [query, count] = (match || "").split(',').map(item => item.trim());
  let imageCount = count ? parseInt(count, 10) || 5 : 5;
  if (!query) return await message.reply("*Need a Query*\n_Example: .img ironman, 5_");
  let msg = await message.send(`Downloading ${imageCount} images of *${query}*`);
  try {
    let urls = await bing(query, { limit: imageCount });
    if (!urls?.length) return await msg.edit("*No images found*");
    await message.send(urls.map(u => ({ image: { url: u.image }, caption: u.title })), "album");
    return await msg.edit("*Downloaded*");
  } catch (_) {
    return await msg.edit("*Image search failed.*");
  }
});

System({
    pattern: '(bing|bg)',
    fromMe: isPrivate,
    type: "search",
    desc: "Bing searcher"
}, async (message, match) => {
  if (!match) return await message.reply("*Need a query to search*\n_Example: who is iron man_");
  try {
    let result = await bingSearch(match);
    if (!result?.length) return await message.reply("*Can't find, try again with more info*");
    return await message.reply(`*⬢ Title :* ${result[0].title}\n\n*⬢ Description :* ${result[0].description}\n\n*⬢ Link :* ${result[0].link}`);
  } catch (_) {
    return await message.reply("*Bing search failed.*");
  }
});
