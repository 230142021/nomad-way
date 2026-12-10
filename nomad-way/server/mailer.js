'use strict';
// Sends e-mails through the Brevo HTTP API (https://www.brevo.com, free plan: 300 e-mails/day).
// HTTP is used instead of SMTP because Render's free plan blocks outgoing SMTP ports (25, 465, 587).
//
// Environment:
//   BREVO_API_KEY    API key from Brevo → SMTP & API → API Keys
//   MAIL_FROM        sender address, must be a verified sender in Brevo (Senders, domains & dedicated IPs)
//   MAIL_FROM_NAME   sender name (default "Nomad Way")
// Without BREVO_API_KEY the e-mail is not sent; its text (with the code) is printed to the server log instead,
// so registration can still be tested locally.

const API_URL = process.env.BREVO_API_URL || 'https://api.brevo.com/v3/smtp/email';

function enabled() {
  return !!(process.env.BREVO_API_KEY && process.env.MAIL_FROM);
}

const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const TEXT = {
  verify: {
    en: { subject: 'Your Nomad Way confirmation code', title: 'Confirm your e-mail', intro: 'Thanks for signing up for Nomad Way! Enter this code on the website to confirm your e-mail address:' },
    ru: { subject: 'Код подтверждения Nomad Way', title: 'Подтвердите почту', intro: 'Спасибо за регистрацию на Nomad Way! Введите этот код на сайте, чтобы подтвердить адрес почты:' }
  },
  reset: {
    en: { subject: 'Nomad Way password reset code', title: 'Reset your password', intro: 'Someone (hopefully you) asked to reset the password for your Nomad Way account. Your code:' },
    ru: { subject: 'Код для сброса пароля Nomad Way', title: 'Сброс пароля', intro: 'Кто-то (надеемся, вы) запросил сброс пароля для аккаунта Nomad Way. Ваш код:' }
  },
  common: {
    en: { expires: 'The code is valid for {min} minutes.', ignore: 'If you did not request this, just ignore this e-mail.', hi: 'Hi' },
    ru: { expires: 'Код действует {min} минут.', ignore: 'Если вы этого не делали, просто проигнорируйте письмо.', hi: 'Здравствуйте' }
  }
};

function build(purpose, lang, name, code, minutes) {
  const L = lang === 'ru' ? 'ru' : 'en';
  const t = TEXT[purpose][L], c = TEXT.common[L];
  const expires = c.expires.replace('{min}', minutes);
  const text = `${c.hi}${name ? ', ' + name : ''}!\n\n${t.intro}\n\n${code}\n\n${expires}\n${c.ignore}\n\n— Nomad Way`;
  const html = `<!DOCTYPE html><html><body style="margin:0;background:#F2E9D8;font-family:Arial,Helvetica,sans-serif;color:#1f2a2b">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:16px;overflow:hidden">
<tr><td style="background:#184E3B;color:#ffffff;padding:20px 28px;font-size:20px;font-weight:bold">Nomad Way</td></tr>
<tr><td style="padding:28px">
<h1 style="margin:0 0 12px;font-size:22px;color:#184E3B">${esc(t.title)}</h1>
<p style="margin:0 0 8px">${esc(c.hi)}${name ? ', ' + esc(name) : ''}!</p>
<p style="margin:0 0 20px;line-height:1.5">${esc(t.intro)}</p>
<div style="font-size:34px;letter-spacing:10px;font-weight:bold;text-align:center;background:#F2E9D8;border-radius:12px;padding:16px 0;color:#184E3B">${esc(code)}</div>
<p style="margin:20px 0 4px;color:#5d6b6c;font-size:14px">${esc(expires)}</p>
<p style="margin:0;color:#5d6b6c;font-size:14px">${esc(c.ignore)}</p>
</td></tr></table></td></tr></table></body></html>`;
  return { subject: t.subject, text, html };
}

async function deliver({ to, name, subject, html, text }) {
  if (!enabled()) {
    console.log(`[mail disabled] To: ${to} | ${subject}\n${text}\n(set BREVO_API_KEY and MAIL_FROM to send real e-mails)`);
    return { delivered: false };
  }
  const res = await fetch(API_URL, {
    method: 'POST',
    headers: { 'api-key': process.env.BREVO_API_KEY, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      sender: { email: process.env.MAIL_FROM, name: process.env.MAIL_FROM_NAME || 'Nomad Way' },
      to: [{ email: to, name: name || undefined }],
      subject, htmlContent: html, textContent: text
    }),
    signal: AbortSignal.timeout(10000)
  });
  if (!res.ok) throw new Error('Brevo API ' + res.status + ': ' + (await res.text()).slice(0, 300));
  return { delivered: true };
}

