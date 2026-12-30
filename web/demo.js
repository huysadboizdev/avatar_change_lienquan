const preview = document.querySelector('#preview');
const status = document.querySelector('#status');
let url;
document.querySelector('#image').addEventListener('change', event => {
  if (url) URL.revokeObjectURL(url);
  preview.hidden = true;
  preview.removeAttribute('src');
  status.textContent = '';
  const file = event.target.files[0];
  if (!file) return;
  if (file.size > 1_000_000) {
    event.target.value = '';
    status.textContent = 'Ảnh vượt quá 1 MB. Vui lòng chọn ảnh khác.';
    return;
  }
  url = URL.createObjectURL(file);
  preview.onload = () => { preview.hidden = false; };
  preview.onerror = () => { status.textContent = 'Không đọc được ảnh. Hãy chọn tệp JPG hoặc PNG.'; };
  preview.src = url;
});
