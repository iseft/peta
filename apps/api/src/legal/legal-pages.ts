import { APP_NAME } from '@teresa/shared';

// The two pages Google Play asks for (privacy policy, account deletion), served
// by the API so they need no website or domain. Keep them true to ADR 0004.

function escapeHtml(text: string): string {
  return text.replace(
    /[&<>"']/g,
    (char) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        char
      ]!,
  );
}

function contact(supportEmail: string | undefined): string {
  return supportEmail
    ? `<a href="mailto:${escapeHtml(supportEmail)}">${escapeHtml(supportEmail)}</a>`
    : `the developer's email address on the app's Google Play page`;
}

function page(title: string, body: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>body{font-family:system-ui,sans-serif;max-width:40rem;margin:2rem auto;padding:0 1rem;line-height:1.55;color:#1d1d1b}h1{font-size:1.6rem}h2{font-size:1.15rem;margin-top:2rem}</style>
</head>
<body>
${body}
</body>
</html>`;
}

export function renderPrivacyPolicy(supportEmail: string | undefined): string {
  const name = escapeHtml(APP_NAME);
  return page(
    `${APP_NAME} privacy policy`,
    `<h1>${name} privacy policy</h1>
<p>${name} is a budgeting app for a small group of invited people. It is built so that nobody but you can read your financial data: not the other users, not the developer, not the hosting provider.</p>

<h2>What is encrypted</h2>
<p>Everything you enter (your name, plans, amounts, currencies, dates, categories and payment details) is encrypted on your phone with a key derived from your password before it is sent. The server stores only this encrypted data and cannot decrypt it. Your password never leaves your phone.</p>

<h2>What the server can see</h2>
<ul>
<li>Your email address, to sign you in.</li>
<li>For each signed-in session: when it started, the IP address and the device's user agent, to keep you signed in and to limit sign-in attempts.</li>
<li>How many encrypted records you have, their size and when they changed.</li>
<li>Which days' exchange rates your app asks for (not which currencies).</li>
</ul>

<h2>What we do not do</h2>
<p>No advertising, no analytics, no tracking, and no sharing or selling of data. The app uses no third-party services besides its hosting.</p>

<h2>Where it is stored</h2>
<p>On servers run by Railway in the European Union (Netherlands). Exchange rates come from the European Central Bank through the Frankfurter API; the server fetches them, so your device never contacts that service.</p>

<h2>On your phone</h2>
<p>The key that decrypts your data is kept in the phone's secure storage, behind your fingerprint or screen lock. Decrypted data is kept in memory only. Signing out deletes the key from the phone.</p>

<h2>Keeping and deleting data</h2>
<p>Your data is kept until you delete your account. Deleting it (in the app: Settings, Delete account) removes your account, sessions and all encrypted records immediately. See the <a href="/api/legal/delete-account">account deletion page</a>.</p>

<h2>Contact</h2>
<p>Questions: ${contact(supportEmail)}.</p>`,
  );
}

export function renderDeleteAccount(supportEmail: string | undefined): string {
  const name = escapeHtml(APP_NAME);
  return page(
    `Delete your ${APP_NAME} account`,
    `<h1>Delete your ${name} account</h1>
<p>In the app, open <strong>Settings</strong> and tap <strong>Delete account</strong>. Your account, your sessions and all of your encrypted data are deleted from the server at once; nothing is kept.</p>
<p>If you no longer have the app, write to ${contact(supportEmail)} from the email address you signed up with, and the account will be deleted within 30 days.</p>`,
  );
}
