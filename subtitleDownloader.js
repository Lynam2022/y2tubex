// subtitleDownloader.js
const { exec } = require('child_process');
const fs = require('fs');
const path = require('path');
const axios = require('axios');
const { logger } = require('./utils');
const { getTranscript, listTranscripts, YouTubeTranscriptApi } = require('youtube-transcript-js-api');
const { sendErrorAlert } = require('./mailer');
// (Đã loại bỏ mọi phần code liên quan đến ytdl-core)

// Proxy config (có thể lấy từ config.js hoặc env)
const PROXY = process.env.YTDLP_PROXY || 'http://127.0.0.1:8118';
  
// Hàm thực thi yt-dlp với proxy, retry, đa client
async function tryYtDlpDownloadSubtitle(url, lang, safeTitle, subtitleDir, downloadId, downloadProgressMap) {
  const clientTypes = ['web', 'android', 'tv'];
  let lastError = null;
  for (let attempt = 0; attempt < clientTypes.length; attempt++) {
    const clientType = clientTypes[attempt];
    if (attempt > 0) {
      logger.info(`[YT-DLP] Đổi proxy/IP trước lần thử ${attempt + 1}`);
      // Nếu có tích hợp đổi IP, gọi ở đây
      await new Promise(resolve => setTimeout(resolve, 3000));
        }
    updateDownloadProgress(downloadId, { progress: 20 + attempt * 10, message: `Đang thử tải phụ đề (client: ${clientType})...` }, downloadProgressMap);
    const baseCmd = `yt-dlp --write-auto-sub --sub-lang ${lang} --sub-format vtt --skip-download --no-check-certificate --proxy ${PROXY} --add-header "referer:youtube.com" --add-header "user-agent:Mozilla/5.0" --extractor-args "youtube:player_client=${clientType}" --force-ipv4 -o "${path.join(subtitleDir, safeTitle)}" "${url}"`;
    logger.info(`[YT-DLP] Thực thi: ${baseCmd}`);
    try {
      await new Promise((resolve, reject) => {
        exec(baseCmd, { timeout: 60000 }, (error, stdout, stderr) => {
            if (error) {
            logger.warn(`[YT-DLP] Thử client ${clientType} thất bại: ${error.message}`);
              reject(error);
            } else {
            logger.info(`[YT-DLP] Thử client ${clientType} thành công`);
            resolve();
            }
          });
        });
      // Kiểm tra file VTT
      const vttFile = path.join(subtitleDir, `${safeTitle}.${lang}.vtt`);
      if (fs.existsSync(vttFile)) {
        logger.info(`[YT-DLP] Đã tải phụ đề thành công: ${vttFile}`);
        return vttFile;
      }
      // Có thể yt-dlp lưu file không đúng tên, tìm file .vtt mới nhất
      const files = fs.readdirSync(subtitleDir).filter(f => f.endsWith('.vtt'));
      if (files.length > 0) {
        const latest = files.map(f => ({ f, t: fs.statSync(path.join(subtitleDir, f)).mtimeMs }))
          .sort((a, b) => b.t - a.t)[0].f;
        return path.join(subtitleDir, latest);
      }
    } catch (e) {
      lastError = e;
    }
  }
  throw lastError || new Error('Tất cả các lần thử yt-dlp đều thất bại');
}

// Hàm lấy danh sách phụ đề có sẵn bằng youtube-transcript-js-api
async function getAvailableSubtitles(videoUrl) {
  const videoId = extractVideoId(videoUrl);
  if (!videoId) throw new Error('URL không hợp lệ');
  const transcripts = await listTranscripts(videoId);
  return transcripts.map(t => t.language_code);
}

// Hàm lấy nội dung phụ đề bằng youtube-transcript-js-api
async function getSubtitleContent(videoUrl, lang) {
  const videoId = extractVideoId(videoUrl);
  if (!videoId) throw new Error('URL không hợp lệ');
  const transcript = await getTranscript(videoId, { lang });
  return transcript;
}

// Hàm kiểm tra URL YouTube hợp lệ
function sanitizeUrl(url) {
  // Chấp nhận cả youtube.com/watch?v= và youtu.be/ (có thể có tham số phía sau)
  return (
    /^https:\/\/(www\.)?youtube\.com\/watch\?v=[a-zA-Z0-9_-]{11}/.test(url) ||
    /^https:\/\/youtu\.be\/[a-zA-Z0-9_-]{11}(\?.*)?$/.test(url)
  );
}

// Hàm lấy tiêu đề video bằng youtubei.js
async function getVideoTitle(videoUrl) {
  const videoId = extractVideoId(videoUrl);
  if (!videoId) throw new Error('URL không hợp lệ');
  // const yt = await getYouTubeInstance(); // Removed as per new_code
  // const info = await yt.getInfo(videoId); // Removed as per new_code
  // return info.basic_info?.title || 'YouTube Video'; // Removed as per new_code
  // This function is no longer directly used by handleDownloadSubtitle,
  // but keeping it as it was not explicitly removed by the new_code.
  // If it's no longer needed, it can be removed.
  return 'YouTube Video'; // Placeholder, as getYouTubeInstance is removed
}