function layout(title, bodyHtml) {
  return `<!DOCTYPE html><html><body style="margin:0;background:#F2E9D8;font-family:Arial,Helvetica,sans-serif;color:#1f2a2b">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:16px;overflow:hidden">
<tr><td style="background:#184E3B;color:#ffffff;padding:20px 28px;font-size:20px;font-weight:bold">Nomad Way</td></tr>
<tr><td style="padding:28px"><h1 style="margin:0 0 12px;font-size:22px;color:#184E3B">${esc(title)}</h1>${bodyHtml}</td></tr></table></td></tr></table></body></html>`;
}

// purpose: 'verify' | 'reset'
async function sendCode({ to, name, purpose, code, lang, minutes }) {
  const msg = build(purpose, lang, name, code, minutes);
  if (!enabled()) {
    console.log(`[mail disabled] To: ${to} | ${msg.subject} | CODE: ${code}  (set BREVO_API_KEY and MAIL_FROM to send real e-mails)`);
    return { delivered: false };
  }
  return deliver({ to, name, subject: msg.subject, html: msg.html, text: msg.text });
}

const BOOKING_TEXT = {
  ru: {
    status: { pending: 'новая — ждёт подтверждения', confirmed: 'подтверждена', rejected: 'отклонена', cancelled: 'отменена', completed: 'завершена' },
    createdSubject: 'Заявка на тур №{id} получена', createdTitle: 'Мы получили вашу заявку',
    createdIntro: 'Спасибо! Менеджер свяжется с вами, чтобы подтвердить детали. Статус можно смотреть в личном кабинете на сайте.',
    statusSubject: 'Бронирование №{id}: {status}', statusTitle: 'Статус бронирования изменён',
    route: 'Маршрут', dates: 'Даты', people: 'Туристы', adults: 'взрослых', children: 'детей', price: 'Стоимость', statusLbl: 'Статус', note: 'Комментарий менеджера'
  },
  en: {
    status: { pending: 'new — awaiting confirmation', confirmed: 'confirmed', rejected: 'declined', cancelled: 'cancelled', completed: 'completed' },
    createdSubject: 'Tour request #{id} received', createdTitle: 'We have received your request',
    createdIntro: 'Thank you! Our manager will contact you to confirm the details. You can follow the status in your account on the website.',
    statusSubject: 'Booking #{id}: {status}', statusTitle: 'Your booking status has changed',
    route: 'Route', dates: 'Dates', people: 'Travellers', adults: 'adults', children: 'children', price: 'Price', statusLbl: 'Status', note: 'Note from the manager'
  }
};

// kind: 'created' | 'status'
async function sendBooking(b, kind, lang) {
  const L = BOOKING_TEXT[lang === 'en' ? 'en' : 'ru'];
  const title = (b.title && (b.title[lang === 'en' ? 'en' : 'ru'] || b.title.en)) || b.template_id;
  const status = L.status[b.status] || b.status;
  const subject = (kind === 'created' ? L.createdSubject : L.statusSubject).replace('{id}', b.id).replace('{status}', status);
  const rows = [
    [L.route, title],
    [L.dates, `${b.start_date} — ${b.end_date}`],
    [L.people, `${L.adults}: ${b.adults}${b.children ? `, ${L.children}: ${b.children}` : ''}`],
    [L.price, `${Number(b.price).toLocaleString('ru-RU')} ${b.currency}`],
    [L.statusLbl, status]
  ];
  if (b.admin_note) rows.push([L.note, b.admin_note]);
  const html = layout(kind === 'created' ? L.createdTitle : L.statusTitle,
    (kind === 'created' ? `<p style="margin:0 0 16px;line-height:1.5">${esc(L.createdIntro)}</p>` : '') +
    '<table style="width:100%;border-collapse:collapse;font-size:15px">' +
    rows.map(r => `<tr><td style="padding:6px 0;color:#5d6b6c;width:40%">${esc(r[0])}</td><td style="padding:6px 0;font-weight:bold">${esc(r[1])}</td></tr>`).join('') + '</table>');
  const text = subject + '\n\n' + (kind === 'created' ? L.createdIntro + '\n\n' : '') + rows.map(r => r[0] + ': ' + r[1]).join('\n') + '\n\n— Nomad Way';
  return deliver({ to: b.email, name: b.name, subject, html, text });
}

module.exports = { enabled, sendCode, sendBooking };
