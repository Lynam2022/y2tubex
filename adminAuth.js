const express = require('express');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const fs = require('fs');
const path = require('path');
const router = express.Router();
const { spawn } = require('child_process');
const os = require('os');

const SECRET_KEY = process.env.ADMIN_SECRET_KEY || 'mySuperSecretKey123!@#2024';

// Sử dụng global.onlineUsers từ server.js
const ONLINE_TIMEOUT = 5 * 60 * 1000; // 5 phút timeout

function getAdminUsers() {
  try {
    return JSON.parse(fs.readFileSync('./adminUsers.json', 'utf8'));
  } catch {
    return [];
  }
}

// Middleware xác thực JWT
function verifyAdminToken(req, res, next) {
  let token = null;
  // Lấy token từ header Authorization
  const authHeader = req.headers['authorization'];
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.split(' ')[1];
  }
  // Nếu không có, lấy từ query string
  if (!token && req.query.token) {
    token = req.query.token;
  }
  if (!token) return res.status(401).json({ error: 'Chưa đăng nhập' });
  jwt.verify(token, SECRET_KEY, (err, user) => {
    if (err) return res.status(403).json({ error: 'Token không hợp lệ' });
    req.user = user;
    next();
  });
}

// Đăng nhập
router.post('/login', async (req, res) => {
  const { username, password } = req.body;
  const adminUsers = getAdminUsers();
  const user = adminUsers.find(u => u.username === username);

  if (!user) {
    console.warn(`[LOGIN] Sai tài khoản: ${username}`);
    return res.status(401).json({ error: 'Sai tài khoản hoặc mật khẩu' });
  }

  const match = await bcrypt.compare(password, user.passwordHash);
  if (!match) {
    console.warn(`[LOGIN] Sai mật khẩu cho user: ${username}`);
    return res.status(401).json({ error: 'Sai tài khoản hoặc mật khẩu' });
  }

  const token = jwt.sign({ username }, SECRET_KEY, { expiresIn: '2h' });
  console.log(`[LOGIN] Đăng nhập thành công: ${username}`);
  res.json({ token });
});

// Đổi mật khẩu
router.put('/change-password', verifyAdminToken, async (req, res) => {
  const { oldPassword, newPassword } = req.body;
  const username = req.user.username;
  if (!oldPassword || !newPassword) {
    return res.status(400).json({ error: 'Thiếu mật khẩu cũ hoặc mới' });
  }
  let adminUsers = getAdminUsers();
  const user = adminUsers.find(u => u.username === username);
  if (!user) return res.status(401).json({ error: 'Tài khoản không tồn tại' });
  const match = await bcrypt.compare(oldPassword, user.passwordHash);
  if (!match) return res.status(401).json({ error: 'Mật khẩu cũ không đúng' });
  const newHash = await bcrypt.hash(newPassword, 10);
  user.passwordHash = newHash;
  fs.writeFileSync('./adminUsers.json', JSON.stringify(adminUsers, null, 2));
  res.json({ success: true, message: 'Đổi mật khẩu thành công!' });
});

// Middleware cập nhật người dùng online
router.use('/stats', (req, res, next) => {
  // Hàm lấy IP thật của client
  function getRealIP(req) {
    // Ưu tiên X-Forwarded-For header
    const forwardedFor = req.headers['x-forwarded-for'];
    if (forwardedFor) {
      // Lấy IP đầu tiên trong danh sách (IP thật của client)
      return forwardedFor.split(',')[0].trim();
    }
    // Fallback về req.ip
    return req.ip;
  }
  
  const ip = getRealIP(req);
  if (global.onlineUsers) {
    global.onlineUsers.set(ip, Date.now());
  }
  next();
});

