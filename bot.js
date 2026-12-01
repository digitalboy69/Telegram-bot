'use strict';

/**
 * 🔥 FLAMES Bot — a zero-dependency Telegram bot (Node.js 18+)
 *
 * Credentials are read from Codespaces secrets or a local .env file.
 */

const fs = require('fs');
const path = require('path');

// ---------- tiny .env loader (optional, for local runs) ----------
try {
  const file = path.join(__dirname, '.env');
  if (fs.existsSync(file)) {
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
      if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  }
} catch (_) {
  /* ignore */
}

const TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const ADMIN_CHAT = process.env.TELEGRAM_CHAT_ID;
const API = `https://api.telegram.org/bot${TOKEN}`;
let BOT_USERNAME = '';

// ---------- helpers ----------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Call a Telegram Bot API method with retry + flood-wait handling. */
async function tg(method, params = {}, attempt = 0) {
  let data;
  try {
    const res = await fetch(`${API}/${method}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(params),
    });
    const body = await res.text();
    try { data = JSON.parse(body); }
    catch (_) { throw new Error(method + ': Telegram returned non-JSON HTTP ' + res.status); }
    if (!res.ok && !data.error_code) {
      throw new Error(method + ': Telegram HTTP ' + res.status);
    }
  } catch (e) {
    if (attempt < 3) {
      await sleep(1000 * (attempt + 1));
      return tg(method, params, attempt + 1);
    }
    throw e;
  }
  if (data.ok) return data.result;
  if (data.error_code === 429 && attempt < 5) {
    await sleep(((data.parameters && data.parameters.retry_after) || 1) * 1000 + 250);
    return tg(method, params, attempt + 1);
  }
  if (/message is not modified/i.test(data.description || '')) return null;
  const err = new Error(`${method}: ${data.description}`);
  err.code = data.error_code;
  throw err;
}

// ---------- typewriter engine (keeps bold/italic formatting while "typing") ----------
const CURSOR = ' ▌';
const htmlTokens = (html) => html.match(/<\/?[a-z-]+[^>]*>|&(?:amp|lt|gt|quot);|[\s\S]/gu) || [];
const isTag = (t) => t.length > 1 && t[0] === '<';

/** First `n` visible characters of an HTML string, with open tags closed again. */
function partialHtml(tokens, n) {
  let out = '';
  let seen = 0;
  const stack = [];
  for (const t of tokens) {
    if (isTag(t)) {
      if (t[1] === '/') stack.pop();
      else stack.push(t.match(/^<([a-z-]+)/i)[1]);
      out += t;
      continue;
    }
    out += t;
    seen++;
    if (seen >= n) break;
  }
  while (stack.length) out += `</${stack.pop()}>`;
  return out;
}

/** Send a message that types itself out, then settles with optional buttons. */
async function typeOut(chatId, html, { markup, delay = 400 } = {}) {
  const tokens = htmlTokens(html);
  const total = tokens.filter((t) => !isTag(t)).length;
  const steps = Math.min(14, Math.max(5, Math.round(total / 8)));
  const per = Math.max(1, Math.ceil(total / steps));

  tg('sendChatAction', { chat_id: chatId, action: 'typing' }).catch(() => {});
  let shown = Math.min(per, total);
  const msg = await tg('sendMessage', {
    chat_id: chatId,
    text: partialHtml(tokens, shown) + CURSOR,
    parse_mode: 'HTML',
  });
  while (shown < total) {
    await sleep(delay);
    shown = Math.min(total, shown + per);
    if (shown < total) {
      await tg('editMessageText', {
        chat_id: chatId,
        message_id: msg.message_id,
        text: partialHtml(tokens, shown) + CURSOR,
        parse_mode: 'HTML',
      });
    }
  }
  await sleep(150);
  await tg('editMessageText', {
    chat_id: chatId,
    message_id: msg.message_id,
    text: html,
    parse_mode: 'HTML',
    ...(markup ? { reply_markup: markup } : {}),
  });
  return msg;
}

// ---------- FLAMES game logic ----------
const LABELS = { F: 'Friends', L: 'Love', A: 'Affection', M: 'Marriage', E: 'Enemies', S: 'Siblings' };
const RESULTS = {
  F: { emoji: '🤝', title: 'FRIENDS', range: [55, 78], blurb: 'No drama, endless laughs. The kind of friends who finish each other\'s jokes.' },
  L: { emoji: '💖', title: 'LOVE', range: [82, 98], blurb: 'Sparks everywhere! Fate has been stirring something between these two names.' },
  A: { emoji: '🥰', title: 'AFFECTION', range: [68, 88], blurb: 'Warm, caring and a little shy about it. There is a soft spot here.' },
  M: { emoji: '💍', title: 'MARRIAGE', range: [90, 100], blurb: 'Wedding bells are ringing! Forever does not sound like a stretch for this pair.' },
  E: { emoji: '⚔️', title: 'ENEMIES', range: [3, 32], blurb: 'Fiery clashes ahead! Then again, the best rivalries make the best stories.' },
  S: { emoji: '👫', title: 'SIBLINGS', range: [48, 70], blurb: 'Fights over snacks, loyalty over everything. A bond just like family.' },
};

const sanitizeName = (s) => s.replace(/\s+/g, ' ').trim().slice(0, 24);
const hasLetter = (s) => /\p{L}/u.test(s);

function parseName(raw) {
  return [...raw].map((ch) => {
    const key = ch.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    return { ch, key: /^\p{L}/u.test(key) ? key : null };
  });
}

/** Match letters the two names share (one-to-one). */
function analyze(nameA, nameB) {
  const A = parseName(nameA);
  const B = parseName(nameB);
  const pairs = [];
  const usedB = new Set();
  A.forEach((a, i) => {
    if (!a.key) return;
    const j = B.findIndex((b, idx) => b.key === a.key && !usedB.has(idx));
    if (j !== -1) {
      usedB.add(j);
      pairs.push([i, j]);
    }
  });
  const count = (t) => t.filter((x) => x.key).length;
  return { A, B, pairs, remaining: count(A) + count(B) - pairs.length * 2 };
}

/** Eliminate letters from F-L-A-M-E-S, counting `n` each time. */
function flamesSteps(n) {
  const letters = ['F', 'L', 'A', 'M', 'E', 'S'];
  const steps = [];
  let idx = 0;
  while (letters.length > 1) {
    idx = (idx + n - 1) % letters.length;
    const removed = letters.splice(idx, 1)[0];
    steps.push({ removed, left: [...letters] });
  }
  return { steps, result: letters[0] };
}

function hash(str) {
  let h = 2166136261;
  for (const c of str) {
    h ^= c.codePointAt(0);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

const SEP = /\s*(?:&|\+|\band\b|\bx\b|×|❤️|❤|💕|💖|,|\||\/)\s*/iu;
function parsePair(s) {
  const parts = s.split(SEP).map(sanitizeName).filter(Boolean);
  return parts.length === 2 && parts.every(hasLetter) ? parts : null;
}

// ---------- rendering ----------
const HEAD = '🔥 <b>F L A M E S</b> 🔥\n\n';
const meter = (k) => '▰'.repeat(k) + '▱'.repeat(10 - k);
const flamesRow = (removed) =>
  'FLAMES'
    .split('')
    .map((l) => (removed.has(l) ? `<s>${l}</s>` : `<b>${l}</b>`))
    .join('   ');

function renderName(tokens, cut) {
  return tokens
    .map((t, i) => (cut.has(i) ? `<s>${esc(t.ch)}</s>` : t.key ? `<b>${esc(t.ch)}</b>` : esc(t.ch)))
    .join('');
}

function resultMarkup(shareText) {
  const row = [{ text: '🔁 Play again', callback_data: 'play' }];
  if (BOT_USERNAME) {
    row.push({
      text: '📤 Share',
      url: `https://t.me/share/url?url=${encodeURIComponent('https://t.me/' + BOT_USERNAME)}&text=${encodeURIComponent(shareText)}`,
    });
  }
  return { inline_keyboard: [row] };
}

