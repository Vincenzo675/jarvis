const axios = require("axios");
const { proto, generateWAMessageFromContent, prepareWAMessageMedia } = require("./bailys");

async function prepareMedia(client, media) {
  if (!media) return { img: null, video: null };
  try {
    if (Buffer.isBuffer(media)) {
      const img = await prepareWAMessageMedia({ image: media }, { upload: client.waUploadToServer });
      return { img, video: null };
    }
    if (typeof media === "string" && /^https?:\/\//i.test(media)) {
      const cleanUrl = media.replace(/&gif/g, "");
      const isGif = media.includes("&gif");
      let isVideo = isGif || /\.(mp4|mov|mkv|webm)(\?|$)/i.test(cleanUrl);
      if (!isVideo) {
        try {
          const head = await axios.head(cleanUrl, { timeout: 5000 });
          const ct = head.headers?.["content-type"] || "";
          if (/^video\//i.test(ct)) isVideo = true;
        } catch (_) {}
      }
      if (isVideo) {
        const video = await prepareWAMessageMedia(
          { video: { url: cleanUrl }, gifPlayback: isGif },
          { upload: client.waUploadToServer }
        );
        return { img: null, video };
      }
      const img = await prepareWAMessageMedia(
        { image: { url: cleanUrl } },
        { upload: client.waUploadToServer }
      );
      return { img, video: null };
    }
  } catch (_) {}
  return { img: null, video: null };
}

function buildDynamicButtons({ buttons = [], copy = [], urls = [], list = [] }) {
  const result = [];
  for (const btn of buttons) {
    if (!btn) continue;
    result.push({
      name: "quick_reply",
      buttonParamsJson: JSON.stringify({
        display_text: btn[0] || "",
        id: btn[1] || "",
      }),
    });
  }
  for (const cpy of copy) {
    if (!cpy) continue;
    result.push({
      name: "cta_copy",
      buttonParamsJson: JSON.stringify({
        display_text: cpy[0] || "",
        copy_code: cpy[1] || "",
      }),
    });
  }
  for (const u of urls) {
    if (!u) continue;
    result.push({
      name: "cta_url",
      buttonParamsJson: JSON.stringify({
        display_text: u[0] || "",
        url: u[1] || "",
        merchant_url: u[1] || "",
      }),
    });
  }
  for (const l of list) {
    if (!l) continue;
    result.push({
      name: "single_select",
      buttonParamsJson: JSON.stringify({
        title: l[0] || "",
        sections: l[1] || [],
      }),
    });
  }
  return result;
}

async function sendNCarousel(message, text = "", footer = "", media = null, buttons = [], copy = [], urls = [], list = [], quoted = null) {
  const client = message.client;
  const jid = message.jid;
  const { img, video } = await prepareMedia(client, media);
  const dynamicButtons = buildDynamicButtons({ buttons, copy, urls, list });

  const interactiveMessage = {
    body: { text: text || "" },
    footer: { text: footer || "Pivi" },
    header: {
      hasMediaAttachment: !!(img?.imageMessage || video?.videoMessage),
      imageMessage: img?.imageMessage || null,
      videoMessage: video?.videoMessage || null,
    },
    nativeFlowMessage: {
      buttons: dynamicButtons,
      messageParamsJson: "",
    },
  };

  const messageContent = proto.Message.fromObject({
    viewOnceMessage: {
      message: {
        messageContextInfo: {
          deviceListMetadata: {},
          deviceListMetadataVersion: 2,
        },
        interactiveMessage,
      },
    },
  });

  const msgs = await generateWAMessageFromContent(jid, messageContent, {
    quoted: quoted || message.data,
  });

  await client.relayMessage(jid, msgs.message, {
    messageId: msgs.key.id,
  });
  return msgs;
}

async function sendButtonCta(message, messages = [], quoted = null) {
  const first = messages[0] || [];
  return sendNCarousel(
    message,
    first[0] || "",
    first[1] || "",
    first[2] || null,
    first[3] || [],
    first[4] || [],
    first[5] || [],
    first[6] || [],
    first[7] || quoted
  );
}

module.exports = { sendButtonCta, sendNCarousel, buildDynamicButtons, prepareMedia };
