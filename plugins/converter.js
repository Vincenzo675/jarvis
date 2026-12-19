/*------------------------------------------------------------------------------------------------------------------------------------------------------


Copyright (C) 2023 Vince.
Licensed under the  GPL-3.0 License;
you may not use this file except in compliance with the License.
Pivi - Vince 


------------------------------------------------------------------------------------------------------------------------------------------------------*/

const audioStore = new Map();
const fs = require('fs');
const axios = require('axios');
const sharp = require('sharp');
const ff = require('fluent-ffmpeg');
const { fromBuffer } = require('file-type');
const {
    config,
    System,
    isPrivate,
    toAudio,
    toVideo,
    sendUrl,
    webp2mp4,
    setData,
    getData,
    bgRemoval,
    translate,
    makeUrl,
    upscaleImage
} = require("../lib/");
const { 
    trim,
    getJson,
    IronMan,
    addAudio,
    postJson,
    removeBg,
    getBuffer,
    AddMp3Meta,
    extractUrlsFromText
} = require("./client/"); 
const fancy = require('./client/fancy');
const file = './plugins/client/black.jpg';


System({
    pattern: "mp3",
    fromMe: isPrivate,
    desc: "mp3 converter",
    type: "converter",
}, async (message, match) => {
    const types = ["videoMessage", "audioMessage", "documentMessage", "albumMessage"];
    if (!(types.includes(message.type) || (message.quoted && types.includes(message.reply_message.type)))) return await message.reply("_Reply to audio or video_");
    const list = message.quoted && message.reply_message.type === "albumMessage" ? (message.store.album.get(message.reply_message.id) || []) : [types.includes(message.type) ? message : message.reply_message];
    if (!list.length) return await message.reply("_Album media not found_");
    const [firstName, author, image] = config.AUDIO_DATA.split(";");
    for (const m of list) {
        const { buff, mime } = await message.client.save(m);
        if (!mime.startsWith('video/') && !mime.startsWith('audio/')) continue;
        const audioResult = await toAudio(buff);
        const aud = await AddMp3Meta(audioResult, await getBuffer(image), { title: firstName, body: author });
        await message.reply(aud, { mimetype: 'audio/mpeg' }, "audio");
    };
    return true;
});

System({
    pattern: "ptv",
    fromMe: isPrivate,
    desc: "video into pvt converter",
    type: "converter",
}, async (message) => {
   const types = ["videoMessage", "documentMessage", "albumMessage"];
   if (!(types.includes(message.type) || (message.quoted && types.includes(message.reply_message.type)))) return message.reply("_*Reply to a video*_");
   const list = message.quoted && message.reply_message.type === "albumMessage" ? (message.store.album.get(message.reply_message.id) || []) : [types.includes(message.type) ? message : message.reply_message];
   if (!list.length) return await message.reply("_Album media not found_");
   for (const m of list) {
       const { buff, mime } = await message.client.save(m);
       if (!mime.startsWith('video/')) continue;
       await message.reply(buff, { ptv: true }, "video");
   };
   return true;
});

System({
    pattern: "wawe",
    fromMe: isPrivate,
    desc: "audio into wave",
    type: "converter",
}, async (message) => {
   if (!message.quoted || !message.reply_message?.audio && !message.reply_message?.video) return await message.reply("_Reply to an audio/video_");
   let media = await toAudio(await message.reply_message.download(), "opus");
   return await message.send(media, { mimetype: 'audio/mpeg', ptt: true, quoted: message.data }, "audio");
});

System({
    pattern: "mp4",
    fromMe: isPrivate,
    desc: "Changes sticker to Video",
    type: "converter",
}, async (message) => {
    if (!message.reply_message?.sticker) return await message.reply("_Reply to a sticker_");
    if (!message.reply_message.isAnimatedSticker) return await message.reply("_Reply to an animated sticker message_");
    const data = await message.store.loadMessage(message.jid, message.reply_message.id);
    const audio = data?.message?.audioStickerMessage?.message?.stickerMessage?.audioMessage || data?.message?.stickerMessage?.audioMessage;
    let buffer = await webp2mp4(await message.reply_message.download());
    if (audio) {
        const { buff } = await message.client.save({ message: { audioMessage: audio } });
        buffer = await addAudio(buffer, buff, 'video');
    };
    return await message.send(buffer, {}, "video");
});

