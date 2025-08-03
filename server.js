// Import dotenv và cấu hình ngay đầu file
const path = require('path');
require('dotenv').config({
    path: path.resolve(__dirname, '.env'), // Chỉ định rõ đường dẫn file .env
    debug: process.env.NODE_ENV === 'development' // Bật debug trong môi trường phát triển
});

// Các module khác
const express = require('express');
const axios = require('axios');
const { RateLimiterMemory } = require('rate-limiter-flexible');
const fs = require('fs');
const fsPromises = fs.promises;
const { v4: uuidv4 } = require('uuid');
const ytdl = require('@distube/ytdl-core');
const rateLimit = require('express-rate-limit');
const winston = require('winston');
const os = require('os');
const { getSubtitles: getYTSubtitles } = require('@treeee/youtube-caption-extractor');
const ffmpeg = require('fluent-ffmpeg');
const { JSDOM } = require('jsdom');
const { handleDownload } = require('./videoDownloader');
const { handleDownloadSubtitle: subtitleDownloader, getAvailableSubtitles } = require('./subtitleDownloader');
const { handleAudioDownload } = require('./audioDownloader');


const { 
    logger,
    fetchWithRetry,
    checkFFmpeg,
    validateFile,
    cleanFolder,
    sanitizeFileName,
    checkVideoAvailability,
    getVideoTitle,
    convertVttToSrt,
    convertXmlToVtt,
    truncateSubtitleText,
    getAvailableSubtitleLanguages,
    arrayToVtt,
    extractTextFromVtt
} = require('./utils');
const { execFileSync } = require('child_process');
const { spawn } = require('child_process');
const { adminRouter } = require('./adminAuth');


// Kiểm tra lỗi khi tải file .env
if (process.env.DOTENV_ERROR) {
    logger.error(`Không thể tải file .env: ${process.env.DOTENV_ERROR}`);
    process.exit(1); // Thoát ứng dụng nếu có lỗi nghiêm trọng
}

// Định nghĩa giá trị mặc định cho các biến môi trường
const {
    PORT = 3000,
    HOST = 'localhost',
    DOWNLOAD_DIR = path.join(__dirname, 'downloads'),
    SUBTITLE_DIR = path.join(__dirname, 'subtitles'),
    THUMBNAIL_DIR = path.join(__dirname, 'thumbnails'),
    LOG_DIR = path.join(__dirname, 'logs')
} = process.env;

// Quản lý tiến trình tải theo downloadId
if (!global.downloadProcessMap) global.downloadProcessMap = {};

// Biến global để theo dõi người dùng online
if (!global.onlineUsers) global.onlineUsers = new Map();
const ONLINE_TIMEOUT = 5 * 60 * 1000; // 5 phút timeout

// Hàm dọn dẹp người dùng offline
function cleanupOfflineUsers() {
  const now = Date.now();
  for (const [ip, lastSeen] of global.onlineUsers.entries()) {
    if (now - lastSeen > ONLINE_TIMEOUT) {
      global.onlineUsers.delete(ip);
    }
  }
}

// Chạy cleanup mỗi phút
setInterval(cleanupOfflineUsers, 60 * 1000);

// Hàm dọn dẹp logs cũ hơn 3 ngày
function cleanupOldLogs() {
  try {
    const logDir = path.join(__dirname, 'logs');
    const files = fs.readdirSync(logDir);
    const now = Date.now();
    const threeDaysAgo = now - (3 * 24 * 60 * 60 * 1000); // 3 ngày trước
    
    let deletedCount = 0;
    
    files.forEach(file => {
      const filePath = path.join(logDir, file);
      const stats = fs.statSync(filePath);
      
      // Kiểm tra các pattern file log cần dọn dẹp
      const isLogFile = (
        file.startsWith('combined-') && file.endsWith('.log') ||
        file.startsWith('error-') && file.endsWith('.log') ||
        file.startsWith('.') && file.endsWith('-audit.json')
      );
      
      if (isLogFile && stats.mtime.getTime() < threeDaysAgo) {
        try {
          fs.unlinkSync(filePath);
          deletedCount++;
          logger.info(`Đã xóa file log cũ: ${file}`);
        } catch (error) {
          logger.warn(`Không thể xóa file log: ${file} - ${error.message}`);
        }
      }
    });
    
    if (deletedCount > 0) {
      logger.info(`Dọn dẹp logs hoàn tất: đã xóa ${deletedCount} file cũ hơn 3 ngày`);
    }
  } catch (error) {
    logger.error(`Lỗi khi dọn dẹp logs: ${error.message}`);
  }
}

// Chạy dọn dẹp logs mỗi ngày lúc 2:00 sáng
function scheduleLogCleanup() {
  const now = new Date();
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 2, 0, 0);
  const timeUntilCleanup = tomorrow.getTime() - now.getTime();
  
  setTimeout(() => {
    cleanupOldLogs();
    // Lập lịch cho lần tiếp theo
    setInterval(cleanupOldLogs, 24 * 60 * 60 * 1000); // Mỗi 24 giờ
  }, timeUntilCleanup);
}

// Khởi động lịch dọn dẹp logs
scheduleLogCleanup();

// Tạo thư mục logs nếu chưa tồn tại
if (!fs.existsSync(LOG_DIR)) {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    logger.info(`Đã tạo thư mục logs: ${LOG_DIR}`);
}

