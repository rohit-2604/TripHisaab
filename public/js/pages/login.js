import { startPage } from '../page.js';
import { api } from '../api.js';
import { $, params, showError, busy } from '../dom.js';

await startPage({ guestOnly: true });
const form = $('#form');
form.addEventListener('submit', (e) => {
  e.preventDefault();
  busy(form, async () => {
    try {
      await api('POST', '/api/auth/login', { email: form.email.value, password: form.password.value });
      const next = params().get('next');
      // Only go back to a page on this site.
      location.href = next && next.startsWith('/') && !next.startsWith('//') ? next : '/trips';
    } catch (err) {
      showError($('#error'), err);
    }
  });
});