System({
    pattern: 'black',
    fromMe: isPrivate,
    desc: 'make audio into black video',
    type: "converter"
}, async (message) => {
    if (!message.reply_message?.audio) return await message.send("_Reply to an audio message_");
    let audio = await message.reply_message.download();
    const out = await addAudio(file, audio, 'image');
    return await message.send(out, {}, "video");
});

System({
    pattern: "fancy",
    fromMe: isPrivate,
    desc: "converts text to fancy text",
    type: "converter",
 }, (async (message, match) => {    
    if (!match && !message.reply_message.message) return await message.reply('\n*Fancy text*\n\n*Example:*\n*reply to a text and : fancy 7*\n*or*\n*use : fancy hy 5*\n\n'+String.fromCharCode(8206).repeat(4001)+fancy.list('Text here',fancy));
    const id = match.match(/\d/g)?.join('')
     try {
        if (id === undefined && !message.quoted){
            return await message.reply(fancy.list(match, fancy));
        }
        return await message.reply(fancy.apply(fancy[parseInt(id)-1], message.reply_message.text || match.replace(id,'')))    
    } catch {
        return await message.reply('_*No such style :(*_')
     }
 }));

System({
    pattern: 'doc',
    desc: "convert media to document",
    type: 'converter',
    fromMe: isPrivate
}, async (message, match) => {
    match = (match || "converted media").replace(/[^A-Za-z0-9]/g,'-');
    const types = ["imageMessage", "videoMessage", "audioMessage", "albumMessage"];
    if (!(message.image || message.video || (message.quoted && types.includes(message.reply_message.type)))) return message.send("_*Reply to a video/audio/image message!*_");
    const list = message.quoted && message.reply_message.type === "albumMessage" ? (message.store.album.get(message.reply_message.id) || []) : [(message.image || message.video) ? message : message.reply_message];
    if (!list.length) return await message.reply("_Album media not found_");
    for (const [i, m] of list.entries()) {
        const { buff } = await message.client.save(m);
        const { ext, mime } = await fromBuffer(buff);
        await message.reply(buff, { mimetype: mime, fileName: match + (list.length > 1 ? "-" + (i + 1) : "") + "." + ext }, "document");
    };
    return true;
});

System({
    pattern: "url",
    fromMe: isPrivate,
    desc: "make media into url",
    type: "converter",
}, async (message, match) => {
    const types = ["imageMessage", "videoMessage", "audioMessage", "stickerMessage", "albumMessage"];
    if (!(types.includes(message.type) || (message.quoted && types.includes(message.reply_message.type)))) return await message.reply('*Reply to image,video,audio,sticker*');
    return await sendUrl(message);
});

System({
    pattern: "rbg", 
    fromMe: isPrivate,
    desc: "To remove bg", 
    type: "converter",
}, async (message, match) => {
    if (match && match.includes("key")) {
      await setData(message.user.id, match.split(":")[1].trim(), "true", "removeBg");
      return message.reply("*Key added successfully. Now you can use rbg.*");
    }
    const types = ["imageMessage", "documentMessage", "albumMessage"];
    if (!(types.includes(message.type) || (message.quoted && types.includes(message.reply_message.type)))) return message.reply("*Reply to an image*");
    const db = await getData(message.user.id);
    const list = message.quoted && message.reply_message.type === "albumMessage" ? (message.store.album.get(message.reply_message.id) || []) : [types.includes(message.type) ? message : message.reply_message];
    if (!list.length) return await message.reply("_Album media not found_");
    for (const m of list) {
        const { buff, mime } = await message.client.save(m);
        if (!mime.startsWith('image/')) continue;
        let out;
        try { out = await bgRemoval(buff, mime); } catch { out = false; };
        if (!out) {
            if (!db?.removeBg) return message.reply(`*Free server is busy right now. Get an API key to use this command. Sign in to remove.bg and get an API key. After that, use* \n\n *${message.prefix} rbg key: _your API key_* \n\n Sign in here: https://www.remove.bg/dashboard#api-key`);
            const tmp = `./rbg_${Date.now()}.${mime.split('/')[1]}`;
            fs.writeFileSync(tmp, buff);
            out = await removeBg(tmp, db.removeBg.message);
            fs.unlinkSync(tmp);
            if (!out) { await message.reply("*Error in api key or can't upload to remove.bg*"); continue; };
        };
        await message.reply(out, {}, "image");
    };
    return true;
});

