const byId = id => document.getElementById(id);
const form = byId('change');
const password = byId('password');
const togglePassword = byId('toggle-password');
function showPassword(visible) {
  password.type = visible ? 'text' : 'password';
  togglePassword.textContent = visible ? 'Ẩn' : 'Hiện';
  togglePassword.setAttribute('aria-label', togglePassword.textContent + ' mật khẩu');
}
togglePassword.addEventListener('click', () => showPassword(password.type === 'password'));
window.addEventListener('pageshow', () => showPassword(false));
const fields = byId('fields');
const verify = byId('verify');
const preview = byId('preview');
const filename = byId('filename');
const defaultHint = filename.textContent;
const consent = byId('consent');
const terms = byId('terms');
byId('coffee-open').addEventListener('click', () => byId('coffee').showModal());
for (const button of document.querySelectorAll('[data-terms]')) {
  button.addEventListener('click', () => terms.showModal());
}
consent.checked = false;
consent.addEventListener('change', () => {
  if (consent.checked) {
    consent.checked = false;
    terms.showModal();
  } else {
    form.elements.password.value = '';
  }
  sync();
});
byId('agree').addEventListener('click', () => {
  consent.checked = true;
  terms.close();
  sync();
  if (!fields.disabled) form.elements.account.focus();
});
let session = '';
let busy = false;
let previewUrl = '';
const messages = {
  terms_required: 'Vui lòng đọc và đồng ý với điều khoản hiện tại trước khi cập nhật ảnh.',
  invalid_argument: 'Kiểm tra tài khoản, mật khẩu và ảnh đã chọn.',
  unsupported_format: 'Định dạng ảnh chưa được hỗ trợ. Với ảnh HEIC, hãy xuất sang JPG hoặc PNG.',
  invalid_image: 'Không thể đọc ảnh. Hãy chọn ảnh khác.',
  image_too_large: 'Ảnh vượt giới hạn 32 MiB hoặc 24 triệu điểm ảnh. Vui lòng chọn ảnh khác.',
  login_rejected: 'Garena từ chối đăng nhập. Hãy kiểm tra thông tin tài khoản.',
  invalid_state: 'Phiên xác minh đã kết thúc. Hãy gửi lại yêu cầu.',
  busy: 'Máy chủ đang bận. Hãy thử lại sau.',
  network_error: 'Không xác nhận được kết quả. Hãy kiểm tra ảnh trong tài khoản trước khi thử lại.',
  captcha_fetch_failed: 'Không tải được ảnh CAPTCHA từ Garena.',
  worker_missing: 'Máy chủ chưa cài bộ xử lý đổi ảnh.',
};
function status(message, error = false) {
  byId('status').textContent = message;
  byId('status').className = error ? 'error' : '';
}
function sync() {
  fields.disabled = busy || Boolean(session);
  byId('update').disabled = fields.disabled || !consent.checked || !byId('image').files.length;
  form.elements.account.disabled = !consent.checked;
  form.elements.password.disabled = !consent.checked;
  togglePassword.disabled = fields.disabled || !consent.checked;
  if (togglePassword.disabled) showPassword(false);
  byId('agree').hidden = consent.checked;
  byId('challenge').hidden = !session;
  for (const control of verify.elements) control.disabled = busy;
}
byId('image').addEventListener('change', event => {
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  const input = event.target;
  const file = input.files[0];
  preview.hidden = true;
  preview.removeAttribute('src');
  filename.textContent = defaultHint;
  status('');
  sync();
  if (!file) return;
  if (file.size > 32 * 1024 * 1024) {
    input.value = '';
    sync();
    filename.textContent = 'Ảnh vượt quá 32 MiB. Vui lòng chọn ảnh khác.';
    status(filename.textContent, true);
    return;
  }
  filename.textContent = file.name;
  previewUrl = URL.createObjectURL(file);
  preview.onload = () => { preview.hidden = false; };
  preview.onerror = () => status('Trình duyệt chưa đọc được ảnh xem trước. Bạn có thể chọn tệp JPG hoặc PNG.', true);
  preview.src = previewUrl;
});
async function submit(path, payload, progress) {
  if (busy) return;
  busy = true;
  sync();
  status(progress);
  try {
    const headers = {'X-Avatar-Request':'1'};
    const json = !(payload instanceof FormData);
    if (json) headers['Content-Type'] = 'application/json';
    const response = await fetch('/api/' + path, {
      method:'POST', headers, body: json ? JSON.stringify(payload) : payload,
    });
    const result = await response.json();
    session = '';
    if (result.code === 'captcha_required' && result.session && result.captcha_image) {
      session = result.session;
      byId('captchaImage').src = 'data:image/png;base64,' + result.captcha_image;
      byId('answer').value = '';
      status('Nhập mã trong ảnh để tiếp tục.');
    } else if (result.ok && result.code === 'done') {
      status('Đã cập nhật ảnh đại diện Garena.');
    } else if (result.ok && result.code === 'cancelled') {
      status('Đã hủy yêu cầu.');
    } else {
      status(messages[result.code] || 'Không thể hoàn tất yêu cầu (' + result.code + ').', true);
    }
  } catch {
    session = '';
    status(messages.network_error, true);
  } finally {
    busy = false;
    sync();
    if (session) byId('answer').focus();
    else byId('captchaImage').removeAttribute('src');
  }
}
form.addEventListener('submit', event => {
  event.preventDefault();
  if (busy || session || !consent.checked) return;
  const payload = new FormData(form);
  form.elements.password.value = '';
  submit('change', payload, 'Đang xử lý ảnh và kết nối Garena…');
});
verify.addEventListener('submit', event => {
  event.preventDefault();
  const answer = byId('answer').value.trim();
  if (session && answer) submit('captcha', {session, answer}, 'Đang xác minh…');
});
byId('cancel').addEventListener('click', () => submit('cancel', {session}, 'Đang hủy…'));
sync();
terms.showModal();