const MENU = {
  inline_keyboard: [
    [{ text: '🔥 Play FLAMES', callback_data: 'play' }],
    [
      { text: '📖 How it works', callback_data: 'how' },
      { text: '✨ About', callback_data: 'about' },
    ],
  ],
};

// ---------- the animated game ----------
async function playFlames(chatId, nameA, nameB) {
  const an = analyze(nameA, nameB);
  const total = an.pairs.length;
  const n = an.remaining;

  const intro = await typeOut(chatId, '🕯️ <i>Lighting the match…</i>', { delay: 300 });
  const mid = intro.message_id;
  const show = (html, markup) =>
    tg('editMessageText', {
      chat_id: chatId,
      message_id: mid,
      text: html,
      parse_mode: 'HTML',
      ...(markup ? { reply_markup: markup } : {}),
    });

  const namesBlock = (k) => {
    const cutA = new Set(an.pairs.slice(0, k).map((p) => p[0]));
    const cutB = new Set(an.pairs.slice(0, k).map((p) => p[1]));
    return `💫 ${renderName(an.A, cutA)}\n💫 ${renderName(an.B, cutB)}`;
  };

  // 1) warm-up
  for (const f of ['🔥 <i>The flames are waking up…</i>', '🔥🔥 <i>Reading your names…</i>']) {
    await sleep(750);
    await show(f);
  }

  // 2) cross out shared letters
  await sleep(650);
  await show(`${HEAD}${namesBlock(0)}\n\n✂️ <i>Crossing out common letters…</i>`);
  const stride = Math.max(1, Math.ceil(total / 7));
  for (let k = stride; ; k += stride) {
    const kk = Math.min(k, total);
    await sleep(800);
    await show(`${HEAD}${namesBlock(kk)}\n\n✂️ <i>Crossing out common letters…</i>\n🔗 Matched pairs: <b>${kk}</b>`);
    if (kk >= total) break;
  }

  // 3) twin flames special case
  if (n === 0) {
    await sleep(900);
    await show(`${HEAD}${namesBlock(total)}\n\n🪞 <b>Every letter cancelled out!</b>`);
    await sleep(1200);
    await show(
      `${HEAD}${namesBlock(total)}\n\n🪞 <b>TWIN FLAMES</b>\n<i>Your names are mirror images. FLAMES cannot judge this one — it is pure destiny.</i>\n\nFlame Meter\n${meter(10)}  <b>∞</b>\n\n<i>🔮 Just for fun!</i>`,
      resultMarkup(`${nameA} & ${nameB} are TWIN FLAMES in the FLAMES game! 🪞🔥`)
    );
    return;
  }

  // 4) count + eliminate
  await sleep(900);
  await show(`${HEAD}${namesBlock(total)}\n\n🔢 Letters left: <b>${n}</b>`);
  await sleep(1100);
  const { steps, result } = flamesSteps(n);
  const removed = new Set();
  await show(`${HEAD}🔢 Counting by <b>${n}</b>…\n\n${flamesRow(removed)}`);
  for (const s of steps) {
    await sleep(1000);
    removed.add(s.removed);
    await show(`${HEAD}🔢 Counting by <b>${n}</b>…\n\n${flamesRow(removed)}\n\n💨 <i>${LABELS[s.removed]} burns away…</i>`);
  }

  // 5) the reveal
  await sleep(1000);
  const R = RESULTS[result];
  await show(`${HEAD}${flamesRow(removed)}\n\n🎯 <b>${result}</b> survives!`);
  await sleep(1100);

  const [lo, hi] = R.range;
  const key = [an.A, an.B].map((t) => t.filter((x) => x.key).map((x) => x.key).join('')).sort().join('|');
  const pct = lo + (hash(key) % (hi - lo + 1));
  const filled = Math.round(pct / 10);
  const cardAt = (f) =>
    `${HEAD}💫 <b>${esc(nameA)}</b>  ✕  <b>${esc(nameB)}</b>\n\n${R.emoji} <b>${R.title}</b>\n<i>${R.blurb}</i>\n\nFlame Meter\n${meter(Math.round(filled * f))}  <b>${Math.round(pct * f)}%</b>\n\n<i>🔮 Just for fun!</i>`;
  for (let f = 1; f <= 4; f++) {
    if (f > 1) await sleep(550);
    await show(cardAt(f / 4), f === 4 ? resultMarkup(`${nameA} & ${nameB} got ${R.title} ${R.emoji} (${pct}%) in the FLAMES game! 🔥`) : undefined);
  }
}