System({
    pattern: "trim",
    fromMe: isPrivate,
    desc: "to trim audio/video",
    type: "converter",
}, async (message, text) => {
    const types = ["videoMessage", "audioMessage", "documentMessage", "albumMessage"];
    if (!(types.includes(message.type) || (message.quoted && types.includes(message.reply_message.type)))) return message.reply("*Reply to a video/audio e.g. _.trim 0:00,1:10*");
    if (!text) return message.reply("*Need query to trim e.g.: _.trim 0:00,1:10*");
    const parts = text.split(',').map(part => part.trim());
    const numberRegex = /^-?\d+(:\d+)?$/;
    const areValidNumbers = parts.every(part => numberRegex.test(part));
    if (!areValidNumbers) return message.reply("*Please check your format. The correct format is .trim 0:00,1:10*");
    const list = message.quoted && message.reply_message.type === "albumMessage" ? (message.store.album.get(message.reply_message.id) || []) : [types.includes(message.type) ? message : message.reply_message];
    if (!list.length) return await message.reply("_Album media not found_");
    for (const m of list) {
        const { buff, mime } = await message.client.save(m);
        if (mime.startsWith('video/')) {
            const output = await trim(buff, parts[0], parts[1]);
            if (!output) return message.reply("*Please check your format. The correct format is .trim 0:00,1:10*"); 
            await message.reply(output, {}, "video");
        } else if (mime.startsWith('audio/')) {
            const out = await addAudio(file, buff, 'image');
            const output = await trim(out, parts[0], parts[1]);
            if (!output) return message.reply("*Please check your format. The correct format is .trim 0:00,1:10*");
            await message.reply(output, { mimetype: "audio/mp4" }, "audio");
        };
    };
    return true;
});

System({
  pattern: "trt",
  fromMe: isPrivate,
  desc: "change language",
  type: "converter",
}, async (message, match) => {
  if(message.quoted && message.reply_message.text && match) match = message.reply_message.text + ";" + match;
  if(message.quoted && message.reply_message.text && !match) match = message.reply_message.text;
  if (!match) return await message.reply("_provide text to translate *eg: i am fine;es*_");
  const idx = match.lastIndexOf(";");
  const text = idx == -1 ? [match] : [match.slice(0, idx), match.slice(idx + 1)];
  const language = (text[1] || config.LANG || "en").trim();
  const result = await translate(text[0], language);
  return await message.reply(result || "_failed to translate_");
});

const MAX_UPSCALE_DIM = 4096;

async function validateImageBuffer(data) {
    if (!Buffer.isBuffer(data) || !data.length) return null;
    try {
        const meta = await sharp(data, { animated: false }).metadata();
        if (!meta?.width || !meta?.height) return null;
        return { buffer: data, width: meta.width, height: meta.height };
    } catch (_) {
        return null;
    }
}

async function fetchValidatedImage(val, timeoutMs = 25000) {
    if (Buffer.isBuffer(val)) return await validateImageBuffer(val);
    if (typeof val === 'string' && /^https?:\/\//i.test(val)) {
        try {
            const res = await axios.get(val, { responseType: 'arraybuffer', timeout: timeoutMs });
            return await validateImageBuffer(Buffer.from(res.data));
        } catch (_) {
            return null;
        }
    }
    return null;
}

