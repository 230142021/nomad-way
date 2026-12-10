'use strict';
// Sends notifications to the site owner's Telegram via a bot.
// Set TELEGRAM_BOT_TOKEN (from @BotFather) and TELEGRAM_CHAT_ID (your chat id) in the environment.

const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function enabled() {
  return !!(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID);
}

async function send(html) {
  if (!enabled()) return false;
  const url = `https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendMessage`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: process.env.TELEGRAM_CHAT_ID, text: html, parse_mode: 'HTML', disable_web_page_preview: true }),
    signal: AbortSignal.timeout(8000)
  });
  if (!res.ok) throw new Error('Telegram API ' + res.status + ': ' + (await res.text()).slice(0, 200));
  return true;
}

function contactMessage(m) {
  return [
    '<b>📩 Новое сообщение с сайта Nomad Way</b>',
    '',
    `<b>Имя:</b> ${esc(m.name)}`,
    `<b>Email:</b> ${esc(m.email)}`,
    m.subject ? `<b>Тема:</b> ${esc(m.subject)}` : null,
    '',
    esc(m.message)
  ].filter(x => x !== null).join('\n');
}

const STATUS_RU = { pending: 'новая', confirmed: 'подтверждена', rejected: 'отклонена', cancelled: 'отменена', completed: 'завершена' };
function bookingMessage(b, kind) {
  const title = (b.title && (b.title.ru || b.title.en)) || b.template_id;
  const head = kind === 'cancelled' ? '<b>❌ Клиент отменил бронирование</b>' : '<b>🧳 Новое бронирование тура</b>';
  return [
    head,
    '',
    `<b>№${b.id}</b> · ${esc(title)}`,
    `<b>Даты:</b> ${esc(b.start_date)} — ${esc(b.end_date)} (${b.plan && b.plan.totalDays} дн.)`,
    `<b>Туристы:</b> взрослых ${b.adults}${b.children ? ', детей ' + b.children : ''}`,
    `<b>Стоимость:</b> ${Number(b.price).toLocaleString('ru-RU')} ${esc(b.currency)}`,
    `<b>Имя:</b> ${esc(b.name)}`,
    `<b>Телефон:</b> ${esc(b.phone)}`,
    `<b>Email:</b> ${esc(b.email)}`,
    b.comment ? `<b>Комментарий:</b> ${esc(b.comment)}` : null,
    `<b>Статус:</b> ${STATUS_RU[b.status] || b.status}`
  ].filter(x => x !== null).join('\n');
}

module.exports = { enabled, send, contactMessage, bookingMessage };
