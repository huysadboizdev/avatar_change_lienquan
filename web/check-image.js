// Inspect the file itself: the filename and picker MIME type can be misleading.
export async function checkImage(file, url) {
  if (file.size > 32 * 1024 * 1024)
    throw new Error('Ảnh vượt 32 MiB. Hãy giảm dung lượng hoặc chọn ảnh khác.');
  const b = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const signature = String.fromCharCode(...b);
  const supported = (b[0] === 255 && b[1] === 216 && b[2] === 255) ||
    signature.startsWith('\x89PNG\r\n\x1a\n') || signature.startsWith('BM') ||
    signature.startsWith('GIF87a') || signature.startsWith('GIF89a') ||
    (signature.startsWith('RIFF') && signature.slice(8) === 'WEBP');
  if (!supported) throw new Error('Định dạng chưa được hỗ trợ. Hãy xuất ảnh thành JPG hoặc PNG rồi chọn lại.');
  const image = new Image();
  image.src = url;
  try { await image.decode(); }
  catch { throw new Error('Không đọc được ảnh. Hãy mở ảnh gốc, lưu lại thành JPG hoặc PNG rồi chọn lại.'); }
  if (image.naturalWidth * image.naturalHeight > 24_000_000)
    throw new Error('Ảnh vượt 24 triệu điểm ảnh. Hãy giảm kích thước, ví dụ xuống 6000 × 4000 px hoặc nhỏ hơn.');
}
