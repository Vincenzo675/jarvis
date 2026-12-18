/*------------------------------------------------------------------------------------------------------------------------------------------------------


Copyright (C) 2023 Vince.
Licensed under the  GPL-3.0 License;
you may not use this file except in compliance with the License.
Pivi - Vince


------------------------------------------------------------------------------------------------------------------------------------------------------*/

const sharp = require("sharp");
const { System, isPrivate } = require("../lib/");

function escapeXml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function wrapText(text, maxChars = 48) {
  const lines = [];
  for (const para of String(text).split(/\r?\n/)) {
    if (!para.trim()) {
      lines.push("");
      continue;
    }
    let current = "";
    for (const word of para.split(/\s+/)) {
      if ((current + " " + word).trim().length > maxChars) {
        if (current) lines.push(current.trim());
        current = word;
      } else {
        current = current ? `${current} ${word}` : word;
      }
    }
    if (current) lines.push(current.trim());
  }
  return lines;
}

System({
  pattern: "carbon",
  fromMe: isPrivate,
  type: "converter",
  desc: "Render code snippet as a Carbon-style image",
}, async (message, match) => {
  const code = (match || message.reply_message?.text || "").trim();
  if (!code) return message.reply("_Send or reply to code._\n_Example: .carbon console.log('Hello Pivi')_");

  const lines = wrapText(code, 58).slice(0, 28);
  const lineHeight = 24;
  const padX = 48;
  const padY = 48;
  const boxWidth = 820;
  const boxHeight = Math.max(180, lines.length * lineHeight + 90);
  const width = boxWidth + padX * 2;
  const height = boxHeight + padY * 2;

  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">`;
  svg += `<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#4158D0"/><stop offset="50%" stop-color="#C850C0"/><stop offset="100%" stop-color="#FFCC70"/></linearGradient></defs>`;
  svg += `<rect width="${width}" height="${height}" fill="url(#bg)"/>`;
  svg += `<rect x="${padX}" y="${padY}" width="${boxWidth}" height="${boxHeight}" rx="14" fill="#151718" stroke="#2d3136" stroke-width="1.5"/>`;
  svg += `<circle cx="${padX + 24}" cy="${padY + 24}" r="6.5" fill="#ff5f56"/>`;
  svg += `<circle cx="${padX + 46}" cy="${padY + 24}" r="6.5" fill="#ffbd2e"/>`;
  svg += `<circle cx="${padX + 68}" cy="${padY + 24}" r="6.5" fill="#27c93f"/>`;

  lines.forEach((line, i) => {
    const y = padY + 66 + i * lineHeight;
    svg += `<text x="${padX + 24}" y="${y}" fill="#e6edf3" font-family="Consolas, Monaco, monospace" font-size="16" xml:space="preserve">${escapeXml(line)}</text>`;
  });
  svg += `</svg>`;

  const buffer = await sharp(Buffer.from(svg)).png().toBuffer();
  return message.send(buffer, { caption: "💻 *Carbon*" }, "image");
});

