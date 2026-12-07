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

// purpose: 'verify' | 'reset'
async function sendCode({ to, name, purpose, code, lang, minutes }) {
  const msg = build(purpose, lang, name, code, minutes);
  if (!enabled()) {
    console.log(`[mail disabled] To: ${to} | ${msg.subject} | CODE: ${code}  (set BREVO_API_KEY and MAIL_FROM to send real e-mails)`);
    return { delivered: false };
  }
  const res = await fetch(API_URL, {
    method: 'POST',
    headers: { 'api-key': process.env.BREVO_API_KEY, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      sender: { email: process.env.MAIL_FROM, name: process.env.MAIL_FROM_NAME || 'Nomad Way' },
      to: [{ email: to, name: name || undefined }],
      subject: msg.subject,
      htmlContent: msg.html,
      textContent: msg.text
    }),
    signal: AbortSignal.timeout(10000)
  });
  if (!res.ok) throw new Error('Brevo API ' + res.status + ': ' + (await res.text()).slice(0, 300));
  return { delivered: true };
}

module.exports = { enabled, sendCode };
