const { Client } = require("./Base");
const { Message } = require("./Message");
const handleMod = require("./Handle");
const origHandle = handleMod.Handle;

handleMod.Handle = async function (message, ...rest) {
  const msgContent = message?.data?.message;
  const paramsJson = msgContent?.interactiveResponseMessage?.nativeFlowResponseMessage?.paramsJson;
  if (paramsJson && !message.body) {
    try {
      const parsed = JSON.parse(paramsJson);
      if (parsed?.id) message.body = parsed.id;
    } catch (_) {}
  }
  const listId = msgContent?.listResponseMessage?.singleSelectReply?.selectedRowId;
  if (listId && (!message.body || message.type === "listResponseMessage")) {
    message.body = listId;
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
  Message
};