System({
  pattern: "quotecard",
  fromMe: isPrivate,
  type: "converter",
  desc: "Create a styled quote card (.quotecard text | author)",
}, async (message, match) => {
  const raw = (match || message.reply_message?.text || "").trim();
  if (!raw) return message.reply("_Usage: .quotecard Stay hungry, stay foolish | Steve Jobs_");

  const [quoteRaw, authorRaw] = raw.split("|");
  const quoteLines = wrapText(quoteRaw.trim(), 36).slice(0, 8);
  const author = (authorRaw || message.pushName || "Pivi").trim();

  const width = 800;
  const height = Math.max(420, quoteLines.length * 44 + 220);

  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">`;
  svg += `<defs><linearGradient id="qbg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#0f172a"/><stop offset="100%" stop-color="#1e293b"/></linearGradient></defs>`;
  svg += `<rect width="${width}" height="${height}" fill="url(#qbg)"/>`;
  svg += `<rect x="32" y="32" width="${width - 64}" height="${height - 64}" rx="18" fill="none" stroke="#eab308" stroke-width="2" opacity="0.7"/>`;
  svg += `<text x="64" y="105" fill="#eab308" font-family="Georgia, serif" font-size="72">“</text>`;

  quoteLines.forEach((line, i) => {
    const y = 145 + i * 44;
    svg += `<text x="400" y="${y}" fill="#f8fafc" font-family="Georgia, serif" font-size="30" text-anchor="middle">${escapeXml(line)}</text>`;
  });

  svg += `<text x="400" y="${height - 70}" fill="#cbd5e1" font-family="Arial, sans-serif" font-size="22" font-style="italic" text-anchor="middle">— ${escapeXml(author)}</text>`;
  svg += `</svg>`;

  const buffer = await sharp(Buffer.from(svg)).png().toBuffer();
  return message.send(buffer, { caption: `✨ _"${quoteRaw.trim()}"_` }, "image");
});

System({
  pattern: "meme",
  fromMe: isPrivate,
  type: "converter",
  desc: "Add top | bottom meme text to a replied image",
}, async (message, match) => {
  if (!message.quoted || !message.reply_message?.image) {
    return message.reply("_Reply to an image with `.meme top text | bottom text`_");
  }
  const raw = (match || "").trim();
  if (!raw) return message.reply("_Provide text: `.meme top text | bottom text`_");

  const [topRaw = "", bottomRaw = ""] = raw.split("|");
  const imgBuf = await message.reply_message.download();
  const normalizedBuf = await sharp(imgBuf).rotate().png().toBuffer();
  const meta = await sharp(normalizedBuf).metadata();
  const w = meta.width || 600;
  const h = meta.height || 600;
  const fontSize = Math.max(24, Math.floor(w / 12));
  const strokeW = Math.max(3, Math.floor(fontSize / 10));

  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">`;
  if (topRaw.trim()) {
    svg += `<text x="${w / 2}" y="${fontSize + 18}" fill="#ffffff" stroke="#000000" stroke-width="${strokeW}" paint-order="stroke" font-family="Impact, Arial Black, sans-serif" font-size="${fontSize}" font-weight="bold" text-anchor="middle">${escapeXml(topRaw.trim().toUpperCase())}</text>`;
  }
  if (bottomRaw.trim()) {
    svg += `<text x="${w / 2}" y="${h - 22}" fill="#ffffff" stroke="#000000" stroke-width="${strokeW}" paint-order="stroke" font-family="Impact, Arial Black, sans-serif" font-size="${fontSize}" font-weight="bold" text-anchor="middle">${escapeXml(bottomRaw.trim().toUpperCase())}</text>`;
  }
  svg += `</svg>`;

  const out = await sharp(normalizedBuf)
    .composite([{ input: Buffer.from(svg), top: 0, left: 0 }])
    .png()
    .toBuffer();

  return message.send(out, { quoted: message.data }, "image");
});

System({
  pattern: "badge",
  fromMe: isPrivate,
  type: "converter",
  desc: "Create a shields-style PNG badge (.badge Pivi | v5.0)",
}, async (message, match) => {
  const [left = "", right = ""] = (match || "").split("|").map((s) => s.trim());
  if (!left || !right) return message.reply("_Usage: .badge Pivi | Online_");

  const lw = Math.max(80, left.length * 14 + 32);
  const rw = Math.max(80, right.length * 14 + 32);
  const w = lw + rw;
  const h = 56;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">` +
    `<rect width="${lw}" height="${h}" rx="8" fill="#334155"/>` +
    `<rect x="${lw - 6}" width="${rw + 6}" height="${h}" rx="8" fill="#10b981"/>` +
    `<rect x="${lw - 6}" width="12" height="${h}" fill="#10b981"/>` +
    `<text x="${lw / 2}" y="35" fill="#ffffff" font-family="Arial, sans-serif" font-size="20" font-weight="bold" text-anchor="middle">${escapeXml(left)}</text>` +
    `<text x="${lw + rw / 2}" y="35" fill="#ffffff" font-family="Arial, sans-serif" font-size="20" font-weight="bold" text-anchor="middle">${escapeXml(right)}</text>` +
    `</svg>`;

  const buf = await sharp(Buffer.from(svg)).png().toBuffer();
  return message.send(buf, { caption: `🏷️ *${left}: ${right}*` }, "image");
});