// ---------- chat state & flow ----------
const state = new Map(); // chatId -> { step: 1 | 2, a?: string }
const busy = new Set();

async function startGame(chatId, a, b) {
  state.delete(chatId);
  if (busy.has(chatId)) {
    await tg('sendMessage', { chat_id: chatId, text: '🔥 Hold on — the flames are still burning for your last game!' });
    return;
  }
  busy.add(chatId);
  try {
    await playFlames(chatId, a, b);
  } catch (e) {
    console.error('game error:', e.message);
  } finally {
    busy.delete(chatId);
  }
}

async function askFirstName(chatId) {
  state.set(chatId, { step: 1 });
  await typeOut(
    chatId,
    '✍️ <b>Step 1 of 2</b>\nType <b>your name</b> and I will light the match…\n\n<i>Tip: send both at once, like</i> <code>Aarav &amp; Diya</code>'
  );
}

async function sendWelcome(chatId, first) {
  state.delete(chatId);
  await typeOut(
    chatId,
    `🔥 <b>Hey ${esc(first || 'there')}!</b>\n\nI am the <b>FLAMES bot</b> — the classic game that reads the fate between two names.\n\n🤝 Friends · 💖 Love · 🥰 Affection\n💍 Marriage · ⚔️ Enemies · 👫 Siblings\n\n<i>Which one will the flames pick for you?</i> 👇`,
    { markup: MENU }
  );
}

