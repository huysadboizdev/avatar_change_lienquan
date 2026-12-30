import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as sleep } from 'node:timers/promises';

export function openStats(path) {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA busy_timeout = 3000;
    CREATE TABLE IF NOT EXISTS counters (name TEXT PRIMARY KEY, total INTEGER NOT NULL)`);
  const increment = db.prepare(`INSERT INTO counters VALUES (?, 1)
    ON CONFLICT(name) DO UPDATE SET total = total + 1`);
  const read = db.prepare('SELECT name, total FROM counters');
  return {
    count(name) {
      try { increment.run(name); }
      catch { console.error('Không ghi được bộ đếm thống kê. Kiểm tra dung lượng và quyền ghi.'); }
    },
    report() {
      const totals = Object.fromEntries(read.all().map(row => [row.name, row.total]));
      const { home = 0, demo = 0, attempts = 0, successes = 0 } = totals;
      return [
        'Avatar Liên Quân HuyDev · Tổng quan',
        'Lượt truy cập: ' + (home + demo),
        '  Trang đổi ảnh: ' + home,
        '  Trang giới thiệu: ' + demo,
        'Lượt bắt đầu đổi ảnh: ' + attempts,
        'Lượt đổi thành công: ' + successes,
      ].join('\n');
    },
  };
}

export function telegramReply(message, adminId, stats) {
  if (message?.chat?.type !== 'private' || String(message.from?.id) !== adminId ||
      String(message.chat.id) !== adminId) return;
  const command = message.text?.trim().split(/\s/)[0];
  if (command === '/stats') return stats.report();
  if (command === '/start') return 'Gửi /stats để xem tổng quan website.';
}

export async function pollTelegram(token, adminId, stats) {
  let offset = 0;
  async function call(method, payload) {
    const response = await fetch('https://api.telegram.org/bot' + token + '/' + method, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload), signal: AbortSignal.timeout(40_000),
    });
    const data = await response.json();
    if (!data.ok) throw Object.assign(new Error('Telegram API'), {
      status: data.error_code, retry: data.parameters?.retry_after,
    });
    return data.result;
  }
  for (;;) {
    try {
      const updates = await call('getUpdates', { offset, timeout: 25, allowed_updates: ['message'] });
      for (const update of updates) {
        const text = telegramReply(update.message, adminId, stats);
        if (text) await call('sendMessage', { chat_id: adminId, text });
        offset = update.update_id + 1;
      }
    } catch (err) {
      console.warn('Telegram tạm ngừng phản hồi. Mã lỗi:', Number(err.status) || 'network');
      await sleep(Math.max(5, Number(err.retry) || 0) * 1000);
    }
  }
}