const utils = {
    getYouTubeVideoId: function(url) {
        if (!url) return null;
        
        // Xử lý các định dạng URL YouTube khác nhau
        const patterns = [
            /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/v\/|youtube\.com\/watch\?.*&v=)([^&\n?#]+)/,
            /youtube\.com\/shorts\/([^&\n?#]+)/,
            /youtube\.com\/watch\?.*v=([^&\n?#]+)/
        ];

        for (const pattern of patterns) {
            const match = url.match(pattern);
            if (match && match[1]) {
                return match[1];
            }
        }

        return null;
    },
};

// Tạo các thư mục cần thiết nếu chưa tồn tại
[DOWNLOAD_DIR, SUBTITLE_DIR, THUMBNAIL_DIR, LOG_DIR].forEach(dir => {
    if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
        console.log(`Created directory: ${dir}`);
    }
});

// Khởi tạo ứng dụng Express
const app = express();

// Cấu hình trust proxy để lấy IP thật
app.set('trust proxy', true);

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

// Middleware
app.use(express.json({ limit: '10kb' }));

// Middleware bắt lỗi JSON
app.use((err, req, res, next) => {
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({ error: 'Invalid JSON' });
  }
  next();
});
// Thêm route động cho trang chủ để chèn meta SEO từ seo-meta.json
app.get('/', (req, res) => {
  const indexPath = path.join(__dirname, 'public', 'index.html');
  const seoMetaPath = path.join(__dirname, 'seo-meta.json');
  let html = fs.readFileSync(indexPath, 'utf8');
  let meta = { description: '', keywords: '' };
  try {
    meta = JSON.parse(fs.readFileSync(seoMetaPath, 'utf8'));
  } catch {}
  // Thay thế nội dung meta trong HTML
  html = html.replace(
    /<meta name="description" content="[^"]*">/,
    `<meta name="description" content="${meta.description || ''}">`
  );
  html = html.replace(
    /<meta name="keywords" content="[^"]*">/,
    `<meta name="keywords" content="${meta.keywords || ''}">`
  );
  res.send(html);
});
app.use(express.static('public'));
app.use('/downloads', express.static(path.join(__dirname, 'downloads'), {
    maxAge: '1h',
    setHeaders: (res, path) => {
        res.set('Content-Disposition', 'attachment');
        res.set('Transfer-Encoding', 'chunked');
    }
}));

// Middleware xử lý CORS (giới hạn origin)
const allowedOrigins = ['https://y2tubex.com', 'http://y2tubex.com', 'http://localhost:3000'];
app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (allowedOrigins.includes(origin)) {
        res.header('Access-Control-Allow-Origin', origin);
    }
    res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept');
    res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    next();
});

// Rate Limiter toàn cục
const globalRateLimiter = new RateLimiterMemory({
    points: 100,
    duration: 60,
});
app.use(async (req, res, next) => {
    try {
        await globalRateLimiter.consume(getRealIP(req));
        next();
    } catch (error) {
        logger.warn(`Global rate limit exceeded for IP: ${getRealIP(req)}`);
        res.status(429).json({ error: 'Quá nhiều yêu cầu. Vui lòng thử lại sau!' });
    }
});

// Rate Limiter cho tải file
const downloadLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 5
});
app.use('/downloads', downloadLimiter);

// Rate Limiter: Giới hạn 50 request/phút cho endpoint tải video
const rateLimiter = new RateLimiterMemory({
    points: 50,
    duration: 60,
});

// Rate Limiter cho tải phụ đề: Giới hạn 5 request/giây
const subtitleRateLimiter = new RateLimiterMemory({
    points: 5,
    duration: 1,
});

// Tăng timeout cho các request
app.use((req, res, next) => {
    req.setTimeout(600000); // 10 phút
    res.setTimeout(600000);
    next();
});

// Thêm Map để lưu trữ tiến trình tải xuống
const downloadProgressMap = new Map();

// Middleware ghi log analytics cho lượt truy cập và cập nhật người dùng online
app.use((req, res, next) => {
  // Chỉ ghi log cho các request GET đến trang chủ và các trang tĩnh
  if (req.method === 'GET' && (req.path === '/' || req.path.startsWith('/public/') || req.path.startsWith('/downloads/') || req.path.startsWith('/subtitles/'))) {
    try {
      const analyticsPath = path.join(__dirname, 'logs', 'analytics.json');
      let analytics = [];
      try { analytics = JSON.parse(fs.readFileSync(analyticsPath, 'utf8')); } catch {}
      analytics.push({
        action: 'visit',
        time: new Date().toISOString(),
        ip: getRealIP(req),
        userAgent: req.headers['user-agent'] || '',
        path: req.path
      });
      fs.writeFileSync(analyticsPath, JSON.stringify(analytics, null, 2));
    } catch (e) { 
      logger.warn('Không thể ghi log analytics visit: ' + e.message); 
    }
  }
  
  // Cập nhật người dùng online cho tất cả request
  if (req.path !== '/api/admin/online-users' && req.path !== '/api/admin/stats') {
    // Chỉ cập nhật cho request không phải admin để tránh loop
    if (global.onlineUsers) {
      global.onlineUsers.set(getRealIP(req), Date.now());
    }
  }
  
  next();
});

// Hàm cập nhật tiến trình tải xuống
function updateDownloadProgress(downloadId, data, downloadProgressMap) {
    const prev = downloadProgressMap.get(downloadId) || {};
    downloadProgressMap.set(downloadId, { ...prev, ...data });
    console.log('[updateDownloadProgress]', downloadId, downloadProgressMap.get(downloadId));
}