async function sendHow(chatId) {
  await typeOut(
    chatId,
    '📖 <b>How FLAMES works</b>\n\n1️⃣ Write both names and cross out the letters they share.\n2️⃣ Count the letters that are left — call it <b>N</b>.\n3️⃣ Go around <b>F-L-A-M-E-S</b> counting N each time, and burn the letter you land on.\n4️⃣ Repeat until one letter survives.\n\n🤝 F = Friends   💖 L = Love   🥰 A = Affection\n💍 M = Marriage   ⚔️ E = Enemies   👫 S = Siblings\n\n<i>Pure fun — no fortune-telling license required 😄</i>',
    { markup: MENU }
  );
}

async function sendAbout(chatId) {
  await typeOut(
    chatId,
    '✨ <b>About</b>\n\nA tiny bot made for fun: it types, it burns, it judges your names. Same names always give the same result, so no re-rolling your destiny 😉\n\nTry <code>/flames Name &amp; Name</code>',
    { markup: MENU }
  );
}

// ---------- update handlers ----------
async function onCallback(cq) {
  tg('answerCallbackQuery', { callback_query_id: cq.id }).catch(() => {});
  const chatId = cq.message && cq.message.chat && cq.message.chat.id;
  if (!chatId) return;
  if (cq.data === 'play') return askFirstName(chatId);
  if (cq.data === 'how') return sendHow(chatId);
  if (cq.data === 'about') return sendAbout(chatId);
}

