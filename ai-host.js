// Mira Studio — tiến trình AI riêng (utilityProcess): chạy ai-native.js ngoài tiến trình chính,
// để app không đơ khi nạp mô hình và AI có sập cũng không kéo app sập theo.
const AI = require('./ai-native');
process.parentPort.on('message', async ({ data }) => {
  const { id, fn, args } = data;
  try { const v = fn === 'available' ? AI.available : await AI[fn](...args); process.parentPort.postMessage({ id, ok: true, v }); }
  catch (e) { process.parentPort.postMessage({ id, ok: false, error: String(e?.message || e) }); }
});