// Hàm lấy thông tin tiến trình tải xuống
function getDownloadProgress(downloadId) {
    const progress = downloadProgressMap.get(downloadId);
    console.log('[SSE] getDownloadProgress', downloadId, progress);
    return progress;
}

// Hàm xóa thông tin tiến trình tải xuống
function removeDownloadProgress(downloadId) {
    downloadProgressMap.delete(downloadId);
}

// Endpoint theo dõi tiến trình tải xuống
app.get('/api/download-progress/:downloadId', (req, res) => {
    const { downloadId } = req.params;
    
    // Thiết lập headers cho SSE
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('Access-Control-Allow-Origin', '*');
    if (res.flushHeaders) res.flushHeaders();

    // Hàm gửi tiến trình
    const sendProgress = () => {
        const progress = getDownloadProgress(downloadId);
        if (progress) {
            res.write(`data: ${JSON.stringify(progress)}\n\n`);
            if (progress.progress === 100 || progress.error) {
                removeDownloadProgress(downloadId);
                res.end();
            }
        }
    };

    // Gửi tiến trình ban đầu
    sendProgress();

    // Kiểm tra tiến trình mỗi 500ms
    const interval = setInterval(() => {
        if (!getDownloadProgress(downloadId)) {
            clearInterval(interval);
            res.end();
        } else {
            sendProgress();
        }
    }, 500);

    // Xử lý khi client ngắt kết nối
    req.on('close', () => {
        clearInterval(interval);
    });
});

// Endpoint log error
app.post('/api/log-error', async (req, res) => {
    try {
        const { error, url, timestamp, userAgent } = req.body;
        logger.error(`Client error: ${error}`, {
            url,
            timestamp,
            userAgent,
            ip: getRealIP(req)
        });
        res.status(200).json({ success: true });
    } catch (error) {
        logger.error(`Error logging client error: ${error.message}`);
        res.status(500).json({ error: 'Failed to log error' });
    }
});

// Endpoint metadata
app.post('/api/metadata', async (req, res) => {
    if (!req.body || Object.keys(req.body).length === 0) {
        logger.warn(`Invalid request body from IP: ${getRealIP(req)}`);
        return res.status(400).json({ error: 'Body yêu cầu không hợp lệ hoặc thiếu dữ liệu. Vui lòng gửi JSON với các trường url và platform.' });
    }

    const { url, platform } = req.body;

    if (!url || !platform) {
        logger.warn(`Missing required fields (url, platform) from IP: ${getRealIP(req)}`);
        return res.status(400).json({ error: 'Thiếu thông tin cần thiết (url, platform)' });
    }

    try {
        let metadata = {};

        if (platform === 'youtube') {
            const videoId = utils.getYouTubeVideoId(url);
            if (!videoId) {
                return res.status(400).json({ error: 'URL YouTube không hợp lệ' });
            }

            // Kiểm tra video có tồn tại không
            const availability = await checkVideoAvailability(videoId);
            if (!availability.isAvailable) {
                return res.status(403).json({ error: availability.reason });
            }

            // Lấy thông tin video từ YouTube API
            if (process.env.YOUTUBE_API_KEY) {
                try {
                    const youtubeResponse = await fetchWithRetry(`https://www.googleapis.com/youtube/v3/videos`, {
                        params: {
                            part: 'snippet,statistics,contentDetails',
                            id: videoId,
                            key: process.env.YOUTUBE_API_KEY
                        }
                    });
                    
                    const item = youtubeResponse.data.items[0];
                    if (item) {
                        metadata = {
                            title: item.snippet.title,
                            thumbnail: item.snippet.thumbnails.high?.url || item.snippet.thumbnails.default?.url,
                            duration: item.contentDetails.duration,
                            views: item.statistics.viewCount,
                            uploadDate: item.snippet.publishedAt,
                            channel: item.snippet.channelTitle,
                            description: item.snippet.description,
                            videoId: videoId
                        };
                    } else {
                        throw new Error('Video không tồn tại');
                    }
                } catch (apiError) {
                    logger.warn(`YouTube API Error: ${apiError.message}, falling back to yt-dlp`);
                    // Fallback to yt-dlp
                    const info = await ytdl.getInfo(url, { timeout: 30000 });
                    metadata = {
                        title: info.videoDetails.title,
                        thumbnail: info.videoDetails.thumbnails[0]?.url || `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`,
                        duration: info.videoDetails.lengthSeconds,
                        views: info.videoDetails.viewCount,
                        uploadDate: info.videoDetails.uploadDate,
                        channel: info.videoDetails.author.name,
                        description: info.videoDetails.description,
                        videoId: videoId
                    };
                }
            } else {
                // Sử dụng yt-dlp nếu không có API key
                const info = await ytdl.getInfo(url, { timeout: 30000 });
                metadata = {
                    title: info.videoDetails.title,
                    thumbnail: info.videoDetails.thumbnails[0]?.url || `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`,
                    duration: info.videoDetails.lengthSeconds,
                    views: info.videoDetails.viewCount,
                    uploadDate: info.videoDetails.uploadDate,
                    channel: info.videoDetails.author.name,
                    description: info.videoDetails.description,
                    videoId: videoId
                };
            }
        } else {
            // Xử lý các platform khác
            try {
                const rapidApiResponse = await fetchWithRetry('https://all-media-downloader1.p.rapidapi.com/media', {
                    method: 'POST',
                    headers: {
                        'x-rapidapi-key': process.env.RAPIDAPI_KEY,
                        'x-rapidapi-host': 'all-media-downloader1.p.rapidapi.com',
                        'Content-Type': 'application/json'
                    },
                    data: { url }
                });
                
                const data = rapidApiResponse.data;
                if (data && data.metadata) {
                    metadata = {
                        title: data.metadata.title,
                        thumbnail: data.metadata.thumbnail,
                        duration: data.metadata.duration,
                        views: data.metadata.views,
                        uploadDate: data.metadata.uploadDate,
                        channel: data.metadata.author,
                        description: data.metadata.description,
                        platform: platform
                    };
                } else {
                    throw new Error('Không thể lấy thông tin video');
                }
            } catch (rapidError) {
                logger.error(`RapidAPI Metadata Error: ${rapidError.message}`);
                throw new Error(`Không thể lấy thông tin video từ ${platform}`);
            }
        }

        if (!metadata.title) {
            throw new Error('Không thể lấy thông tin video');
        }

        res.json(metadata);
    } catch (error) {
        logger.error(`Metadata Error: ${error.message}`);
        res.status(500).json({ error: error.message || 'Lỗi server khi lấy thông tin video' });
    }
});