async function tryExternalUpscalers(jpegBuff, inMeta, scale) {
    const providers = [
        async () => {
            let timer;
            try {
                const out = await Promise.race([
                    upscaleImage(jpegBuff, scale),
                    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), 15000); })
                ]);
                return await validateImageBuffer(out);
            } finally {
                clearTimeout(timer);
            }
        },
        async () => {
            const form = new FormData();
            form.append('image', new Blob([new Uint8Array(jpegBuff)], { type: 'image/jpeg' }), 'image.jpg');
            form.append('scale', String(scale === 4 ? 4 : 2));
            const res = await fetch('https://api2.pixelcut.app/image/upscale/v1', {
                method: 'POST',
                body: form,
                headers: {
                    Accept: 'application/json',
                    Referer: 'https://pixelcut.app/',
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36'
                },
                signal: AbortSignal.timeout(12000)
            });
            if (!res.ok) return null;
            const ctype = res.headers.get('content-type') || '';
            if (ctype.startsWith('image/')) return await validateImageBuffer(Buffer.from(await res.arrayBuffer()));
            const json = await res.json().catch(() => null);
            return await fetchValidatedImage(json?.result_url || json?.url, 15000);
        },
        async () => {
            const targetW = Math.min(inMeta.width * scale, MAX_UPSCALE_DIM);
            const targetH = Math.min(inMeta.height * scale, MAX_UPSCALE_DIM);
            const form = new FormData();
            form.append('image_file', new Blob([new Uint8Array(jpegBuff)], { type: 'image/jpeg' }), 'image.jpg');
            form.append('name', String(Math.floor(1e6 + Math.random() * 9e8)));
            form.append('desiredWidth', String(targetW));
            form.append('desiredHeight', String(targetH));
            form.append('outputFormat', 'png');
            form.append('compressionLevel', 'None');
            form.append('anime', 'False');
            const res = await fetch('https://api.upscalepics.com/upscale-to-size', {
                method: 'POST',
                body: form,
                headers: {
                    Accept: 'application/json',
                    Origin: 'https://upscalepics.com',
                    Referer: 'https://upscalepics.com/',
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36'
                },
                signal: AbortSignal.timeout(12000)
            });
            if (!res.ok) return null;
            const json = await res.json().catch(() => null);
            return await fetchValidatedImage(json?.bgRemoved || json?.result_url || json?.url, 15000);
        },
        async () => {
            const res = await axios.post(
                'https://lexica.qewertyy.dev/upscale',
                { image_data: jpegBuff.toString('base64'), format: 'binary' },
                { responseType: 'arraybuffer', timeout: 12000 }
            );
            return await validateImageBuffer(Buffer.from(res.data));
        }
    ];

    for (const runProvider of providers) {
        try {
            const img = await runProvider();
            if (img && img.width >= inMeta.width && img.height >= inMeta.height) {
                return { ...img, mode: 'AI' };
            }
        } catch (_) {}
    }
    return null;
}

async function localSharpUpscale(rawBuff, inMeta, scale) {
    let targetW = inMeta.width * scale;
    let targetH = inMeta.height * scale;
    const maxEdge = Math.max(targetW, targetH);
    if (maxEdge > MAX_UPSCALE_DIM) {
        const ratio = MAX_UPSCALE_DIM / maxEdge;
        targetW = Math.max(1, Math.round(targetW * ratio));
        targetH = Math.max(1, Math.round(targetH * ratio));
    }
    const pipeline = sharp(rawBuff, { animated: false })
        .rotate()
        .resize({ width: targetW, height: targetH, kernel: sharp.kernel.lanczos3, fit: 'fill' })
        .sharpen({ sigma: 1.1, m1: 0.5, m2: 2.0 });
    let out = await pipeline.clone().png({ compressionLevel: 6 }).toBuffer();
    if (out.length > 10 * 1024 * 1024) {
        out = await pipeline.jpeg({ quality: 94, mozjpeg: true }).toBuffer();
    }
    const validated = await validateImageBuffer(out);
    return validated ? { ...validated, mode: 'HD' } : null;
}