// Hàm lấy tiêu đề video thực tế bằng yt-dlp
function getVideoTitleYtDlp(url) {
  return new Promise((resolve, reject) => {
    exec(`yt-dlp --get-title "${url}"`, { timeout: 15000 }, (error, stdout, stderr) => {
      if (error) {
        logger.warn(`[TITLE] yt-dlp get-title failed: ${error.message}, fallback default title`);
        // fallback: lấy videoId và trả về tiêu đề mặc định
        const videoId = extractVideoId(url);
        resolve(`Video_YouTube_${videoId || 'Unknown'}`);
      } else {
        resolve(stdout.trim() || 'YouTube Video');
      }
    });
  });
}

// Hàm chuyển đổi tiêu đề thành tên file an toàn, giữ lại tiếng Việt không dấu, viết hoa chữ cái đầu mỗi từ, không có dấu chấm ở giữa
function toSafeFilename(title) {
  // Loại bỏ dấu tiếng Việt
  let safe = title.normalize('NFD').replace(/\p{Diacritic}/gu, '');
  // Thay thế các ký tự đặc biệt (kể cả dấu chấm) bằng dấu cách
  safe = safe.replace(/[^a-zA-Z0-9\s]/g, ' ');
  // Rút gọn nhiều dấu cách thành 1
  safe = safe.replace(/\s+/g, ' ').trim();
  // Viết hoa chữ cái đầu mỗi từ
  safe = safe.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');
  return `[Y2TubeX.com] ${safe}`;
}

// Hàm lấy danh sách phụ đề có sẵn
// This function is no longer directly used by handleDownloadSubtitle,
// but keeping it as it was not explicitly removed by the new_code.
// If it's no longer needed, it can be removed.
async function getAvailableSubtitles(videoUrl) {
  const baseCmd = `yt-dlp --list-subs --no-check-certificate --add-header "referer:youtube.com" --add-header "user-agent:Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36" --extractor-args "youtube:player_client=web" --extractor-args "youtube:formats=missing_pot" --force-ipv4 "${videoUrl}"`;
  
  try {
    // Kiểm tra Tor/Privoxy trước
    const proxyStatus = await checkTorPrivoxy();
    const useProxy = proxyStatus.tor || proxyStatus.privoxy;
    
    // Thực thi với retry và proxy
    const result = await executeYtDlpWithRetry(baseCmd, 3, useProxy);
    const stdout = result.stdout;
    
    const langs = [];
    const lines = stdout.split('\n');
    let parsingManual = false, parsingAuto = false;
    for (const line of lines) {
      if (line.includes('Available subtitles for')) {
        parsingManual = true;
        parsingAuto = false;
      } else if (line.includes('Available automatic captions for')) {
        parsingManual = false;
        parsingAuto = true;
      } else if (line.trim() === '' && (parsingManual || parsingAuto)) {
        parsingManual = parsingAuto = false;
      } else if ((parsingManual || parsingAuto) && line.trim() && !line.includes('Language Name') && !line.includes('Formats')) {
        const match = line.match(/^([a-zA-Z\-]+)\s{2,}/);
        if (match && match[1].length <= 10) {
          langs.push(match[1]);
        }
      }
    }
    return langs;
  } catch (error) {
    logger.error(`[GET_SUBTITLES] Lỗi lấy danh sách phụ đề: ${error.message}`);
    throw error;
  }
}

// Hàm kiểm tra file tồn tại
function fileExists(filePath) {
  return fs.existsSync(filePath);
}