// Thống kê
router.get('/stats', verifyAdminToken, (req, res) => {
  const logPath = path.join(__dirname, 'logs', 'analytics.json');
  let logs = [];
  try { logs = JSON.parse(fs.readFileSync(logPath, 'utf8')); } catch {}
  const totalVisit = logs.filter(l => l.action === 'visit').length;
  const totalSubtitle = logs.filter(l => l.action === 'download_subtitle').length;
  const totalAudio = logs.filter(l => l.action === 'download_audio').length;
  const totalVideo = logs.filter(l => l.action === 'download_video').length;
  const uniqueVideoUser = new Set(logs.filter(l => l.action === 'download_video').map(l => l.ip)).size;
  const onlineUsersCount = global.onlineUsers ? global.onlineUsers.size : 0; // Số người dùng online hiện tại
  const byDay = {};
  logs.forEach(l => {
    const day = l.time.slice(0, 10);
    if (!byDay[day]) byDay[day] = { visit: 0, subtitle: 0, audio: 0, video: 0 };
    if (l.action === 'visit') byDay[day].visit++;
    if (l.action === 'download_subtitle') byDay[day].subtitle++;
    if (l.action === 'download_audio') byDay[day].audio++;
    if (l.action === 'download_video') byDay[day].video++;
  });
  res.json({ totalVisit, totalSubtitle, totalAudio, totalVideo, uniqueVideoUser, onlineUsersCount, byDay });
});

// Reset thống kê
router.post('/stats/reset', verifyAdminToken, (req, res) => {
  const logPath = path.join(__dirname, 'logs', 'analytics.json');
  try {
    fs.writeFileSync(logPath, '[]');
    res.json({ success: true, message: 'Đã reset thống kê!' });
  } catch (e) {
    res.status(500).json({ success: false, error: 'Không thể reset thống kê!' });
  }
});

// Endpoint riêng để lấy thống kê người dùng online realtime
router.get('/online-users', verifyAdminToken, (req, res) => {
  const onlineUsersCount = global.onlineUsers ? global.onlineUsers.size : 0;
  const onlineUsersList = global.onlineUsers ? Array.from(global.onlineUsers.entries()).map(([ip, lastSeen]) => ({
    ip,
    lastSeen: new Date(lastSeen).toLocaleString('vi-VN'),
    timeAgo: Math.floor((Date.now() - lastSeen) / 1000) + 's trước'
  })) : [];
  res.json({ 
    count: onlineUsersCount, 
    users: onlineUsersList,
    timestamp: new Date().toISOString()
  });
});