// Endpoint tải video
app.post('/api/download', async (req, res) => {
    try {
        if (req.body.type === 'audio') {
            await handleAudioDownload(req, res, downloadProgressMap);
        } else if (req.body.type === 'subtitle') {
            await subtitleDownloader(req, res, downloadProgressMap);
        } else {
            await handleDownload(req, res, downloadProgressMap);
        }
    } catch (error) {
        logger.error(`Download Error: ${error.message}`, { error: error.stack, body: req.body });
        if (!res.headersSent) {
            res.status(500).json({ error: error.message || 'Lỗi server khi tải nội dung' });
        }
    }
});

// Endpoint tải phụ đề
app.post('/api/download-subtitle', async (req, res) => {
    try {
        await subtitleDownloader(req, res, downloadProgressMap);
    } catch (error) {
        logger.error(`Subtitle download endpoint error: ${error.message}`);
        res.status(500).json({ error: error.message || 'Lỗi khi tải phụ đề' });
    }
});

// Endpoint tải file thực (fallback cho client)
app.post('/api/download-file', async (req, res) => {
    try {
        const { type } = req.body;
        
        // Kiểm tra loại tải xuống
        if (type === 'audio') {
            // Sử dụng audioDownloader cho âm thanh
            await handleAudioDownload(req, res, downloadProgressMap);
        } else if (type === 'subtitle') {
            // Sử dụng subtitleDownloader cho phụ đề
            await subtitleDownloader(req, res, downloadProgressMap);
        } else {
            // Sử dụng videoDownloader cho video
            await handleDownload(req, res, downloadProgressMap);
        }
    } catch (error) {
        logger.error(`Download File Error: ${error.message}`);
        res.status(500).json({ error: error.message || 'Lỗi server khi tải nội dung.' });
    }
});