const FONT_5X5 = {
  A: [" ▄▀▄ ","█▄▄▄█","█   █","█   █","▀   ▀"],
  B: ["█▀▀▄ ","█▄▄▀ ","█▀▀▄ ","█  █ ","▀▀▀  "],
  C: [" ▄▀▀▀","█    ","█    ","█    "," ▀▀▀▀"],
  D: ["█▀▀▄ ","█   █","█   █","█   █","▀▀▀  "],
  E: ["█▀▀▀▀","█▄▄  ","█    ","█    ","▀▀▀▀▀"],
  F: ["█▀▀▀▀","█▄▄  ","█    ","█    ","▀    "],
  G: [" ▄▀▀▀","█    ","█ ▀██","█   █"," ▀▀▀ "],
  H: ["█   █","█▄▄▄█","█   █","█   █","▀   ▀"],
  I: ["▀▀█▀▀","  █  ","  █  ","  █  ","▄▄█▄▄"],
  J: ["  ▀▀█","    █","    █","█   █"," ▀▀▀ "],
  K: ["█  ▄▀","█▄▀  ","█ ▀▄ ","█   █","▀   ▀"],
  L: ["█    ","█    ","█    ","█    ","▀▀▀▀▀"],
  M: ["█▄ ▄█","█ █ █","█   █","█   █","▀   ▀"],
  N: ["█▄  █","█▀▄ █","█  ▀█","█   █","▀   ▀"],
  O: [" ▄▀▄ ","█   █","█   █","█   █"," ▀▄▀ "],
  P: ["█▀▀▄ ","█▄▄▀ ","█    ","█    ","▀    "],
  Q: [" ▄▀▄ ","█   █","█ ▀ █","█  ▀▄"," ▀▄▀ "],
  R: ["█▀▀▄ ","█▄▄▀ ","█ ▀▄ ","█   █","▀   ▀"],
  S: [" ▄▀▀▀","▀▄▄  ","   ▀▄","    █","▀▀▀▀ "],
  T: ["▀▀▀▀▀","  █  ","  █  ","  █  ","  ▀  "],
  U: ["█   █","█   █","█   █","█   █"," ▀▀▀ "],
  V: ["█   █","█   █","█   █"," ▀▄▀ ","  ▀  "],
  W: ["█   █","█   █","█ █ █","█▄▀▄█","▀   ▀"],
  X: ["█   █"," ▀▄▀ ","  █  "," ▄▀▄ ","█   █"],
  Y: ["█   █"," ▀▄▀ ","  █  ","  █  ","  ▀  "],
  Z: ["▀▀▀▀█","  ▄▀ "," ▄▀  ","▄▀   ","▀▀▀▀▀"],
  " ": ["     ","     ","     ","     ","     "]
};

System({
  pattern: "ascii",
  fromMe: isPrivate,
  type: "converter",
  desc: "Convert short text into block ASCII art",
}, async (message, match) => {
  const text = (match || "").trim().toUpperCase().slice(0, 10);
  if (!text) return message.reply("_Usage: .ascii PIVI_");
  const rows = ["", "", "", "", ""];
  for (const ch of text) {
    const glyph = FONT_5X5[ch] || FONT_5X5[" "];
    for (let r = 0; r < 5; r++) rows[r] += glyph[r] + " ";
  }
  return message.reply("```\n" + rows.join("\n") + "\n```");
});
