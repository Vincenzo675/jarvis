const axios = require("axios");
const { proto, generateWAMessageFromContent, prepareWAMessageMedia } = require("./bailys");

async function prepareMedia(client, media) {
  if (!media) return null;
  try {
    if (Buffer.isBuffer(media)) {
      const prepared = await prepareWAMessageMedia({ image: media }, { upload: client.waUploadToServer });
      return prepared?.imageMessage ? { imageMessage: prepared.imageMessage } : null;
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
        const prepared = await prepareWAMessageMedia(
          { video: { url: cleanUrl }, gifPlayback: isGif },
          { upload: client.waUploadToServer }
        );
        return prepared?.videoMessage ? { videoMessage: prepared.videoMessage } : null;
      }
      const prepared = await prepareWAMessageMedia(
        { image: { url: cleanUrl } },
        { upload: client.waUploadToServer }
      );
      return prepared?.imageMessage ? { imageMessage: prepared.imageMessage } : null;
    }
  } catch (_) {}
  return null;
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

function makeInteractiveProto(IM, fields) {
  return {
    body: IM?.Body?.create ? IM.Body.create({ text: fields.body }) : { text: fields.body },
    footer: IM?.Footer?.create ? IM.Footer.create({ text: fields.footer }) : { text: fields.footer },
    header: IM?.Header?.create ? IM.Header.create(fields.header) : fields.header,
    nativeFlowMessage: IM?.NativeFlowMessage?.create
      ? IM.NativeFlowMessage.create({ buttons: fields.buttons, messageParamsJson: "" })
      : { buttons: fields.buttons, messageParamsJson: "" },
    ...(fields.contextInfo ? { contextInfo: fields.contextInfo } : {}),
  };
}

class CtaButtonBuilder {
  constructor() {
    this._title = "";
    this._subtitle = "";
    this._body = "";
    this._footer = "";
    this._buttons = [];
    this._media = null;
    this._contextInfo = null;
    this._currentSelectionIndex = -1;
    this._currentSectionIndex = -1;
  }
  setTitle(title) { this._title = title; return this; }
  setSubtitle(subtitle) { this._subtitle = subtitle; return this; }
  setBody(body) { this._body = body; return this; }
  setFooter(footer) { this._footer = footer; return this; }
  setMedia(media) { this._media = media; return this; }
  contextInfo(info) { this._contextInfo = info; return this; }
  addReply(display_text = "", id = "") {
    this._buttons.push({ name: "quick_reply", buttonParamsJson: JSON.stringify({ display_text, id }) });
    return this;
  }
  addCopy(display_text = "", copy_code = "") {
    this._buttons.push({ name: "cta_copy", buttonParamsJson: JSON.stringify({ display_text, copy_code }) });
    return this;
  }
  addUrl(display_text = "", url = "") {
    this._buttons.push({ name: "cta_url", buttonParamsJson: JSON.stringify({ display_text, url, merchant_url: url }) });
    return this;
  }
  addSelection(title) {
    this._buttons.push({ name: "single_select", buttonParamsJson: JSON.stringify({ title, sections: [] }) });
    this._currentSelectionIndex = this._buttons.length - 1;
    this._currentSectionIndex = -1;
    return this;
  }
  makeSections(title = "") {
    if (this._currentSelectionIndex === -1) throw new Error("Create a selection first");
    const params = JSON.parse(this._buttons[this._currentSelectionIndex].buttonParamsJson);
    params.sections.push({ title, rows: [] });
    this._currentSectionIndex = params.sections.length - 1;
    this._buttons[this._currentSelectionIndex].buttonParamsJson = JSON.stringify(params);
    return this;
  }
  makeRow(header = "", title = "", description = "", id = "") {
    if (this._currentSelectionIndex === -1 || this._currentSectionIndex === -1) {
      throw new Error("Create a selection and section first");
    }
    const params = JSON.parse(this._buttons[this._currentSelectionIndex].buttonParamsJson);
    params.sections[this._currentSectionIndex].rows.push({ header, title, description, id });
    this._buttons[this._currentSelectionIndex].buttonParamsJson = JSON.stringify(params);
    return this;
  }
  async run(jid, client, quoted = {}) {
    const mediaMsg = await prepareMedia(client, this._media);
    const IM = proto?.Message?.InteractiveMessage;
    const header = {
      title: this._title || "",
      subtitle: this._subtitle || "",
      hasMediaAttachment: !!mediaMsg,
      ...(mediaMsg || {}),
    };
    const interactiveObj = makeInteractiveProto(IM, {
      body: this._body || "",
      footer: this._footer || "Pivi",
      header,
      buttons: this._buttons,
      contextInfo: this._contextInfo,
    });
    const interactiveMessage = IM?.create ? IM.create(interactiveObj) : interactiveObj;

    const msgContent = {
      viewOnceMessage: {
        message: {
          messageContextInfo: {
            deviceListMetadata: {},
            deviceListMetadataVersion: 2,
          },
          interactiveMessage,
        },
      },
    };
    const wrapped = proto?.Message?.fromObject ? proto.Message.fromObject(msgContent) : msgContent;
    const msgs = await generateWAMessageFromContent(jid, wrapped, {
      quoted,
      userJid: client.user?.id,
    });

    const primaryName = this._buttons.some((b) => b.name === "single_select")
      ? "single_select"
      : (this._buttons[0]?.name || "quick_reply");

    try {
      await client.relayMessage(jid, msgs.message, {
        messageId: msgs.key.id,
        additionalNodes: [
          {
            tag: "biz",
            attrs: {},
            content: [
              {
                tag: "interactive",
                attrs: { type: "native_flow", v: "1" },
                content: [{ tag: "native_flow", attrs: { name: primaryName } }],
              },
            ],
          },
        ],
      });
    } catch (_) {
      await client.relayMessage(jid, msgs.message, {
        messageId: msgs.key.id,
      });
    }
    return msgs;
  }
}

function createCtaButton() {
  return new CtaButtonBuilder();
}

async function sendNCarousel(message, text = "", footer = "", media = null, buttons = [], copy = [], urls = [], list = [], quoted = null, contextInfo = null) {
  const builder = new CtaButtonBuilder()
    .setBody(text)
    .setFooter(footer || "Pivi")
    .setMedia(media);

  if (contextInfo) builder.contextInfo(contextInfo);
  builder._buttons = buildDynamicButtons({ buttons, copy, urls, list });
  return builder.run(message.jid, message.client, quoted || message.data);
}

async function sendButtonCta(message, messages = [], quoted = null, options = {}) {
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
    first[7] || quoted,
    options?.contextInfo || null
  );
}

module.exports = {
  CtaButtonBuilder,
  createCtaButton,
  sendButtonCta,
  sendNCarousel,
  buildDynamicButtons,
  prepareMedia,
};
