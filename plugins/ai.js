/*------------------------------------------------------------------------------------------------------------------------------------------------------


Copyright (C) 2023 Vince.
Licensed under the  GPL-3.0 License;
you may not use this file except in compliance with the License.
Pivi - Vince 


------------------------------------------------------------------------------------------------------------------------------------------------------*/

const { System, isPrivate, chatgpt, gemini, toAudio } = require("../lib/");
const { elevenlabs } = require("./client/");

System({
    pattern: "chatgpt",
    fromMe: isPrivate,
    desc: "ai chatgpt",
    type: "ai",
}, async (m, match) => {
   match = match || m.reply_message?.text;
   if (match && m.quoted && match !== m.reply_message?.text) match += "\n" + m.reply_message.text;
   if (!match) return m.reply("_*need query !!*_\n_*eg: .chatgpt create a simple html page*_");
   const res = await chatgpt(match);
   return await m.send(res.response);
});

System({
   pattern: 'gemini',
   fromMe: isPrivate,
   desc: 'Chat with gemini ai',
   type: 'ai',
}, async (message, match) => {
  match = match || message.reply_message.text;
  if (!(match || message.quoted) || (message.quoted && !message.reply_message.image)) return message.reply("_*Need Prompt !!*_\n_*eg: .gemini who is iron man?*_\n _For image you have to Reply to an image and also give a prompt_");
  const path = message.quoted && message.reply_message?.image ? await message.reply_message.downloadAndSaveMedia() : null;
  const res = await gemini(match, path);
  return await message.send(res);
});

System({
  pattern: "tts",
  fromMe: isPrivate,
  desc: "generate ai voice",
  type: "ai"
}, async (message, match) => {
  match = match || message.reply_message?.text;
  if (!match) return await message.send("*_need text_*\n_example: .tts hello_");
  const audioData = await elevenlabs(match);
  if (!audioData) return await message.send(`_*please upgrade your api key*_\n_get key from http://docs.elevenlabs.io/api-reference/quick-start/introduction_\n_example_\n\nsetvar ELEVENLABS: your key\n_or update your config.js manually_`);
  try {
    const pttAudio = await toAudio(audioData, "opus");
    return await message.reply(pttAudio, { mimetype: "audio/ogg; codecs=opus", ptt: true }, "audio");
  } catch (_) {
    return await message.send(audioData, { mimetype: "audio/mpeg", ptt: true }, "audio");
  }
});