// Endpoint tải tất cả phụ đề (hỗ trợ phụ đề kép)
app.post('/api/download-all-subtitles', async (req, res) => {
    if (!req.body || Object.keys(req.body).length === 0) {
        logger.warn(`Invalid request body from IP: ${getRealIP(req)}`);
        return res.status(400).json({ error: 'Body yêu cầu không hợp lệ hoặc thiếu dữ liệu. Vui lòng gửi JSON với trường url.' });
    }

    const { url } = req.body;

    if (!url) {
        logger.warn(`Missing required field (url) from IP: ${getRealIP(req)}`);
        return res.status(400).json({ error: 'Thiếu thông tin cần thiết (url)' });
    }

    try {
        await subtitleRateLimiter.consume(`download_all_subtitles_${getRealIP(req)}`, 1);
        logger.info(`Download all subtitles request: URL: ${url}, IP: ${getRealIP(req)}`);

        const subtitlesDir = path.join(__dirname, 'subtitles');
        if (!await fsPromises.access(subtitlesDir).then(() => true).catch(() => false)) {
            await fsPromises.mkdir(subtitlesDir, { recursive: true });
        }

        await cleanFolder(subtitlesDir);

        const videoId = utils.getYouTubeVideoId(url);
        if (!videoId) {
            logger.warn(`Invalid YouTube URL from IP: ${getRealIP(req)}: ${url}`);
            return res.status(400).json({ error: 'URL YouTube không hợp lệ' });
        }

        const availability = await checkVideoAvailability(videoId);
        if (!availability.isAvailable) {
            logger.warn(`Video not available: ${videoId}, reason: ${availability.reason}`);
            return res.status(403).json({ error: availability.reason });
        }

        let subtitleFiles = [];
        let videoTitle = await getVideoTitle(videoId);

        // Lấy danh sách ngôn ngữ phụ đề từ @distube/ytdl-core
        const { manual: manualLanguages, auto: autoLanguages } = await getAvailableSubtitleLanguages(url);
        logger.info(`Available manual languages: ${manualLanguages.join(', ')}`);
        logger.info(`Available auto languages: ${autoLanguages.join(', ')}`);

        const allLanguages = [...new Set([...manualLanguages, ...autoLanguages])];

        if (allLanguages.length === 0) {
            throw new Error('Video không có phụ đề nào khả dụng.');
        }

        // Tải phụ đề từ tất cả ngôn ngữ
        const downloadPromises = allLanguages.map(async (lang) => {
            let subtitleContent = null;
            let selectedLang = lang;

            // Phương pháp 1: Sử dụng @distube/ytdl-core
            try {
                const info = await ytdl.getInfo(url, { timeout: 30000 });
                const captions = info.player_response.captions;
                if (!captions || !captions.playerCaptionsTracklistRenderer) {
                    throw new Error('Video không có phụ đề nào');
                }

                const captionTracks = captions.playerCaptionsTracklistRenderer.captionTracks || [];
                const translationLanguages = captions.playerCaptionsTracklistRenderer.translationLanguages || [];
                const caption = captionTracks.find(track => track.languageCode === lang);
                const autoLang = translationLanguages.find(tLang => tLang.languageCode === lang);

                if (caption) {
                    const captionUrl = caption.baseUrl;
                    const response = await fetchWithRetry(captionUrl, { responseType: 'text' }, 3, 2000);
                    subtitleContent = response.data;
                    selectedLang = lang;
                } else if (autoLang && captionTracks[0]) {
                    const autoCaptionUrl = `${captionTracks[0]?.baseUrl}&tlang=${lang}`;
                    const response = await fetchWithRetry(autoCaptionUrl, { responseType: 'text' }, 3, 2000);
                    subtitleContent = response.data;
                    selectedLang = `${lang}.auto`;
                } else {
                    throw new Error(`Không tìm thấy phụ đề cho ngôn ngữ ${lang}.`);
                }

                if (!subtitleContent || subtitleContent.trim() === '') {
                    throw new Error(`Nội dung phụ đề rỗng từ @distube/ytdl-core cho ngôn ngữ ${lang}.`);
                }
            } catch (ytdlError) {
                logger.error(`@distube/ytdl-core subtitle download failed for lang ${lang}: ${ytdlError.message}`);
            }

            // Phương pháp 2: Sử dụng yt-dlp (dự phòng)
            if (!subtitleContent) {
                try {
                    const tempDir = path.join(__dirname, 'temp');
                    if (!await fsPromises.access(tempDir).then(() => true).catch(() => false)) {
                        await fsPromises.mkdir(tempDir, { recursive: true });
                    }

                    const outputPath = path.join(tempDir, `${videoTitle}.${lang}.vtt`);
                    if (manualLanguages.includes(lang)) {
                        execFileSync('yt-dlp', [
                            '--skip-download',
                            '--write-sub',
                            '--sub-lang', lang,
                            '--sub-format', 'vtt',
                            '--no-check-certificate',
                            '--add-header', 'referer:youtube.com',
                            '--add-header', 'user-agent:Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
                            '--extractor-args', 'youtube:player_client=android',
                            '--force-ipv4',
                            '--output', outputPath,
                            url
                        ], { stdio: 'inherit' });
                    } else {
                        execFileSync('yt-dlp', [
                            '--skip-download',
                            '--write-auto-sub',
                            '--sub-lang', lang,
                            '--sub-format', 'vtt',
                            '--no-check-certificate',
                            '--add-header', 'referer:youtube.com',
                            '--add-header', 'user-agent:Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
                            '--extractor-args', 'youtube:player_client=android',
                            '--force-ipv4',
                            '--output', outputPath,
                            url
                        ], { stdio: 'inherit' });
                        selectedLang = `${lang}.auto`;
                    }

                    if (await fsPromises.access(outputPath).then(() => true).catch(() => false)) {
                        subtitleContent = await fsPromises.readFile(outputPath, 'utf8');
                        await fsPromises.unlink(outputPath);
                    } else {
                        throw new Error(`Không tìm thấy file phụ đề sau khi tải từ yt-dlp cho ngôn ngữ ${lang}.`);
                    }
                } catch (ytdlpError) {
                    logger.error(`yt-dlp subtitle download failed for lang ${lang}: ${ytdlpError.message}`);
                }
            }

            // Phương pháp 3: Sử dụng youtube-caption-extractor (dự phòng)
            if (!subtitleContent) {
                try {
                    let subtitles = await getYTSubtitles({ videoId, lang });
                    if (!subtitles || subtitles.length === 0) {
                        subtitles = await getYTSubtitles({ videoId, lang, tlang: lang });
                        if (!subtitles || subtitles.length === 0) {
                            throw new Error(`Danh sách phụ đề rỗng từ youtube-caption-extractor cho ngôn ngữ ${lang}.`);
                        }
                        selectedLang = `${lang}.auto`;
                    }
                    subtitleContent = arrayToVtt(subtitles);
                } catch (ytError) {
                    logger.error(`youtube-caption-extractor Error for lang ${lang}: ${ytError.message}`);
                    return [];
                }
            }

            if (!subtitleContent || subtitleContent.trim() === '') return [];

            const formats = ['srt', 'vtt', 'txt'];
            const formatPromises = formats.map(async (format) => {
                let content = subtitleContent;
                if (format === 'txt') {
                    content = extractTextFromVtt(content);
                } else if (format === 'srt') {
                    content = convertVttToSrt(content);
                }
                if (!content || content.trim() === '') return null;

                const fileName = `${videoTitle}_${selectedLang}.${format}`;
                const filePath = path.join(subtitlesDir, fileName);
                await fsPromises.writeFile(filePath, content);
                return { language: selectedLang, format, downloadUrl: `/subtitles/${encodeURIComponent(fileName)}` };
            });

            return (await Promise.all(formatPromises)).filter(item => item !== null);
        });

        const results = await Promise.all(downloadPromises);
        subtitleFiles = results.flat();

        if (subtitleFiles.length === 0) {
            throw new Error('Không thể tải phụ đề từ bất kỳ nguồn nào. Video có thể không có phụ đề hoặc không hỗ trợ ngôn ngữ yêu cầu.');
        }

        res.status(200).json({ success: true, subtitles: subtitleFiles });
    } catch (error) {
        logger.error(`Download All Subtitles Error: ${error.message}`);
        return res.status(500).json({ error: error.message || 'Lỗi server khi tải phụ đề. Vui lòng thử lại sau!' });
    }
});