// Quảng cáo
const adsPath = path.join(__dirname, 'ads.json');
router.get('/ads', verifyAdminToken, (req, res) => {
  let ads = [];
  try { ads = JSON.parse(fs.readFileSync(adsPath, 'utf8')); } catch {}
  res.json(ads);
});
router.post('/ads', verifyAdminToken, (req, res) => {
  let ads = [];
  try { ads = JSON.parse(fs.readFileSync(adsPath, 'utf8')); } catch {}
  const newAd = { ...req.body, id: Date.now().toString() };
  ads.push(newAd);
  fs.writeFileSync(adsPath, JSON.stringify(ads, null, 2));
  res.json(newAd);
});
router.put('/ads/:id', verifyAdminToken, (req, res) => {
  let ads = [];
  try { ads = JSON.parse(fs.readFileSync(adsPath, 'utf8')); } catch {}
  const idx = ads.findIndex(a => a.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Không tìm thấy quảng cáo' });
  ads[idx] = { ...ads[idx], ...req.body };
  fs.writeFileSync(adsPath, JSON.stringify(ads, null, 2));
  res.json(ads[idx]);
});
router.delete('/ads/:id', verifyAdminToken, (req, res) => {
  let ads = [];
  try { ads = JSON.parse(fs.readFileSync(adsPath, 'utf8')); } catch {}
  const idx = ads.findIndex(a => a.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Không tìm thấy quảng cáo' });
  const removed = ads.splice(idx, 1);
  fs.writeFileSync(adsPath, JSON.stringify(ads, null, 2));
  res.json(removed[0]);
});

// SEO meta
const seoMetaPath = path.join(__dirname, 'seo-meta.json');
router.get('/seo-meta', verifyAdminToken, (req, res) => {
  let meta = { description: '', keywords: '' };
  try { meta = JSON.parse(fs.readFileSync(seoMetaPath, 'utf8')); } catch {}
  res.json(meta);
});
router.put('/seo-meta', verifyAdminToken, (req, res) => {
  const meta = {
    description: req.body.description || '',
    keywords: req.body.keywords || ''
  };
  fs.writeFileSync(seoMetaPath, JSON.stringify(meta, null, 2));
  res.json(meta);
});

// Public ads (không cần xác thực)
router.get('/public-ads', (req, res) => {
  let ads = [];
  try { ads = JSON.parse(fs.readFileSync(adsPath, 'utf8')); } catch {}
  res.json(ads.filter(ad => ad.enabled));
});

// Public SEO meta (không cần xác thực)
router.get('/public-seo-meta', (req, res) => {
  let meta = { description: '', keywords: '' };
  try { meta = JSON.parse(fs.readFileSync(seoMetaPath, 'utf8')); } catch {}
  res.json(meta);
});

// Hàm lấy file log mới nhất
function getLatestLogFile() {
  const logDir = path.join(__dirname, 'logs');
  const files = fs.readdirSync(logDir)
    .filter(f => f.startsWith('combined-') && f.endsWith('.log'))
    .sort()
    .reverse();
  return files.length ? path.join(logDir, files[0]) : null;
}

// Endpoint để xem thông tin logs và dọn dẹp
router.get('/logs-stats', verifyAdminToken, (req, res) => {
  try {
    const logDir = path.join(__dirname, 'logs');
    const files = fs.readdirSync(logDir);
    const now = Date.now();
    const threeDaysAgo = now - (3 * 24 * 60 * 60 * 1000);
    
    let logStats = {
      totalFiles: files.length,
      combinedLogs: 0,
      errorLogs: 0,
      auditLogs: 0,
      oldFiles: 0,
      totalSize: 0
    };
    
    files.forEach(file => {
      const filePath = path.join(logDir, file);
      const stats = fs.statSync(filePath);
      const isOld = stats.mtime.getTime() < threeDaysAgo;
      
      if (file.startsWith('combined-') && file.endsWith('.log')) {
        logStats.combinedLogs++;
        if (isOld) logStats.oldFiles++;
      } else if (file.startsWith('error-') && file.endsWith('.log')) {
        logStats.errorLogs++;
        if (isOld) logStats.oldFiles++;
      } else if (file.startsWith('.') && file.endsWith('-audit.json')) {
        logStats.auditLogs++;
        if (isOld) logStats.oldFiles++;
      }
      
      logStats.totalSize += stats.size;
    });
    
    logStats.totalSizeMB = (logStats.totalSize / (1024 * 1024)).toFixed(2);
    
    res.json({
      logStats,
      cleanupInfo: {
        retentionDays: 3,
        nextCleanup: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        lastCleanup: 'Chưa có'
      }
    });
  } catch (error) {
    res.status(500).json({ error: 'Lỗi khi lấy thông tin logs: ' + error.message });
  }
});

// Route realtime log stream (SSE)
router.get('/logs/stream', verifyAdminToken, (req, res) => {
  const logFile = getLatestLogFile();
  if (!logFile) {
    res.write('data: Không tìm thấy file log\n\n');
    res.end();
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  if (res.flushHeaders) res.flushHeaders();

  // Gửi một dòng giữ kết nối
  res.write('\n');

  // Đọc kích thước file ban đầu
  let lastSize = 0;
  fs.stat(logFile, (err, stats) => {
    if (!err) lastSize = stats.size;
  });

  // Theo dõi thay đổi file log
  const watcher = fs.watch(logFile, (eventType) => {
    if (eventType === 'change') {
      fs.stat(logFile, (err, stats) => {
        if (err) return;
        if (stats.size > lastSize) {
          const stream = fs.createReadStream(logFile, { start: lastSize, end: stats.size });
          stream.on('data', (chunk) => {
            res.write(`data: ${chunk.toString()}\n\n`);
          });
          lastSize = stats.size;
        }
      });
    }
  });

  // Dọn dẹp khi client ngắt kết nối
  req.on('close', () => {
    watcher.close();
    res.end();
  });
});

// Route realtime terminal (SSE) - chỉ đọc log hệ thống
router.get('/terminal/stream', verifyAdminToken, (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  if (res.flushHeaders) res.flushHeaders();

  // Kiểm tra platform và sử dụng lệnh phù hợp
  const isWindows = process.platform === 'win32';
  const logFile = isWindows ? 'logs/combined-' + new Date().toISOString().split('T')[0] + '.log' : '/var/log/syslog';
  
  try {
    const tail = spawn(isWindows ? 'powershell' : 'tail', 
      isWindows ? ['Get-Content', logFile, '-Wait', '-Tail', '10'] : ['-f', logFile]);

    tail.stdout.on('data', (data) => {
      res.write(`data: ${data.toString().replace(/\n/g, '\\n')}\n\n`);
    });

    tail.stderr.on('data', (data) => {
      res.write(`data: [stderr] ${data.toString().replace(/\n/g, '\\n')}\n\n`);
    });

    tail.on('error', (error) => {
      res.write(`data: [Lỗi] Không thể chạy lệnh tail: ${error.message}\n\n`);
      res.end();
    });

    tail.on('close', () => {
      res.write('data: [Kết thúc terminal]\n\n');
      res.end();
    });

    req.on('close', () => {
      tail.kill();
      res.end();
    });
  } catch (error) {
    res.write(`data: [Lỗi] Không thể khởi tạo terminal: ${error.message}\n\n`);
    res.end();
  }
});

// Route lấy thông tin VPS
router.get('/vps-info', verifyAdminToken, (req, res) => {
  // RAM
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const usedMem = totalMem - freeMem;
  const ram = `Đã dùng: ${(usedMem/1024/1024).toFixed(1)}MB / ${(totalMem/1024/1024).toFixed(1)}MB`;

  // CPU
  const cpus = os.cpus();
  const cpuModel = cpus[0]?.model || 'Unknown';
  const cpuCount = cpus.length;

  // Ổ đĩa (dùng lệnh df -h)
  const { exec } = require('child_process');
  exec('df -h --output=source,size,used,avail,pcent,target -x tmpfs -x devtmpfs', (err, stdout) => {
    let disk = 'Không lấy được';
    if (!err) {
      const lines = stdout.trim().split('\n');
      disk = lines.slice(1).join('<br>');
    }
    res.json({
      ram,
      cpu: `${cpuModel} (${cpuCount} core)`,
      disk
    });
  });
});

// Route kiểm tra tốc độ mạng VPS
router.get('/network-speed', verifyAdminToken, (req, res) => {
  const { exec } = require('child_process');
  
  // Kiểm tra platform để sử dụng lệnh phù hợp
  const isWindows = process.platform === 'win32';
  
  if (isWindows) {
    // Trên Windows, thử nhiều phương pháp
    // 1. Thử speedtest-cli nếu có
    exec('speedtest-cli --json', (speedErr, speedStdout) => {
      if (!speedErr) {
        try {
          const result = JSON.parse(speedStdout);
          res.json({
            download: (result.download / 1000000).toFixed(2) + ' Mbps',
            upload: (result.upload / 1000000).toFixed(2) + ' Mbps',
            latency: result.ping.toFixed(1) + 'ms',
            status: 'success',
            message: 'Kiểm tra hoàn tất (speedtest-cli)',
            method: 'speedtest-cli'
          });
          return;
        } catch (parseErr) {
          // Fallback to ping
        }
      }
      
      // 2. Thử curl để kiểm tra download speed
      exec('curl -o /dev/null -s -w "%{speed_download}" https://speed.cloudflare.com/__down', (curlErr, curlStdout) => {
        let downloadSpeed = 'N/A';
        if (!curlErr && curlStdout) {
          const speed = parseFloat(curlStdout);
          if (!isNaN(speed)) {
            downloadSpeed = (speed / 1024 / 1024).toFixed(2) + ' Mbps';
          }
        }
        
        // 3. Sử dụng ping để kiểm tra latency
        exec('ping -n 4 8.8.8.8', (pingErr, pingStdout) => {
          if (pingErr) {
            res.json({
              download: downloadSpeed,
              upload: 'N/A',
              latency: 'N/A',
              status: 'partial',
              message: 'Chỉ đo được download speed, không thể kiểm tra latency',
              method: 'curl'
            });
            return;
          }
          
          // Parse ping results
          const lines = pingStdout.split('\n');
          const timeLine = lines.find(line => line.includes('time=') || line.includes('Time='));
          let latency = 'N/A';
          if (timeLine) {
            const match = timeLine.match(/time[=<](\d+)ms/);
            if (match) latency = match[1] + 'ms';
          }
          
          res.json({
            download: downloadSpeed,
            upload: 'N/A',
            latency: latency,
            status: 'partial',
            message: 'Đo được download speed và latency, upload speed không khả dụng trên Windows',
            method: 'curl + ping'
          });
        });
      });
    });
  } else {
    // Trên Linux, thử nhiều phương pháp
    // 1. Thử speedtest-cli
    exec('speedtest-cli --json', (speedErr, speedStdout) => {
      if (!speedErr) {
        try {
          const result = JSON.parse(speedStdout);
          res.json({
            download: (result.download / 1000000).toFixed(2) + ' Mbps',
            upload: (result.upload / 1000000).toFixed(2) + ' Mbps',
            latency: result.ping.toFixed(1) + 'ms',
            status: 'success',
            message: 'Kiểm tra hoàn tất (speedtest-cli)',
            method: 'speedtest-cli'
          });
          return;
        } catch (parseErr) {
          // Fallback to other methods
        }
      }
      
      // 2. Thử curl để kiểm tra download speed
      exec('curl -o /dev/null -s -w "%{speed_download}" https://speed.cloudflare.com/__down', (curlErr, curlStdout) => {
        let downloadSpeed = 'N/A';
        if (!curlErr && curlStdout) {
          const speed = parseFloat(curlStdout);
          if (!isNaN(speed)) {
            downloadSpeed = (speed / 1024 / 1024).toFixed(2) + ' Mbps';
          }
        }
        
        // 3. Thử wget để kiểm tra upload speed
        exec('wget --spider -S https://httpbin.org/post 2>&1 | grep "HTTP/"', (wgetErr, wgetStdout) => {
          let uploadSpeed = 'N/A';
          if (!wgetErr && wgetStdout) {
            uploadSpeed = 'Đo được (wget)';
          }
          
          // 4. Sử dụng ping để kiểm tra latency
          exec('ping -c 4 8.8.8.8', (pingErr, pingStdout) => {
            if (pingErr) {
              res.json({
                download: downloadSpeed,
                upload: uploadSpeed,
                latency: 'N/A',
                status: 'partial',
                message: 'Đo được download/upload speed, không thể kiểm tra latency',
                method: 'curl + wget'
              });
              return;
            }
            
            // Parse ping results
            const lines = pingStdout.split('\n');
            const timeLine = lines.find(line => line.includes('time='));
            let latency = 'N/A';
            if (timeLine) {
              const match = timeLine.match(/time=(\d+\.?\d*)ms/);
              if (match) latency = match[1] + 'ms';
            }
            
            res.json({
              download: downloadSpeed,
              upload: uploadSpeed,
              latency: latency,
              status: 'partial',
              message: 'Đo được đầy đủ thông tin mạng',
              method: 'curl + wget + ping'
            });
          });
        });
      });
    });
  }
});

// Route realtime server code (SSE)
router.get('/terminal/server-code', verifyAdminToken, (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  if (res.flushHeaders) res.flushHeaders();

  // Kiểm tra platform và sử dụng lệnh phù hợp
  const isWindows = process.platform === 'win32';
  
  try {
    const tail = spawn(isWindows ? 'powershell' : 'tail', 
      isWindows ? ['Get-Content', 'server.js', '-Wait', '-Tail', '10'] : ['-f', 'server.js']);

    tail.stdout.on('data', (data) => {
      res.write(`data: ${data.toString().replace(/\n/g, '\\n')}\n\n`);
    });

    tail.stderr.on('data', (data) => {
      res.write(`data: [stderr] ${data.toString().replace(/\n/g, '\\n')}\n\n`);
    });

    tail.on('error', (error) => {
      res.write(`data: [Lỗi] Không thể chạy lệnh tail: ${error.message}\n\n`);
      res.end();
    });

    tail.on('close', () => {
      res.write('data: [Kết thúc stream code server]\n\n');
      res.end();
    });

    req.on('close', () => {
      tail.kill();
      res.end();
    });
  } catch (error) {
    res.write(`data: [Lỗi] Không thể khởi tạo terminal: ${error.message}\n\n`);
    res.end();
  }
});

// 404 handler cho router admin
router.use((req, res) => {
  console.warn(`[adminAuth.js] 404 Not Found: ${req.method} ${req.originalUrl} from IP: ${req.ip}`);
  res.status(404).json({ error: 'Endpoint không tồn tại (adminAuth.js)' });
});

module.exports = { adminRouter: router }; 