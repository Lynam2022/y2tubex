/*
const fs = require('fs');
const path = require('path');

// Tự động nạp biến môi trường từ file .env nếu chưa có (chống lỗi dotenv)
function manualEnvLoad() {
  const envPath = path.join(__dirname, '.env');
  if (fs.existsSync(envPath)) {
    const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
    for (const line of lines) {
      if (!line || line.startsWith('#')) continue;
      const idx = line.indexOf('=');
      if (idx === -1) continue;
      const key = line.slice(0, idx).trim();
      const val = line.slice(idx + 1).trim();
      if (!process.env[key] && val) process.env[key] = val;
    }
  }
}

// CẤU HÌNH EMAIL TRỰC TIẾP (KHÔNG DÙNG .env)
const GMAIL_USER = 'kdbogo8@gmail.com'; // Thay bằng email thật
const GMAIL_PASS = 'ztae owus lisn scsz';    // Thay bằng app password thật
const ALERT_EMAIL = 'lythehoainam2023@gmail.com'; // Thay bằng email nhận cảnh báo

console.log('GMAIL_USER:', GMAIL_USER);
console.log('GMAIL_PASS:', GMAIL_PASS ? '***' : undefined);
console.log('ALERT_EMAIL:', ALERT_EMAIL);

const nodemailer = require('nodemailer');

const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: GMAIL_USER,
    pass: GMAIL_PASS
  }
});

async function sendErrorAlert(subject, message) {
  await transporter.sendMail({
    from: `"Y2TubeX Alert" <${GMAIL_USER}>`,
    to: ALERT_EMAIL || GMAIL_USER,
    subject,
    text: message
  });
}

module.exports = { sendErrorAlert };
*/ 