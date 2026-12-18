const { Client } = require("./Base");
const { Message } = require("./Message");
const { Handle } = require("./Handle");
const { Jarvis } = require("./Client");

Message.prototype.react = async function () {
  return null;
};

module.exports = {
  Jarvis,
  Client,
  Handle,
  Message
};