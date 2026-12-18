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
   match = (match || "").trim();
   const qText = (m.reply_message?.text || "").trim();
   if (match && qText) match = `${match}\n${qText}`;
   else if (!match) match = qText;
   if (!match) return m.reply("_*need query !!*_\n_*eg: .chatgpt create a simple html page*_");
   try {
     const res = await chatgpt(match);
     return await m.send(res?.response || res || "_No response from AI._");
   } catch (e) {
     return await m.reply("_ChatGPT request failed. Please try again later._");
   }
});

System({
   pattern: 'gemini',
   fromMe: isPrivate,
   desc: 'Chat with gemini ai',
   type: 'ai',
}, async (message, match) => {
  const hasImage = Boolean(message.quoted && message.reply_message?.image);
  const promptText = (match || "").trim();
  const quotedText = (!hasImage && message.reply_message?.text) ? message.reply_message.text.trim() : "";
  let query = promptText;
  if (query && quotedText) query = `${query}\n${quotedText}`;
  else if (!query) query = quotedText || (hasImage ? "Describe this image" : "");

  if (!query) return message.reply("_*Need Prompt !!*_\n_*eg: .gemini who is iron man?*_\n_For image, reply to an image with a prompt._");
  try {
    const mediaPath = hasImage ? await message.reply_message.downloadAndSaveMedia() : null;
    const res = await gemini(query, mediaPath);
    return await message.send(res || "_No response from Gemini._");
  } catch (e) {
    return await message.reply("_Gemini request failed. Please try again later._");
  }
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
