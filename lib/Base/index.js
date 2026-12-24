require("../../config");

if (process.env.RECYCLE_MINUTES === undefined) {
  process.env.RECYCLE_MINUTES = "0";
}

const bailys = require("../bailys");
const { patchSocketFactory } = require("./socketPatch");
patchSocketFactory(bailys);

const { Client } = require("./Base");
const { Message } = require("./Message");
const handleMod = require("./Handle");
const origHandle = handleMod.Handle;

handleMod.Handle = async function (message, ...rest) {
  const msgContent = message?.data?.message;
  if (msgContent) {
    let btnId =
      msgContent.buttonsResponseMessage?.selectedButtonId ??
      msgContent.templateButtonReplyMessage?.selectedId ??
      msgContent.listResponseMessage?.singleSelectReply?.selectedRowId ??
      null;

    if (!btnId && msgContent.interactiveResponseMessage?.nativeFlowResponseMessage?.paramsJson) {
      try {
        const parsed = JSON.parse(msgContent.interactiveResponseMessage.nativeFlowResponseMessage.paramsJson);
        btnId = parsed?.id ?? null;
      } catch (_) {}
    }

    if (btnId) {
      message.body = btnId;
      if (!message.prefix && /^[.,!]/.test(btnId)) {
        message.prefix = btnId[0];
      }
    }
  }
  return origHandle.call(this, message, ...rest);
};

const { Jarvis } = require("./Client");

Message.prototype.react = async function () {
  return null;
};

module.exports = {
  Jarvis,
  Client,
  Handle: handleMod.Handle,
  Message,
};
