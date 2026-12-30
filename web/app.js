import { checkImage } from './check-image.js';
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
let validImage;
let activeRequest;
function clearCaptcha() {
  session = '';
  byId('answer').value = '';
  byId('captchaImage').removeAttribute('src');
}
function clearAccount() {
  clearCaptcha();
  form.elements.account.value = '';
  password.value = '';
  showPassword(false);
  validImage = undefined;
  byId('image').value = '';
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = '';
  preview.hidden = true;
  preview.removeAttribute('src');
  filename.textContent = defaultHint;
}
const waits = new Map();
const accountKey = () => form.elements.account.value.trim().toLowerCase();
function showWait(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return;
  waits.set(accountKey(), Date.now() + seconds * 1000);
  sync();
}
const updateLabel = byId('update-label');
const defaultLabel = updateLabel.textContent;
let tick;
form.elements.account.addEventListener('input', sync);
const messages = {
  account_pending: 'Tài khoản này đang có yêu cầu đổi ảnh. Hãy hoàn tất yêu cầu đang mở.',
  terms_required: 'Vui lòng đọc và đồng ý với điều khoản hiện tại trước khi cập nhật ảnh.',
  invalid_argument: 'Kiểm tra tài khoản, mật khẩu và ảnh đã chọn.',
  unsupported_format: 'Định dạng ảnh chưa được hỗ trợ. Với ảnh HEIC, hãy xuất sang JPG hoặc PNG.',
  invalid_image: 'Không thể đọc ảnh. Hãy chọn ảnh khác.',
  image_too_large: 'Ảnh vượt giới hạn 32 MiB hoặc 24 triệu điểm ảnh. Vui lòng chọn ảnh khác.',
  login_rejected: 'Garena từ chối đăng nhập. Hãy kiểm tra thông tin tài khoản.',
  invalid_state: 'Phiên xác minh đã kết thúc. Hãy gửi lại yêu cầu.',
  busy: 'Máy chủ đang bận. Hãy thử lại sau.',
  http_error: 'Chưa xác nhận được kết quả khi trao đổi với Garena. Hãy kiểm tra avatar trong game trước khi thử lại.',
  network_error: 'Không xác nhận được kết quả. Hãy kiểm tra ảnh trong tài khoản trước khi thử lại.',
  captcha_fetch_failed: 'Không tải được ảnh CAPTCHA từ Garena.',
  worker_missing: 'Máy chủ chưa cài bộ xử lý đổi ảnh.',
};
const stepLabels = {
  login: 'đăng nhập Garena',
  captcha: 'xác minh CAPTCHA',
  upload_init: 'khởi tạo lượt tải ảnh',
  upload_image: 'tải dữ liệu ảnh',
  confirm: 'xác nhận cập nhật avatar',
};
function status(message, error = false) {
  byId('status').textContent = message;
  byId('status').className = error ? 'error' : '';
}
function sync() {
  clearTimeout(tick);
  const now = Date.now();
  for (const [key, end] of waits) if (end <= now) waits.delete(key);
  const remaining = Math.max(0, Math.ceil(((waits.get(accountKey()) || 0) - now) / 1000));
  updateLabel.textContent = remaining ? `Đổi ảnh lại sau ${remaining} giây ` : defaultLabel;
  if (waits.size) tick = setTimeout(sync, 1000);
  fields.disabled = busy || Boolean(session);
  byId('update').disabled = remaining > 0 || fields.disabled || !consent.checked || !validImage || validImage !== byId('image').files[0];
  form.elements.account.disabled = !consent.checked;
  form.elements.password.disabled = !consent.checked;
  togglePassword.disabled = fields.disabled || !consent.checked;
  if (togglePassword.disabled) showPassword(false);
  byId('agree').hidden = consent.checked;
  byId('challenge').hidden = !session;
  for (const control of verify.elements) control.disabled = busy;
}
byId('image').addEventListener('change', async event => {
  const input = event.target;
  const file = input.files[0];
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  const url = file ? URL.createObjectURL(file) : '';
  previewUrl = url;
  validImage = undefined;
  preview.hidden = true;
  preview.removeAttribute('src');
  filename.textContent = file ? 'Đang kiểm tra ảnh…' : defaultHint;
  status('');
  sync();
  if (!file) return;
  try {
    await checkImage(file, url);
    if (previewUrl !== url) return;
    preview.src = url;
    await preview.decode();
    if (previewUrl !== url) return;
    preview.hidden = false;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    if (previewUrl !== url) return;
    validImage = file;
    filename.textContent = file.name + ' · Sẵn sàng để gửi';
  } catch (error) {
    if (previewUrl !== url) return;
    URL.revokeObjectURL(url);
    previewUrl = '';
    input.value = '';
    filename.textContent = error.message;
  }
  sync();
});
async function submit(path, payload, progress) {
  if (busy) return;
  const request = new AbortController();
  activeRequest = request;
  busy = true;
  sync();
  status(progress);
  try {
    const headers = {'X-Avatar-Request':'1'};
    const json = !(payload instanceof FormData);
    if (json) headers['Content-Type'] = 'application/json';
    const response = await fetch('/api/' + path, {
      method:'POST', headers, signal:request.signal, body: json ? JSON.stringify(payload) : payload,
    });
    const result = await response.json();
    if (request.signal.aborted) return;
    if (result.code === 'captcha_required' && result.session && result.captcha_image) {
      session = result.session;
      byId('captchaImage').src = 'data:image/png;base64,' + result.captcha_image;
      byId('answer').value = '';
      status('Nhập mã trong ảnh để tiếp tục.');
    } else if (result.ok && result.code === 'done') {
      showWait(result.retryAfter);
      clearAccount();
      status('Đã cập nhật ảnh đại diện Garena. Bạn có thể nhập tài khoản khác.');
    } else if (result.code === 'account_cooldown') {
      showWait(Number(response.headers.get('Retry-After')));
      status('Tài khoản vừa đổi ảnh thành công. Hãy chờ hết đếm ngược để đổi lại.');
    } else if (path === 'cancel' && (result.code === 'cancelled' || result.code === 'invalid_state')) {
      clearAccount();
      status('Phiên cũ đã đóng. Bạn có thể nhập tài khoản khác.');
    } else {
      if (path !== 'cancel' && result.code !== 'busy') clearCaptcha();
      const step = stepLabels[result.step];
      const message = messages[result.code] || 'Yêu cầu chưa hoàn tất.';
      status(step ? `Lỗi ở bước ${step} (${result.code}). ${message}` : `${message} (${result.code})`, true);
    }
  } catch {
    if (request.signal.aborted) return;
    status(messages.network_error, true);
  } finally {
    if (activeRequest === request) {
      activeRequest = undefined;
      busy = false;
      sync();
      if (session) byId('answer').focus();
      else if (path === 'cancel') form.elements.account.focus();
    }
  }
}
form.addEventListener('submit', event => {
  event.preventDefault();
  if (byId('update').disabled || !validImage || validImage !== byId('image').files[0]) return;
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
window.addEventListener('pagehide', () => {
  activeRequest?.abort();
  activeRequest = undefined;
  busy = false;
  if (session) {
    void fetch('/api/cancel', { method: 'POST', keepalive: true,
      headers: {'Content-Type':'application/json', 'X-Avatar-Request':'1'},
      body: JSON.stringify({session}),
    }).catch(() => {});
  }
  clearAccount();
  consent.checked = false;
  status('');
  sync();
});
window.addEventListener('pageshow', event => {
  if (event.persisted && !terms.open) terms.showModal();
});
clearAccount();
sync();
terms.showModal();
