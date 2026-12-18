/*------------------------------------------------------------------------------------------------------------------------------------------------------


Copyright (C) 2023 Vince.
Licensed under the  GPL-3.0 License;
you may not use this file except in compliance with the License.
Pivi - Vince 


------------------------------------------------------------------------------------------------------------------------------------------------------*/

const { System, isPrivate, config } = require("../lib/");

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const GREETINGS = [[12, 'Good Morning'], [17, 'Good Afternoon'], [20, 'Good Evening'], [24, 'Good Night']];

System({
    pattern: "calendar",
    fromMe: isPrivate,
    desc: "Send today's calendar",
    type: "tools"
}, async (msg) => {
  const today = new Date(new Date().toLocaleString("en-US", { timeZone: config.TIMEZONE }));
  const dayEn = WEEKDAYS[today.getDay()];
  const [, greetEn] = GREETINGS.find(([limit]) => today.getHours() < limit);
  const dateEn = `${MONTHS[today.getMonth()]} ${today.getDate()}, ${today.getFullYear()}`;
  const text = `🌸 *${greetEn}!* 🌸\n\n📅 *Daily Calendar*\n\n🗓️ *${dateEn}*\n📆 *Day:* ${dayEn}\n\n🙏 _Wishing you a wonderful day!_`;
  return msg.send(text);
});