// Endpoint lấy danh sách ngôn ngữ phụ đề có sẵn
app.get('/api/subtitle-languages', async (req, res) => {
    const { url } = req.query;
    
    if (!url) {
        return res.status(400).json({ error: 'Thiếu tham số URL' });
    }
    
    try {
        const availableLangs = await getAvailableSubtitles(url);
        res.json({ 
            availableLanguages: availableLangs,
            count: availableLangs.length
        });
    } catch (error) {
        logger.error(`Error getting subtitle languages: ${error.message}`);
        res.status(500).json({ 
            error: 'Không thể lấy danh sách ngôn ngữ phụ đề',
            availableLanguages: []
        });
    }
});

// Endpoint tải phụ đề (GET) - Thông báo lỗi
app.get('/api/download-subtitle', (req, res) => {
    logger.warn(`Invalid method GET for /api/download-subtitle from IP: ${getRealIP(req)}`);
    res.status(405).json({ error: 'Phương thức không được hỗ trợ. Vui lòng sử dụng POST để gửi yêu cầu tới /api/download-subtitle với body chứa url, platform, targetLanguage (tùy chọn), và formatPreference (tùy chọn "srt", "vtt", "txt").' });
});

// Endpoint tải tất cả phụ đề (GET) - Thông báo lỗi
app.get('/api/download-all-subtitles', (req, res) => {
    logger.warn(`Invalid method GET for /api/download-all-subtitles from IP: ${getRealIP(req)}`);
    res.status(405).json({ error: 'Phương thức không được hỗ trợ. Vui lòng sử dụng POST để gửi yêu cầu tới /api/download-all-subtitles với body chứa url.' });
});

// Cung cấp file phụ đề
app.get('/subtitles/:file', async (req, res) => {
    const fileName = decodeURIComponent(req.params.file);
    const filePath = path.join(__dirname, 'subtitles', fileName);
    logger.info(`Yêu cầu tải phụ đề: ${filePath}`);
    logger.info(`Decoded fileName: ${fileName}`);
    logger.info(`Full filePath: ${filePath}`);
    
    try {
        // Kiểm tra file có tồn tại không
        await fsPromises.access(filePath);
        logger.info(`File exists: ${filePath}`);
        
        const stats = await fsPromises.stat(filePath);
        logger.info(`File stats: size=${stats.size}, created=${stats.birthtime}, modified=${stats.mtime}`);
        
        if (stats.size === 0) {
            logger.error(`File phụ đề rỗng: ${filePath}`);
            await fsPromises.unlink(filePath);
            if (!res.headersSent) {
                return res.status(500).json({ error: 'File phụ đề rỗng. Vui lòng thử lại.' });
            }
        }

        // Xác định Content-Type dựa trên extension
        const ext = path.extname(fileName).toLowerCase();
        let contentType = 'text/plain';
        if (ext === '.srt') contentType = 'application/x-subrip';
        else if (ext === '.vtt') contentType = 'text/vtt';
        else if (ext === '.txt') contentType = 'text/plain';
        
        logger.info(`Content-Type: ${contentType} for extension: ${ext}`);

        // Thiết lập headers cho download phụ đề
        res.set({
            'Content-Type': contentType,
            'Content-Disposition': `attachment; filename="${encodeURIComponent(fileName)}"`,
            'Content-Length': stats.size,
            'Cache-Control': 'no-cache',
            'Connection': 'keep-alive'
        });

        logger.info(`Headers set, starting file stream...`);

        // Tạo read stream với error handling
        const fileStream = fs.createReadStream(filePath);
        
        fileStream.on('error', (error) => {
            logger.error(`Lỗi đọc file phụ đề ${fileName}: ${error.message}`);
            if (!res.headersSent) {
                res.status(500).json({ error: 'Lỗi tải phụ đề' });
            }
        });

        fileStream.on('open', () => {
            logger.info(`File stream opened successfully for: ${fileName}`);
        });

        fileStream.on('end', () => {
            logger.info(`File stream ended successfully for: ${fileName}`);
        });

        // Xử lý khi client ngắt kết nối
        req.on('close', () => {
            fileStream.destroy();
            logger.info(`Client ngắt kết nối khi tải phụ đề ${fileName}`);
        });

        // Pipe file stream tới response
        fileStream.pipe(res);

    } catch (error) {
        logger.error(`File phụ đề không tìm thấy: ${filePath}`);
        logger.error(`Error details: ${error.message}`);
        logger.error(`Error stack: ${error.stack}`);
        
        // Kiểm tra thư mục subtitles có tồn tại không
        const subtitlesDir = path.join(__dirname, 'subtitles');
        try {
            const dirStats = await fsPromises.stat(subtitlesDir);
            logger.info(`Subtitles directory exists: ${subtitlesDir}, isDirectory: ${dirStats.isDirectory()}`);
        } catch (dirError) {
            logger.error(`Subtitles directory error: ${dirError.message}`);
        }
        
        if (!res.headersSent) {
            res.status(404).json({ error: 'File không tìm thấy' });
        }
    }
});

