import { startPage } from '../page.js';
import { api } from '../api.js';
import { $, showError, busy } from '../dom.js';

await startPage({ guestOnly: true });
const form = $('#form');
form.addEventListener('submit', (e) => {
  e.preventDefault();
  busy(form, async () => {
    try {
      await api('POST', '/api/auth/signup', { name: form.name.value, email: form.email.value, password: form.password.value });
      location.href = '/trips';
    } catch (err) {
      showError($('#error'), err);
    }
  });
});
