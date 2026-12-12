import { startPage } from '../page.js';
import { $, $$ } from '../dom.js';

await startPage({ guestOnly: true });

// Three onboarding steps; the last one offers "Get started".
const slides = $$('[data-slide]');
const dots = $$('.dots span');
let at = 0;

function show(i) {
  at = i;
  slides.forEach((s, n) => s.classList.toggle('hidden', n !== i));
  dots.forEach((d, n) => d.classList.toggle('on', n === i));
  const last = i === slides.length - 1;
  $('#next').classList.toggle('hidden', last);
  $('#skip').classList.toggle('hidden', last);
  $('#start').classList.toggle('hidden', !last);
  if (last) $('#start').focus();
}

$('#next').addEventListener('click', () => show(Math.min(at + 1, slides.length - 1)));