// Cung cấp file tải về (video/âm thanh)
app.get('/downloads/:file', async (req, res) => {
    try {
        const fileName = decodeURIComponent(req.params.file);
        const filePath = path.join(__dirname, 'downloads', fileName);
        logger.info(`Yêu cầu tải file: ${filePath}`);

        await fsPromises.access(filePath);
        const stats = await fsPromises.stat(filePath);
        if (stats.size === 0) {
            logger.error(`File tải về rỗng: ${filePath}`);
            await fsPromises.unlink(filePath);
            if (!res.headersSent) {
                return res.status(500).json({ error: 'Lỗi tải file' });
            }
        }

        // Thiết lập headers cho download
        res.set({
            'Content-Type': 'application/octet-stream',
            'Content-Disposition': `attachment; filename="${encodeURIComponent(fileName)}"`,
            'Content-Length': stats.size,
            'Cache-Control': 'no-cache',
            'Connection': 'keep-alive'
        });

        // Tạo read stream với error handling
        const fileStream = fs.createReadStream(filePath);
        
        fileStream.on('error', (error) => {
            logger.error(`Lỗi đọc file ${fileName}: ${error.message}`);
            if (!res.headersSent) {
                res.status(500).json({ error: 'Lỗi tải file' });
            }
        });

        // Xử lý khi client ngắt kết nối
        req.on('close', () => {
            fileStream.destroy();
            logger.info(`Client ngắt kết nối khi tải file ${fileName}`);
        });

        // Pipe file stream tới response
        fileStream.pipe(res);

    } catch (error) {
        logger.error(`File không tìm thấy: ${filePath}`);
        if (!res.headersSent) {
            res.status(404).json({ error: 'File không tìm thấy' });
        }
    }
});

// Health check endpoint
app.get('/health', (req, res) => {
    res.status(200).json({
        status: 'OK',
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
        memory: process.memoryUsage(),
        platform: os.platform(),
        arch: os.arch(),
        nodeVersion: process.version
    });
});

// Error handling middleware
app.use((error, req, res, next) => {
    logger.error(`Unhandled error: ${error.message}`, {
        stack: error.stack,
        url: req.url,
        method: req.method,
        ip: getRealIP(req)
    });
    
    if (!res.headersSent) {
        res.status(500).json({
            error: 'Internal server error',
            message: process.env.NODE_ENV === 'development' ? error.message : 'Something went wrong'
        });
    }
});



// Graceful shutdown
process.on('SIGTERM', () => {
    logger.info('SIGTERM received, shutting down gracefully');
    process.exit(0);
});

process.on('SIGINT', () => {
    logger.info('SIGINT received, shutting down gracefully');
    process.exit(0);
});

// Start server
app.listen(PORT, HOST, () => {
    logger.info(`Server đang chạy tại http://${HOST}:${PORT}`);
    logger.info(`Môi trường: ${process.env.NODE_ENV || 'development'}`);
    logger.info(`Nền tảng: ${os.platform()} ${os.arch()}`);
    logger.info(`Phiên bản Node.js: ${process.version}`);
});