async function onMessage(m) {
  const chatId = m.chat.id;
  const isPrivate = m.chat.type === 'private';
  const text = m.text.trim();

  const cmd = text.match(/^\/([a-z_]+)(?:@(\w+))?(?:\s+([\s\S]*))?$/i);
  if (cmd) {
    if (cmd[2] && BOT_USERNAME && cmd[2].toLowerCase() !== BOT_USERNAME.toLowerCase()) return;
    const name = cmd[1].toLowerCase();
    const args = (cmd[3] || '').trim();
    if (name === 'start' || name === 'help') return sendWelcome(chatId, m.from && m.from.first_name);
    if (name === 'flames' || name === 'flame' || name === 'play') {
      const pair = args && parsePair(args);
      return pair ? startGame(chatId, pair[0], pair[1]) : askFirstName(chatId);
    }
    if (name === 'howto' || name === 'how') return sendHow(chatId);
    if (name === 'about') return sendAbout(chatId);
    if (name === 'cancel') {
      state.delete(chatId);
      return tg('sendMessage', { chat_id: chatId, text: '🌫️ Cancelled. Send /flames whenever you are ready.' });
    }
    return;
  }

  const st = state.get(chatId);
  if (isPrivate || st) {
    const pair = isPrivate && parsePair(text);
    if (pair) return startGame(chatId, pair[0], pair[1]);
  }

  if (st) {
    const nm = sanitizeName(text);
    if (!hasLetter(nm)) {
      return tg('sendMessage', { chat_id: chatId, text: '🤔 That does not look like a name — try again with letters.' });
    }
    if (st.step === 1) {
      state.set(chatId, { step: 2, a: nm });
      return typeOut(chatId, `💞 Lovely, <b>${esc(nm)}</b>! Now type the <b>second name</b>…`);
    }
    return startGame(chatId, st.a, nm);
  }

  if (isPrivate) {
    return tg('sendMessage', {
      chat_id: chatId,
      text: '🔥 Send two names like “Aarav & Diya”, or tap below to play.',
      reply_markup: MENU,
    });
  }
}

async function handleUpdate(u) {
  if (u.callback_query) return onCallback(u.callback_query);
  if (u.message && u.message.text) return onMessage(u.message);
}

// ---------- long polling ----------
async function poll() {
  await tg('deleteWebhook', { drop_pending_updates: false }).catch(() => {});
  let offset = 0;
  for (;;) {
    try {
      const updates = await tg('getUpdates', {
        offset,
        timeout: 30,
        allowed_updates: ['message', 'callback_query'],
      });
      for (const u of updates) {
        offset = u.update_id + 1;
        handleUpdate(u).catch((e) => console.error('handler error:', e.message));
      }
    } catch (e) {
      console.error('poll error:', e.message);
      if (e.code === 409) {
        console.error('❌ Another bot process is already polling this token. Stop the duplicate process, then restart this bot.');
        throw e;
      }
      if (e.code === 401 || e.code === 404) throw e;
      await sleep(5000);
    }
  }
}

async function main() {
  if (!TOKEN) {
    console.error('❌ TELEGRAM_BOT_TOKEN is missing. Add it as a GitHub Codespaces secret, then restart the Codespace.');
    process.exit(1);
  }
  const me = await tg('getMe');
  BOT_USERNAME = me.username;
  console.log(`🔥 Logged in as @${BOT_USERNAME}`);

  await tg('setMyCommands', {
    commands: [
      { command: 'start', description: 'Wake the flames' },
      { command: 'flames', description: 'Play FLAMES (or: /flames Name & Name)' },
      { command: 'howto', description: 'How the game works' },
      { command: 'about', description: 'About this bot' },
      { command: 'cancel', description: 'Cancel the current game' },
    ],
  }).catch(() => {});

  if (ADMIN_CHAT) {
    tg('sendMessage', { chat_id: ADMIN_CHAT, text: '🔥 FLAMES bot is online and burning!' }).catch((e) =>
      console.warn('Could not message TELEGRAM_CHAT_ID (open the bot and press Start once):', e.message)
    );
  }
  await poll();
}

process.on('unhandledRejection', (e) => console.error('Unhandled rejection:', e));
process.on('SIGTERM', () => process.exit(0));
process.on('SIGINT', () => process.exit(0));

if (require.main === module) {
  main().catch((e) => {
    console.error('Fatal:', e.message);
    process.exit(1);
  });
}

module.exports = { analyze, flamesSteps, htmlTokens, partialHtml, parsePair, hash };