async function upscaleMediaBuffer(rawBuff, scale = 2) {
    if (!Buffer.isBuffer(rawBuff) || !rawBuff.length) return null;
    try {
        const { data: jpegBuff, info: inMeta } = await sharp(rawBuff, { animated: false })
            .rotate()
            .jpeg({ quality: 95 })
            .toBuffer({ resolveWithObject: true });
        if (!inMeta?.width || !inMeta?.height) return null;
        const result = (await tryExternalUpscalers(jpegBuff, inMeta, scale)) || (await localSharpUpscale(rawBuff, inMeta, scale));
        if (!result) return null;
        return { ...result, inWidth: inMeta.width, inHeight: inMeta.height };
    } catch (_) {
        return null;
    }
}

System({
    pattern: "(upscale|hd)", 
    fromMe: isPrivate,
    desc: "To upscale image", 
    type: "converter",
}, async (message, match) => {
    const types = ["imageMessage", "documentMessage", "albumMessage", "stickerMessage"];
    if (!(types.includes(message.type) || (message.quoted && types.includes(message.reply_message?.type)))) {
        return await message.reply("*Reply to an image*");
    }
    const list = message.quoted && message.reply_message?.type === "albumMessage"
        ? (message.store.album.get(message.reply_message.id) || [])
        : [types.includes(message.type) ? message : message.reply_message];
    if (!list.length) return await message.reply("_Album media not found_");

    const requestedScale = parseInt((match || "").trim(), 10);
    const scale = requestedScale === 4 ? 4 : 2;
    let processed = 0;

    for (const m of list) {
        const saved = await message.client.save(m).catch(() => null);
        const mime = saved?.mime || "";
        if (!saved?.buff || (!mime.startsWith('image/') && mime !== 'application/octet-stream')) continue;
        processed++;
        const msg = await message.reply("_Upscaling image, please wait..._").catch(() => null);
        const out = await upscaleMediaBuffer(saved.buff, scale);
        if (!out) {
            try {
                if (msg?.edit) await msg.edit("*Error occurred while upscaling the image*");
                else await message.reply("*Error occurred while upscaling the image*");
            } catch (_) {}
            continue;
        }
        const caption = `*Upscaled (${out.mode})* • ${out.inWidth}x${out.inHeight} → ${out.width}x${out.height}`;
        try {
            await message.reply(out.buffer, { caption }, "image");
        } catch (_) {
            await message.send(out.buffer, { caption }, "image");
        }
        try {
            if (msg?.edit) await msg.edit("*Upscaled image*");
        } catch (_) {}
    }
    if (!processed) return await message.reply("*Reply to a valid image*");
    return true;
});


System({
    pattern: "mix",
    fromMe: isPrivate,
    desc: "mix video and audio",
    type: "converter",
}, async (message, match) => {
    const types = ["audioMessage", "videoMessage", "imageMessage", "documentMessage", "albumMessage"];
    if (!(types.includes(message.type) || (message.quoted && types.includes(message.reply_message.type)))) return await message.reply("*🎵 Add Audio:* Reply to an *audio* with this command, then send a *video or image* with this command as caption (or reply to one) to mix them. Reply to another audio to change it.");
    const list = message.quoted && message.reply_message.type === "albumMessage" ? (message.store.album.get(message.reply_message.id) || []) : [types.includes(message.type) ? message : message.reply_message];
    if (!list.length) return await message.reply("_Album media not found_");
    for (const m of list) {
        const { buff, mime } = await message.client.save(m);
        if (mime.startsWith('audio/')) {
            audioStore.set(message.user.id, buff);
            return await message.reply("✅ Audio saved. Now send a *video or image* with this command as caption, or reply to one.");
        };
        if (!mime.startsWith('video/') && !mime.startsWith('image/')) continue;
        const audio = audioStore.get(message.user.id);
        if (!Buffer.isBuffer(audio) || !audio.length) return await message.reply("⚠️ No audio saved. Reply to an *audio* with this command first.");
        const out = await addAudio(buff, audio, mime.startsWith('video/') ? 'video' : 'image');
        await message.send(out, {}, "video");
    };
    return true;
});