// Hàm chuyển đổi VTT sang TXT và dịch
async function convertAndTranslateVTTtoTXT(input, output, lang, downloadId, downloadProgressMap) {
  const fsPromises = fs.promises;
  if (!(await fsPromises.stat(input).catch(() => false))) throw new Error('File phụ đề không tồn tại.');
  const lines = (await fsPromises.readFile(input, 'utf8')).split('\n');
  let prevLine = '';
  // Làm sạch sâu: loại bỏ dòng align, position, tag <...>, <00:00:01.871>, dòng trùng liên tiếp, dòng [hudba], [music], ...
  const textLines = lines
    .filter(line => !line.match(/^\d+$/) && !line.match(/^\d{2}:\d{2}:\d{2}/) && line.trim())
    .map(line => line
      .replace(/<[^>]+>/g, '') // tag <...>
      .replace(/align:[^ ]+|position:[^ ]+|line:[^ ]+|size:[^ ]+|vertical:[^ ]+/gi, '')
      .replace(/\[[^\]]+\]/g, '') // [hudba], [music], ...
      .replace(/[\x00-\x1F\x7F]+/g, '')
      .replace(/[^\x20-\x7EÀ-ỹđĐ\s.,!?;:'"\-]/g, '')
      .replace(/<\d{2}:\d{2}:\d{2}\.\d{3}>/g, '')
      .trim())
    .filter(line => line.length > 0)
    .filter(line => {
      if (line === prevLine) return false;
      prevLine = line;
      return true;
    });
  const translated = [];
  const batchSize = 50;
  for (let i = 0; i < textLines.length; i += batchSize) {
    const batch = textLines.slice(i, i + batchSize);
    const batchTranslated = await Promise.all(batch.map(async line => {
      try {
        const response = await axios.get(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${lang}&dt=t&q=${encodeURIComponent(line)}`);
        return response.data[0].map(t => t[0]).join('');
      } catch (e) { return line; }
    }));
    translated.push(...batchTranslated);
    if (downloadId && downloadProgressMap) {
      updateDownloadProgress(downloadId, { progress: 70 + Math.floor((i + batchSize) * 20 / textLines.length), message: `Đang dịch phụ đề... (${i + batchSize}/${textLines.length})` }, downloadProgressMap);
    }
  }
  await fsPromises.writeFile(output, translated.join('\n'), 'utf8');
}

// Hàm chuyển đổi VTT sang SRT và dịch (tối ưu dịch batch)
async function convertAndTranslateVTTtoSRT(input, output, lang, downloadId, downloadProgressMap) {
  const fsPromises = fs.promises;
  if (!(await fsPromises.stat(input).catch(() => false))) throw new Error('File phụ đề không tồn tại.');
  const lines = (await fsPromises.readFile(input, 'utf8')).split('\n');
  let blocks = [], current = { time: '', text: [] };
  for (let line of lines) {
    line = line.trim();
    if (/^\d{2}:\d{2}:\d{2}\.\d{3} -->/.test(line)) {
      if (current.time) blocks.push({...current});
      current = { time: line, text: [] };
    } else if (line && !/^WEBVTT/.test(line)) {
      current.text.push(line);
    }
  }
  if (current.time) blocks.push({...current});

  // Làm sạch text từng block: loại bỏ tag <...>, <c>...</c>, lọc trùng dòng
  blocks = blocks.map(block => {
    let seen = new Set();
    const cleanText = block.text
      .map(line => line
        .replace(/<\d{2}:\d{2}:\d{2}\.\d{3}>/g, '') // tag <00:00:01.871>
        .replace(/<c[^>]*>|<\/c>/g, '') // tag <c>...</c>
        .replace(/<[^>]+>/g, '') // tag <...>
        .trim())
      .filter(line => line.length > 0 && !seen.has(line) && seen.add(line));
    return { ...block, text: cleanText };
  });

  // Dịch batch
  const texts = blocks.map(b => b.text.join('\n'));
  let translated = texts;
  if (lang) {
    try {
      // Chia batch 50 block để tránh quá dài
      translated = [];
      for (let i = 0; i < texts.length; i += 50) {
        const batch = texts.slice(i, i + 50);
        const response = await axios.get(
          `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${lang}&dt=t&q=${encodeURIComponent(batch.join('\n'))}`
        );
        // Tách kết quả dịch theo dòng
        const batchTranslated = response.data[0].map(t => t[0]);
        translated.push(...batchTranslated);
      }
    } catch (e) {}
  }

  // Ghi file SRT
  const result = [];
  let idx = 1;
  for (let i = 0; i < blocks.length; i++) {
    // Đảm bảo block có ít nhất một dòng text thực sự
    const textLines = (translated[i] || blocks[i].text.join('\n')).split('\n').map(l => l.trim()).filter(l => l.length > 0);
    if (textLines.length === 0) continue;
    result.push(idx.toString());
    idx++;
    // Loại bỏ các thuộc tính align, position,... khỏi dòng thời gian
    const cleanTime = blocks[i].time.replace(/ align:[^ ]+| position:[^ ]+| line:[^ ]+| size:[^ ]+| vertical:[^ ]+/gi, '').replace(/\./g, ',');
    result.push(cleanTime);
    for (const line of textLines) {
      result.push(line);
    }
    result.push('');
  }
  await fsPromises.writeFile(output, result.join('\n'), 'utf8');
}

// Hàm chuyển đổi VTT sang VTT và dịch (tối ưu dịch batch, có số thứ tự)
async function convertAndTranslateVTTtoVTT(input, output, lang, downloadId, downloadProgressMap) {
  const fsPromises = fs.promises;
  if (!(await fsPromises.stat(input).catch(() => false))) throw new Error('File phụ đề không tồn tại.');
  const lines = (await fsPromises.readFile(input, 'utf8')).split('\n');
  let blocks = [], current = { time: '', text: [] };
  for (let line of lines) {
    line = line.trim();
    // Làm sạch dòng thời gian (loại bỏ mọi thuộc tính như align, position,...)
    if (/^\d{2}:\d{2}:\d{2}\.\d{3} -->/.test(line)) {
      if (current.time && current.text.length > 0) blocks.push({ ...current });
      current = { time: line.replace(/\s+align:[^ ]+|\s+position:[^ ]+|\s+line:[^ ]+|\s+size:[^ ]+|\s+vertical:[^ ]+/gi, ''), text: [] };
    } else if (line && !/^WEBVTT/.test(line)) {
      // Làm sạch mọi dòng nội dung (loại bỏ tag <...>, <c>...</c>, ...)
      let clean = line
        .replace(/<\d{2}:\d{2}:\d{2}\.\d{3}>/g, '')
        .replace(/<c[^>]*>|<\/c>/g, '')
        .replace(/<[^>]+>/g, '')
        .replace(/&gt;&gt;?/g, '') // Loại bỏ ký tự >> dạng entity
        .replace(/&lt;|&amp;|&quot;|&#39;/g, '') // Loại bỏ các entity HTML phổ biến khác nếu có
        .replace(/>>/g, '') // Loại bỏ ký tự >> dạng thường
        .trim();
      if (clean.length > 0) {
        // Tránh lặp dòng liên tiếp trong block
        if (current.text.length === 0 || clean !== current.text[current.text.length - 1]) {
          current.text.push(clean);
        }
      }
    }
  }
  if (current.time && current.text.length > 0) blocks.push({ ...current });

  // Dịch batch nếu cần
  let texts = blocks.map(b => b.text.join('\n'));
  if (lang) {
    try {
      let translated = [];
      for (let i = 0; i < texts.length; i += 50) {
        const batch = texts.slice(i, i + 50);
        const response = await axios.get(
          `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${lang}&dt=t&q=${encodeURIComponent(batch.join('\n'))}`
        );
        const batchTranslated = response.data[0].map(t => t[0]);
        translated.push(...batchTranslated);
      }
      texts = translated;
    } catch (e) {}
  }

  // Ghi file VTT
  const result = ['WEBVTT', ''];
  let idx = 0;
  let appeared = new Set();
  for (let i = 0; i < blocks.length; i++) {
    const textLines = (texts[i] || blocks[i].text.join('\n')).split('\n').map(l => l.trim()).filter(l => l.length > 0);
    // Lọc ra các dòng chưa từng xuất hiện
    const newLines = textLines.filter(line => !appeared.has(line));
    if (newLines.length === 0) continue;
    newLines.forEach(line => appeared.add(line));
    result.push((idx + 1).toString());
    idx++;
    result.push(blocks[i].time);
    for (const line of newLines) {
      result.push(line);
    }
    result.push('');
  }
  await fsPromises.writeFile(output, result.join('\n'), 'utf8');
}

// Hàm cập nhật tiến trình tải xuống
function updateDownloadProgress(downloadId, data, downloadProgressMap) {
  const prev = downloadProgressMap.get(downloadId) || {};
  downloadProgressMap.set(downloadId, { ...prev, ...data });
  console.log('[updateDownloadProgress]', downloadId, downloadProgressMap.get(downloadId));
}

// Hàm kiểm tra Tor và Privoxy
async function checkTorPrivoxy() {
  return new Promise((resolve) => {
    // Kiểm tra Tor SOCKS
    exec('curl --socks5 127.0.0.1:9050 --socks5-hostname 127.0.0.1:9050 -s https://check.torproject.org/ | grep -q "Congratulations"', (torError) => {
      if (torError) {
        logger.warn('[TOR] Tor không hoạt động, thử Privoxy...');
        
        // Kiểm tra Privoxy HTTP
        exec('curl -x 127.0.0.1:8118 -s https://check.torproject.org/ | grep -q "Congratulations"', (privoxyError) => {
          if (privoxyError) {
            logger.warn('[TOR] Privoxy cũng không hoạt động, sử dụng kết nối trực tiếp');
            resolve({ tor: false, privoxy: false });
          } else {
            logger.info('[TOR] Privoxy hoạt động');
            resolve({ tor: false, privoxy: true });
          }
        });
      } else {
        logger.info('[TOR] Tor hoạt động');
        resolve({ tor: true, privoxy: false });
      }
    });
  });
}

// Hàm tạo lệnh yt-dlp với proxy và client type
function createYtDlpCommand(baseCmd, useProxy = true, clientType = 'web') {
  if (!useProxy) {
    return baseCmd;
    }
    
  // Thêm proxy và các tham số tối ưu để bypass hạn chế
  let enhancedCmd = baseCmd.replace('yt-dlp', 'yt-dlp --proxy http://127.0.0.1:8118');
    
  // Thay đổi client type dựa trên tham số
  if (clientType === 'web') {
    enhancedCmd = enhancedCmd.replace(
      '--extractor-args "youtube:player_client=web" --extractor-args "youtube:formats=missing_pot"',
      '--extractor-args "youtube:player_client=web" --extractor-args "youtube:formats=missing_pot"'
    );
  } else if (clientType === 'android') {
    enhancedCmd = enhancedCmd.replace(
      '--extractor-args "youtube:player_client=web" --extractor-args "youtube:formats=missing_pot"',
      '--extractor-args "youtube:player_client=android" --extractor-args "youtube:formats=missing_pot"'
    );
  } else if (clientType === 'tv') {
    enhancedCmd = enhancedCmd.replace(
      '--extractor-args "youtube:player_client=web" --extractor-args "youtube:formats=missing_pot"',
      '--extractor-args "youtube:player_client=tv" --extractor-args "youtube:formats=missing_pot"'
    );
  }
  
  // Thêm headers đơn giản hơn để tránh lỗi parsing
  enhancedCmd = enhancedCmd.replace(
    '--add-header "user-agent:Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"',
    '--add-header "user-agent:Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36" --add-header "accept-language:en-US,en;q=0.9"'
  );
  
  return enhancedCmd;
}

// Hàm thực thi yt-dlp với retry và đổi IP (tối đa 3 lần, mỗi lần 1 client type khác nhau)
async function executeYtDlpWithRetry(cmd, maxRetries = 3, useProxy = true) {
  let lastError = null;
    const clientTypes = ['web', 'android', 'tv'];
  for (let attempt = 0; attempt < Math.min(maxRetries, clientTypes.length); attempt++) {
    const clientType = clientTypes[attempt];
    if (attempt > 0) {
        await changeTorIP();
        logger.info('[YT-DLP] Đợi 5 giây lấy ip mới...');
        await new Promise(resolve => setTimeout(resolve, 5000));
      }
    try {
      logger.info(`[YT-DLP] Lần thử ${attempt + 1}/${maxRetries} với client: ${clientType}`);
        const finalCmd = createYtDlpCommand(cmd, useProxy, clientType);
        logger.info(`[YT-DLP] Thực thi: ${finalCmd}`);
        const result = await new Promise((resolve, reject) => {
          exec(finalCmd, { timeout: 60000 }, (error, stdout, stderr) => {
            if (error) {
            logger.warn(`[YT-DLP] Lần thử ${attempt + 1} với client ${clientType} thất bại: ${error.message}`);
              reject(error);
            } else {
            logger.info(`[YT-DLP] Lần thử ${attempt + 1} với client ${clientType} thành công`);
              resolve({ stdout, stderr });
            }
          });
        });
      return result; // Thành công, dừng lại
      } catch (error) {
        lastError = error;
      logger.warn(`[YT-DLP] Lần thử ${attempt + 1} với client ${clientType} thất bại: ${error.message}`);
        const shouldChangeIP = error.message.includes('429') || 
                             error.message.includes('Too Many Requests') ||
                             error.message.includes('HTTP Error 429') ||
                             error.message.includes('PO Token') ||
                             error.message.includes('403');
      if (!shouldChangeIP) {
        // Nếu lỗi không phải do IP, dừng luôn
        break;
      }
      logger.info(`[YT-DLP] Phát hiện lỗi cần đổi IP: ${error.message.split('\n')[0]}`);
      // Tiếp tục thử client tiếp theo (sẽ đổi IP ở đầu vòng lặp)
    }
    if (attempt < maxRetries - 1) {
      logger.info('[YT-DLP] Đợi 3 giây trước khi thử lại...');
      await new Promise(resolve => setTimeout(resolve, 3000));
    }
  }
  throw lastError || new Error('Tất cả các lần thử đều thất bại');
}

// Hàm đổi IP Tor
async function changeTorIP() {
  return new Promise((resolve, reject) => {
    logger.info('[TOR] Đang đổi IP Tor...');
    
    // Reload Tor để tạo circuit mới
    exec('sudo systemctl reload tor', (error) => {
              if (error) {
        logger.error(`[TOR] Lỗi reload Tor: ${error.message}`);
                reject(error);
        return;
      }
      
      // Đợi Tor khởi tạo circuit mới
      setTimeout(() => {
        // Kiểm tra IP mới với timeout và error handling tốt hơn
        exec('curl --socks5 127.0.0.1:9050 --socks5-hostname 127.0.0.1:9050 -s --max-time 10 https://ipinfo.io/ip', (ipError, stdout) => {
          if (ipError) {
            logger.warn(`[TOR] Không thể kiểm tra IP mới: ${ipError.message}`);
            resolve(); // Vẫn resolve để tiếp tục
          } else {
            const newIP = stdout.trim();
            // Kiểm tra IP có hợp lệ không
            if (newIP && newIP.length > 0 && !newIP.includes('<html>') && !newIP.includes('Error')) {
              logger.info(`[TOR] IP mới: ${newIP}`);
              resolve(newIP);
              } else {
              logger.warn(`[TOR] IP không hợp lệ: ${newIP}`);
              resolve(); // Vẫn resolve để tiếp tục
            }
              }
        });
      }, 5000); // Đợi 5 giây
            });
          });
}

// Hàm reload Tor để đổi IP (bypass)
async function reloadTor() {
  return new Promise((resolve, reject) => {
    exec('sudo systemctl reload tor', (err) => {
      if (err) {
        logger.warn('[TOR] Lỗi reload Tor:', err.message);
        reject(err);
      } else {
        logger.info('[TOR] Đã reload Tor để đổi IP mới');
        resolve();
      }
    });
  });
}

// Hàm thực thi yt-dlp với bypass: đa client, đổi IP, retry thông minh (tối ưu: dừng ngay khi thành công)
async function tryYtDlpBypass(url, langs, safeTitle, subtitleDir, downloadId, downloadProgressMap, maxRetries = 5) {
  const clientTypes = ['web', 'android', 'tv'];
  let lastError = null;
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    const clientType = clientTypes[attempt % clientTypes.length];
    if (attempt > 0) {
      logger.info(`[BYPASS] Đổi IP Tor trước lần thử ${attempt + 1}`);
      await reloadTor();
      await new Promise(r => setTimeout(r, 7000 + Math.random() * 3000)); // Random delay
    }
    updateDownloadProgress(downloadId, { progress: 20 + attempt * 10, message: 'downloadingSubtitle' }, downloadProgressMap);
    const ytDlpCmd = `yt-dlp --write-auto-sub --sub-lang ${langs} --sub-format vtt --skip-download --no-check-certificate --add-header "referer:youtube.com" --add-header "user-agent:Mozilla/5.0" --extractor-args "youtube:player_client=${clientType}" --force-ipv4 -o "${path.join(subtitleDir, safeTitle)}.%(ext)s" "${url}"`;
    try {
      await new Promise((resolve, reject) => {
        exec(ytDlpCmd, { timeout: 90000 }, (error, stdout, stderr) => {
          if (error) {
            logger.warn(`[BYPASS][yt-dlp][${clientType}] Thất bại: ${error.message}`);
            reject(error);
          } else {
            logger.info(`[BYPASS][yt-dlp][${clientType}] Thành công`);
            resolve();
          }
        });
      });
      // Nếu thành công, trả về file vtt phù hợp và dừng vòng lặp ngay
      const vttFile = fs.readdirSync(subtitleDir).find(f => f.endsWith(`${langs.split(',').pop()}.vtt`) && f.startsWith(safeTitle));
      if (vttFile) return vttFile; // DỪNG NGAY khi thành công
    } catch (e) {
      lastError = e;
      if (e.message.includes('429') || e.message.includes('403') || e.message.includes('Too Many Requests')) {
        logger.warn(`[BYPASS] Bị chặn (429/403), sẽ đổi IP và thử lại...`);
        continue;
      } else {
        break; // Lỗi khác, không retry
      }
    }
  }
  throw lastError || new Error('Tất cả các lần thử bypass yt-dlp đều thất bại');
}

// Lấy videoId từ URL (giữ lại hàm này nếu cần)
function extractVideoId(url) {
  const match = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
  return match ? match[1] : null;
}

// (Đã loại bỏ mọi phần code liên quan đến ytdl-core)

// Hàm dịch phụ đề bằng Google Translate API (không cần key, dùng endpoint public)
async function translateTextGoogle(text, targetLang) {
  try {
    const res = await axios.get('https://translate.googleapis.com/translate_a/single', {
      params: {
        client: 'gtx', sl: 'auto', tl: targetLang, dt: 't', q: text
      }
    });
    return res.data[0].map(t => t[0]).join('');
  } catch (e) {
    return text;
  }
}

// Hàm convert VTT sang TXT
async function convertVttToTxt(vttPath, txtPath, lang, downloadId, downloadProgressMap, shouldTranslate = false) {
  const lines = fs.readFileSync(vttPath, 'utf8').split('\n');
  let textLines = [];
  let prevLine = '';
  let hasMusicTag = false;
  for (let line of lines) {
    if (!line || /^\d+$/.test(line) || /^\d{2}:\d{2}:\d{2}/.test(line) || /^WEBVTT/.test(line)) continue;
    if (/\[.*?\]/.test(line) && !line.includes('[âm nhạc]')) continue;
    let clean = line.replace(/<[^>]+>/g, '').trim();
    if (clean === '[âm nhạc]') {
      hasMusicTag = true;
      if (clean !== prevLine) {
        textLines.push(clean);
        prevLine = clean;
      }
      continue;
    }
    clean = clean.replace(/<\d{2}:\d{2}:\d{2}\.\d{3}>/g, '');
    clean = clean.replace(/align:[^ ]+|position:[^ ]+|line:[^ ]+|size:[^ ]+|vertical:[^ ]+/gi, '');
    clean = clean.trim();
    if (!clean) continue;
    if (clean === prevLine) continue;
    textLines.push(clean);
    prevLine = clean;
  }
  let output = '';
  if (!hasMusicTag) {
    // Nếu không có [âm nhạc], xuất liên tục, không tạo dòng trống giữa các đoạn
    output = textLines.join('\n');
  } else {
    // Có [âm nhạc], gom đoạn như cũ
    const grouped = [];
    let buffer = [];
    for (let line of textLines) {
      if (line === '[âm nhạc]') {
        if (buffer.length > 0) {
          grouped.push(buffer.join('\n'));
          grouped.push('');
          buffer = [];
        }
        grouped.push('[âm nhạc]');
        grouped.push('');
      } else {
        buffer.push(line);
        if (buffer.length === 4) {
          grouped.push(buffer.join('\n'));
          grouped.push('');
          buffer = [];
        }
      }
    }
    if (buffer.length > 0) {
      grouped.push(buffer.join('\n'));
      grouped.push('');
    }
    // Xóa dòng trống đầu/cuối nếu có
    while (grouped.length > 0 && grouped[0] === '') grouped.shift();
    while (grouped.length > 0 && grouped[grouped.length - 1] === '') grouped.pop();
    output = grouped.join('\n');
  }
  if (shouldTranslate) {
    let linesToTranslate = output.split('\n');
    for (let i = 0; i < linesToTranslate.length; i++) {
      if (linesToTranslate[i] && linesToTranslate[i] !== '' && linesToTranslate[i] !== '[âm nhạc]') {
        linesToTranslate[i] = await translateTextGoogle(linesToTranslate[i], lang);
        if (downloadId && downloadProgressMap) updateDownloadProgress(downloadId, { progress: 80, message: `Đang dịch phụ đề... (${i + 1}/${linesToTranslate.length})` }, downloadProgressMap);
      }
    }
    output = linesToTranslate.join('\n');
  }
  fs.writeFileSync(txtPath, output, 'utf8');
}

// Hàm convert VTT sang SRT
async function convertVttToSrt(vttPath, srtPath, lang, downloadId, downloadProgressMap, shouldTranslate = false) {
  const lines = fs.readFileSync(vttPath, 'utf8').split('\n');
  let result = [];
  let idx = 1;
  let prevText = '';
  for (let i = 0; i < lines.length; i++) {
    if (/^\d{2}:\d{2}:\d{2}/.test(lines[i])) {
      // Làm sạch thuộc tính align, position,... khỏi dòng thời gian
      const timeLine = lines[i].replace(/ align:[^ ]+| position:[^ ]+| line:[^ ]+| size:[^ ]+| vertical:[^ ]+/gi, '');
      let text = '';
      i++;
      while (i < lines.length && lines[i] && !/^\d{2}:\d{2}:\d{2}/.test(lines[i])) {
        // Loại bỏ tag <...>, <c>...</c>, <00:00:00.000>
        let clean = lines[i]
          .replace(/<\d{2}:\d{2}:\d{2}\.\d{3}>/g, '')
          .replace(/<c[^>]*>|<\/c>/g, '')
          .replace(/<[^>]+>/g, '')
          .trim();
        if (clean && clean !== prevText) {
          text += clean + ' ';
          prevText = clean;
        }
        i++;
      }
      i--;
      if (shouldTranslate) text = await translateTextGoogle(text, lang);
      text = text.trim();
      if (text.length > 0) {
        result.push(idx.toString());
        idx++;
        result.push(timeLine);
        result.push(text);
        result.push('');
      }
    }
  }
  fs.writeFileSync(srtPath, result.join('\n'), 'utf8');
}

// Hàm dọn dẹp file phụ đề cũ trong thư mục subtitles (giữ lại tối đa 10 file mới nhất)
function cleanupOldSubtitles(subtitleDir, maxFiles = 10) {
  try {
    const files = fs.readdirSync(subtitleDir)
      .filter(f => f.endsWith('.vtt') || f.endsWith('.srt') || f.endsWith('.txt'))
      .map(f => ({
        name: f,
        time: fs.statSync(path.join(subtitleDir, f)).mtimeMs
      }))
      .sort((a, b) => b.time - a.time); // Mới nhất lên đầu
    if (files.length > maxFiles) {
      const toDelete = files.slice(maxFiles);
      toDelete.forEach(f => {
        try {
          fs.unlinkSync(path.join(subtitleDir, f.name));
          logger.info(`[CLEANUP] Đã xóa file phụ đề cũ: ${f.name}`);
        } catch (e) {
          logger.warn(`[CLEANUP] Lỗi khi xóa file: ${f.name} - ${e.message}`);
        }
      });
    }
  } catch (e) {
    logger.warn(`[CLEANUP] Lỗi khi dọn dẹp file phụ đề: ${e.message}`);
  }
}

// Hàm chính xử lý tải phụ đề: yt-dlp bypass, convert, dịch, trả về đúng định dạng
async function handleDownloadSubtitle(req, res, downloadProgressMap) {
  const { url, targetLanguage, formatPreference = 'txt' } = req.body;
  if (!url || !targetLanguage) {
    return res.status(400).json({ error: 'Thiếu URL video hoặc ngôn ngữ phụ đề' });
  }
  if (!sanitizeUrl(url)) {
    return res.status(400).json({ error: 'URL YouTube không hợp lệ' });
  }
  const downloadId = `subtitle_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  res.json({ message: 'Đang tải, vui lòng chờ...', downloadId });
  (async () => {
    try {
      updateDownloadProgress(downloadId, { progress: 10, message: 'fetchingVideoTitle' }, downloadProgressMap);
      let title;
      try {
        title = await getVideoTitleYtDlp(url);
      } catch (e) {
        logger.warn(`[TITLE] yt-dlp get-title failed: ${e.message}, fallback YouTube API`);
        // title = await getVideoTitleFallback(url); // Dòng này gây lỗi
        title = 'YouTube Video'; // Sửa thành dòng này để tránh lỗi
      }
      const safeTitle = toSafeFilename(title);
      const subtitleDir = path.join(__dirname, 'subtitles');
      if (!fs.existsSync(subtitleDir)) fs.mkdirSync(subtitleDir, { recursive: true });
      // Dọn dẹp file phụ đề cũ trước khi tạo file mới
      cleanupOldSubtitles(subtitleDir, 10);
      // 1. Dùng yt-dlp bypass
      let vttFile = null;
      try {
        vttFile = await tryYtDlpBypass(url, `en,vi,${targetLanguage}`, safeTitle, subtitleDir, downloadId, downloadProgressMap, 6);
      } catch (e) {
        updateDownloadProgress(downloadId, { progress: 100, message: 'errorNoSubtitleFound', error: 'errorNoSubtitleFound', stage: 'error' }, downloadProgressMap);
        return;
      }
      // 2. Convert và dịch nếu cần
      let outputFile = path.join(subtitleDir, `${safeTitle}.${formatPreference}`);
      let shouldTranslate = false;
      if (targetLanguage && !vttFile.includes(targetLanguage)) shouldTranslate = true;
      if (formatPreference === 'srt') {
        await convertVttToSrt(path.join(subtitleDir, vttFile), outputFile, targetLanguage, downloadId, downloadProgressMap, shouldTranslate);
      } else if (formatPreference === 'vtt') {
        // Làm sạch VTT trước khi trả về
        await convertAndTranslateVTTtoVTT(path.join(subtitleDir, vttFile), outputFile, shouldTranslate ? targetLanguage : null, downloadId, downloadProgressMap);
      } else if (formatPreference === 'txt') {
        await convertVttToTxt(path.join(subtitleDir, vttFile), outputFile, targetLanguage, downloadId, downloadProgressMap, shouldTranslate);
      } else {
        updateDownloadProgress(downloadId, { progress: 100, message: 'Định dạng phụ đề không được hỗ trợ', error: 'Định dạng phụ đề không được hỗ trợ' }, downloadProgressMap);
        return;
      }
      if (!fs.existsSync(outputFile)) {
        updateDownloadProgress(downloadId, { progress: 100, message: 'Lỗi khi tạo file phụ đề đầu ra', error: 'Lỗi khi tạo file phụ đề đầu ra' }, downloadProgressMap);
        return;
      }
      updateDownloadProgress(downloadId, { 
        progress: 100, 
        message: 'Hoàn tất!',
        stage: 'completed',
        result: {
          message: 'Tải phụ đề thành công.',
          fileName: path.basename(outputFile),
          downloadUrl: `/subtitles/${path.basename(outputFile)}`
        }
      }, downloadProgressMap);
      
      // Ghi log analytics download_subtitle
      try {
        const analyticsPath = path.join(__dirname, 'logs', 'analytics.json');
        let analytics = [];
        try { analytics = JSON.parse(fs.readFileSync(analyticsPath, 'utf8')); } catch {}
        analytics.push({
          action: 'download_subtitle',
          time: new Date().toISOString(),
          ip: req.ip,
          userAgent: req.headers['user-agent'] || ''
        });
        fs.writeFileSync(analyticsPath, JSON.stringify(analytics, null, 2));
      } catch (e) { logger.warn('Không thể ghi log analytics download_subtitle: ' + e.message); }
    } catch (error) {
      updateDownloadProgress(downloadId, { 
        progress: 0, 
        message: 'Lỗi!',
        error: error.message 
      }, downloadProgressMap);
      // Gửi email cảnh báo lỗi
      // await sendErrorAlert(
      //     'Y2TubeX: Lỗi tải phụ đề',
      //     `Chi tiết lỗi:\n${error.message}\nStack: ${error.stack}\nURL: ${req.body.url || ''}\nThời gian: ${new Date().toLocaleString()}`
      // );
      return res.status(500).json({ error: error.message || 'Lỗi khi tải phụ đề' });
    }
  })();
}

// Export các hàm
module.exports = {
  handleDownloadSubtitle,
  getAvailableSubtitles
};