// Endpoint lấy danh sách ngôn ngữ phụ đề
app.post('/api/subtitle-languages', async (req, res) => {
    if (!req.body || Object.keys(req.body).length === 0) {
        logger.warn(`Invalid request body from IP: ${getRealIP(req)}`);
        return res.status(400).json({ error: 'Body yêu cầu không hợp lệ hoặc thiếu dữ liệu.' });
    }

    const { url, platform } = req.body;

    if (!url || !platform) {
        logger.warn(`Missing required fields (url, platform) from IP: ${getRealIP(req)}`);
        return res.status(400).json({ error: 'Thiếu thông tin cần thiết (url, platform)' });
    }

    try {
        if (platform !== 'youtube') {
            return res.status(400).json({ error: 'Chỉ hỗ trợ phụ đề cho YouTube' });
        }

        const videoId = utils.getYouTubeVideoId(url);
        if (!videoId) {
            return res.status(400).json({ error: 'URL YouTube không hợp lệ' });
        }

        // Kiểm tra video có tồn tại không
        const availability = await checkVideoAvailability(videoId);
        if (!availability.isAvailable) {
            return res.status(403).json({ error: availability.reason });
        }

        // Lấy danh sách ngôn ngữ phụ đề
        const { manual: manualLanguages, auto: autoLanguages } = await getAvailableSubtitleLanguages(url);
        
        const allLanguages = [...new Set([...manualLanguages, ...autoLanguages])];
        
        if (allLanguages.length === 0) {
            return res.json({ languages: [] });
        }

        // Chuyển đổi mã ngôn ngữ thành tên ngôn ngữ
        const languageMap = {
            'en': 'English',
            'vi': 'Tiếng Việt',
            'ja': '日本語',
            'ko': '한국어',
            'zh': '中文',
            'zh-TW': '繁體中文',
            'es': 'Español',
            'fr': 'Français',
            'de': 'Deutsch',
            'it': 'Italiano',
            'pt': 'Português',
            'ru': 'Русский',
            'ar': 'العربية',
            'hi': 'हिन्दी',
            'th': 'ไทย',
            'id': 'Bahasa Indonesia',
            'ms': 'Bahasa Melayu',
            'tr': 'Türkçe',
            'nl': 'Nederlands',
            'pl': 'Polski',
            'sv': 'Svenska',
            'da': 'Dansk',
            'no': 'Norsk',
            'fi': 'Suomi',
            'cs': 'Čeština',
            'sk': 'Slovenčina',
            'hu': 'Magyar',
            'ro': 'Română',
            'bg': 'Български',
            'hr': 'Hrvatski',
            'sl': 'Slovenščina',
            'et': 'Eesti',
            'lv': 'Latviešu',
            'lt': 'Lietuvių',
            'mt': 'Malti',
            'ga': 'Gaeilge',
            'cy': 'Cymraeg',
            'eu': 'Euskara',
            'ca': 'Català',
            'gl': 'Galego',
            'is': 'Íslenska',
            'mk': 'Македонски',
            'sq': 'Shqip',
            'bs': 'Bosanski',
            'sr': 'Српски',
            'me': 'Crnogorski',
            'mn': 'Монгол',
            'ka': 'ქართული',
            'hy': 'Հայերեն',
            'az': 'Azərbaycan',
            'kk': 'Қазақ',
            'ky': 'Кыргызча',
            'uz': 'O\'zbek',
            'tg': 'Тоҷикӣ',
            'fa': 'فارسی',
            'ps': 'پښتو',
            'ur': 'اردو',
            'bn': 'বাংলা',
            'si': 'සිංහල',
            'my': 'မြန်မာ',
            'km': 'ខ្មែរ',
            'lo': 'ລາວ',
            'ne': 'नेपाली',
            'gu': 'ગુજરાતી',
            'pa': 'ਪੰਜਾਬੀ',
            'or': 'ଓଡ଼ିଆ',
            'ta': 'தமிழ்',
            'te': 'తెలుగు',
            'kn': 'ಕನ್ನಡ',
            'ml': 'മലയാളം',
            'as': 'অসমীয়া',
            'mr': 'मराठी',
            'sa': 'संस्कृतम्',
            'bo': 'བོད་ཡིག',
            'dz': 'རྫོང་ཁ',
            'ug': 'ئۇيغۇرچە',
            'ii': 'ꆈꌠꉙ',
            'am': 'አማርኛ',
            'sw': 'Kiswahili',
            'yo': 'Yorùbá',
            'ig': 'Igbo',
            'ha': 'Hausa',
            'zu': 'isiZulu',
            'xh': 'isiXhosa',
            'af': 'Afrikaans',
            'st': 'Sesotho',
            'tn': 'Setswana',
            'ts': 'Xitsonga',
            've': 'Tshivenda',
            'nr': 'isiNdebele',
            'ss': 'siSwati',
            'rw': 'Kinyarwanda',
            'ak': 'Akan',
            'tw': 'Twi',
            'ee': 'Eʋegbe',
            'lg': 'Luganda',
            'ny': 'Chichewa',
            'sn': 'chiShona',
            'so': 'Soomaali',
            'om': 'Afaan Oromoo',
            'ti': 'ትግርኛ',
            'he': 'עברית',
            'yi': 'יידיש',
            'lad': 'Ladino',
            'jv': 'Basa Jawa',
            'su': 'Basa Sunda',
            'ceb': 'Cebuano',
            'tl': 'Tagalog',
            'war': 'Winaray',
            'ilo': 'Ilokano',
            'pam': 'Kapampangan',
            'bcl': 'Bikol Central',
            'hil': 'Hiligaynon',
            'cbk': 'Chavacano',
            'kab': 'Taqbaylit',
            'ber': 'Tamaziɣt'
        };

        const languages = allLanguages.map(code => ({
            code: code,
            name: languageMap[code] || code.toUpperCase()
        }));

        res.json({ languages });
    } catch (error) {
        logger.error(`Subtitle Languages Error: ${error.message}`);
        res.status(500).json({ error: error.message || 'Lỗi server khi lấy danh sách ngôn ngữ phụ đề' });
    }
});

// Endpoint hủy tải
app.post('/api/cancel-download', (req, res) => {
    const { downloadId } = req.body;
    if (!downloadId) {
        return res.status(400).json({ error: 'Thiếu downloadId' });
    }
    // Xóa tiến trình khỏi downloadProgressMap (nếu có)
    if (downloadProgressMap.has(downloadId)) {
        downloadProgressMap.delete(downloadId);
    }
    // Nếu có quản lý process thực sự, có thể dừng process ở đây
    res.json({ success: true, message: 'Đã hủy tải.' });
});

// Endpoint mới theo dõi tiến trình tải về (chuẩn hóa cho mọi loại tải)
app.get('/api/progress/:downloadId', (req, res) => {
    const { downloadId } = req.params;
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('Access-Control-Allow-Origin', '*');
    if (res.flushHeaders) res.flushHeaders();

    const sendProgress = () => {
        const progress = getDownloadProgress(downloadId);
        if (progress) {
            res.write(`data: ${JSON.stringify(progress)}\n\n`);
            if (progress.progress === 100 || progress.stage === 'completed' || progress.stage === 'error' || progress.error) {
                removeDownloadProgress(downloadId);
                res.end();
            }
        }
    };

    // Gửi tiến trình ban đầu
    sendProgress();

    // Kiểm tra tiến trình mỗi 500ms
    const interval = setInterval(() => {
        if (!getDownloadProgress(downloadId)) {
            clearInterval(interval);
            res.end();
        } else {
            sendProgress();
        }
    }, 500);

    req.on('close', () => {
        clearInterval(interval);
    });
});

// Mount router admin TRƯỚC các route khác và TRƯỚC middleware 404
app.use('/api/admin', adminRouter);
console.log('Admin router mounted at /api/admin');

// Đặt middleware 404 SAU CÙNG
app.use((req, res) => {
  res.status(404).json({ error: 'Endpoint không tồn tại' });
});
module.exports = app;