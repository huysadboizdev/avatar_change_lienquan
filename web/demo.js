const preview = document.querySelector('#preview');
const status = document.querySelector('#status');
let url;
document.querySelector('#image').addEventListener('change', async event => {
  if (url) URL.revokeObjectURL(url);
  preview.hidden = true;
  preview.removeAttribute('src');
  status.textContent = '';
  const file = event.target.files[0];
  const current = file ? URL.createObjectURL(file) : '';
  url = current;
  if (!file) return;
  try {
    await checkImage(file, current);
    if (url !== current) return;
    preview.src = current;
    preview.hidden = false;
  } catch (error) {
    if (url !== current) return;
    URL.revokeObjectURL(current);
    url = '';
    event.target.value = '';
    status.textContent = error.message;
  }
});
import { checkImage } from './check-image.js';
