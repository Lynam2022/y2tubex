const { RateLimiterMemory } = require('rate-limiter-flexible');
const fs = require('fs');
const fsPromises = require('fs').promises;
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const ytdl = require('@distube/ytdl-core');
// const ytDlp = require('yt-dlp-exec');
const ffmpeg = require('fluent-ffmpeg');
const {
    logger,
    fetchWithRetry,
    checkFFmpeg,
    validateFile,
    cleanFolder,
    sanitizeFileName,
    checkVideoAvailability,
    getVideoTitle,
    getYouTubeVideoId,
} = require('./utils');
const { spawn } = require('child_process');
const checkDiskSpace = require('check-disk-space').default || require('check-disk-space');
const { sendErrorAlert } = require('./mailer');

// Rate Limiter: Giới hạn 50 request/phút cho endpoint tải video
const rateLimiter = new RateLimiterMemory({
    points: 50,
    duration: 60,
});

// Thêm các hàm tiện ích mới
const DOWNLOAD_DIR = path.join(__dirname, 'downloads');
const TEMP_DIR = path.join(__dirname, 'temp');

// Thêm các hằng số và hàm tiện ích mới
const FFMPEG_OPTIONS = {
    threads: Math.max(1, Math.floor(require('os').cpus().length / 2)),
    preset: 'medium',
    crf: 23,
    audioBitrate: '128k',
    audioChannels: 2,
    audioCodec: 'aac',
    videoCodec: 'libx264',
    format: 'mp4'
};

// Giới hạn dung lượng tối đa cho TEMP_DIR (500MB)
const MAX_TEMP_SIZE = 500 * 1024 * 1024;

// Hàm kiểm tra dung lượng đĩa
async function checkDiskSpaceBeforeDownload() {
    try {
        const space = await checkDiskSpace(__dirname);
        const requiredSpace = 1024 * 1024 * 100; // 100MB
        return space.free > requiredSpace;
    } catch (error) {
        logger.warn(`Error checking disk space: ${error.message}`);
        return true; // Cho phép tiếp tục nếu không thể kiểm tra
    }
}

// Hàm khởi tạo thư mục và quyền truy cập
async function initializeDirectories() {
    try {
        await fsPromises.mkdir(DOWNLOAD_DIR, { recursive: true });
        await fsPromises.mkdir(TEMP_DIR, { recursive: true });
        await fsPromises.chmod(DOWNLOAD_DIR, 0o755);
        await fsPromises.chmod(TEMP_DIR, 0o755);

        if (process.getuid && process.getuid() === 0) {
            const wwwDataUid = 33;
            await fsPromises.chown(DOWNLOAD_DIR, wwwDataUid, wwwDataUid);
            await fsPromises.chown(TEMP_DIR, wwwDataUid, wwwDataUid);
        }
    } catch (error) {
        logger.error(`Error initializing directories: ${error.message}`);
        throw error;
    }
}

// Hàm tạo file với quyền truy cập phù hợp
async function createFileWithPermissions(filePath) {
    try {
        const fileHandle = await fsPromises.open(filePath, 'w');
        await fileHandle.chmod(0o644);
        if (process.getuid && process.getuid() === 0) {
            const wwwDataUid = 33;
            await fileHandle.chown(wwwDataUid, wwwDataUid);
        }
        await fileHandle.close();
    } catch (error) {
        logger.error(`Error creating file with permissions: ${error.message}`);
        throw error;
    }
}

// Hàm dọn dẹp file tạm với giới hạn kích thước
async function cleanupTempFiles() {
    try {
        const files = await fsPromises.readdir(TEMP_DIR);
        let totalSize = 0;
        const now = Date.now();

        for (const file of files) {
            const filePath = path.join(TEMP_DIR, file);
            const stats = await fsPromises.stat(filePath);
            totalSize += stats.size;
            if (now - stats.mtimeMs > 3600000 || totalSize > MAX_TEMP_SIZE) {
                await fsPromises.unlink(filePath);
                totalSize -= stats.size;
            }
        }
    } catch (error) {
        logger.error(`Error cleaning up temp files: ${error.message}`);
    }
}

// Khởi tạo thư mục khi module được load
initializeDirectories().catch(error => {
    logger.error(`Failed to initialize directories: ${error.message}`);
});

// Hàm kiểm tra danh sách định dạng để chọn định dạng khả dụng
async function getAvailableFormats(videoUrl) {
    logger.info(`Fetching formats for URL: ${videoUrl}`);
    try {
        const info = await ytdl.getInfo(videoUrl, { timeout: 30000 });
        const formats = info.formats;
        return formats.map(format => ({
            itag: format.itag,
            quality: format.qualityLabel || format.audioBitrate,
            container: format.container,
            type: format.mimeType.includes('video') ? 'video' : 'audio'
        }));
    } catch (error) {
        logger.error(`Error in getAvailableFormats with @distube/ytdl-core: ${error.message}`);
        return [];
    }
}

// Hàm chọn định dạng khả dụng dựa trên chất lượng và loại nội dung
async function selectAvailableFormat(videoUrl, quality, type) {
    const formats = await getAvailableFormats(videoUrl);
    if (formats.length === 0) return null;

    const qualityMap = {
        high: ['1080p', '720p'],
        medium: ['720p', '480p'],
        low: ['360p', '240p']
    };
    const preferredQualities = qualityMap[quality] || qualityMap['high'];

    for (let q of preferredQualities) {
        const format = formats.find(f => f.quality === q && f.type.includes(type));
        if (format) return format.itag;
    }

    if (type === 'video') {
        const videoFormat = formats.find(f => f.type.includes('video'));
        if (videoFormat) return videoFormat.itag;
    }

    const audioFormat = formats.find(f => f.type.includes('audio'));
    if (audioFormat) return audioFormat.itag;

    return formats[0]?.itag || null;
}

// Hàm này đã được loại bỏ vì không cần thiết

// Hàm này đã được loại bỏ vì không cần thiết - file đã được xử lý trong quá trình download

// Cập nhật tiến trình vào map
function updateDownloadProgress(downloadId, data, downloadProgressMap) {
    const prev = downloadProgressMap.get(downloadId) || {};
    downloadProgressMap.set(downloadId, { ...prev, ...data });
    logger.info(`[updateDownloadProgress] ${downloadId}: ${JSON.stringify(downloadProgressMap.get(downloadId))}`);
}

// Xóa file tạm nếu có
function cleanupTempFiles(tempPath) {
    if (tempPath && fs.existsSync(tempPath)) {
        try { fs.unlinkSync(tempPath); } catch {}
    }
}

// Import hàm toSafeFilename từ subtitleDownloader.js hoặc định nghĩa lại tại đây
function toSafeFilename(title) {
  let safe = title.normalize('NFD').replace(/\p{Diacritic}/gu, '');
  safe = safe.replace(/[^a-zA-Z0-9\s]/g, ' ');
  safe = safe.replace(/\s+/g, ' ').trim();
  safe = safe.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');
  return `[Y2TubeX.com] ${safe}`;
}

// Hàm chính xử lý tải video
async function handleDownload(req, res, downloadProgressMap) {
    const { url, platform, type, quality } = req.body;

    if (!url || !platform || !type) {
        logger.warn(`Missing required fields (url, platform, type) from IP: ${req.ip}`);
        throw new Error('Thiếu thông tin cần thiết (url, platform, type)');
    }

    await rateLimiter.consume('download_endpoint', 1);
    logger.info(`Download request: ${type} from ${platform}, URL: ${url}, IP: ${req.ip}`);

    const ffmpegAvailable = await checkFFmpeg();
    if (!ffmpegAvailable) {
        logger.error('FFmpeg is not installed or accessible');
        throw new Error('FFmpeg không được cài đặt hoặc không thể truy cập');
    }

    const downloadId = uuidv4();
    downloadProgressMap.set(downloadId, { progress: 0, error: null });

    // Kiểm tra dung lượng đĩa trước khi tải
            const hasEnoughSpace = await checkDiskSpaceBeforeDownload();
    if (!hasEnoughSpace) {
        logger.error('Not enough disk space to proceed with download');
        updateDownloadProgress(downloadId, { progress: 0, error: 'Không đủ dung lượng đĩa để tải.' }, downloadProgressMap);
        return res.status(400).json({ error: 'Không đủ dung lượng đĩa.' });
    }

    if (platform === 'youtube') {
        const videoId = getYouTubeVideoId(url);
        if (!videoId) {
            logger.warn(`Invalid YouTube URL from IP: ${req.ip}: ${url}`);
            throw new Error('URL YouTube không hợp lệ');
        }

        const availability = await checkVideoAvailability(videoId);
        if (!availability.isAvailable) {
            logger.warn(`Video not available: ${videoId}, reason: ${availability.reason}`);
            throw new Error(availability.reason);
        }

        let videoTitle = await getVideoTitle(videoId);
        if (!videoTitle || videoTitle.trim() === '') {
            videoTitle = `Video_YouTube_${videoId}`;
        }
        const safeTitle = toSafeFilename(videoTitle);
        const fileExtension = type === 'video' ? 'mp4' : 'mp3';
        const fileName = `${safeTitle}${quality ? `_${quality}` : ''}.${fileExtension}`;
        const filePath = path.join(DOWNLOAD_DIR, fileName);
        const tempFilePath = path.join(TEMP_DIR, `${downloadId}_${fileName}`);

        if (!await fsPromises.access(DOWNLOAD_DIR).then(() => true).catch(() => false)) {
            await fsPromises.mkdir(DOWNLOAD_DIR, { recursive: true });
        }

        await cleanFolder(DOWNLOAD_DIR);

        if (await fsPromises.access(filePath).then(() => true).catch(() => false)) {
            const stats = await fsPromises.stat(filePath);
            if (stats.size === 0) {
                logger.error(`Existing file is empty: ${filePath}`);
                await fsPromises.unlink(filePath);
            } else {
                logger.info(`File đã tồn tại: ${filePath}`);
                const isValid = await validateFile(filePath, type);
                if (!isValid) {
                    logger.error(`File tồn tại nhưng không hợp lệ: ${filePath}`);
                    await fsPromises.unlink(filePath);
                } else {
                    downloadProgressMap.set(downloadId, { progress: 100, downloadUrl: `/downloads/${encodeURIComponent(fileName)}`, error: null });
                    return res.status(200).json({ success: true, downloadUrl: `/downloads/${encodeURIComponent(fileName)}` });
                }
            }
        }

        res.status(200).json({ message: 'Đang tải, vui lòng chờ...', downloadId });

        // Bắt đầu quá trình download
        (async () => {
            try {
                // Bước 1: Khởi tạo (0-2%)
                updateDownloadProgress(downloadId, {
                    progress: 0,
                    stage: 'initializing',
                    message: 'initializingDownload'
                }, downloadProgressMap);

                // Bước 2: Kiểm tra dung lượng đĩa (2-3%)
                updateDownloadProgress(downloadId, {
                    progress: 2,
                    stage: 'checking_disk_space',
                    message: 'checkingDiskSpace'
                }, downloadProgressMap);

                // Bước 3: Lấy thông tin video (3-8%)
                updateDownloadProgress(downloadId, {
                    progress: 3,
                    stage: 'checking_video_info',
                    message: 'gettingVideoInfo'
                }, downloadProgressMap);

                let downloadedBytes = 0;
                let totalBytes = 0;

                try {
                    const outputPath = path.join(DOWNLOAD_DIR, `${safeTitle}${quality ? `_${quality}` : ''}`);
                    const options = type === 'video' ? {
                        format: 'bestvideo+bestaudio/best',
                        output: `${outputPath}.%(ext)s`,
                        mergeOutputFormat: 'mp4',
                        noCheckCertificates: true,
                        noWarnings: true,
                        preferFreeFormats: true,
                        addHeader: [
                            'referer:youtube.com',
                            'user-agent:Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
                        ]
                    } : {
                        format: 'bestaudio',
                        extractAudio: true,
                        audioFormat: 'mp3',
                        output: `${outputPath}.%(ext)s`,
                        noCheckCertificates: true,
                        noWarnings: true,
                        preferFreeFormats: true,
                        addHeader: [
                            'referer:youtube.com',
                            'user-agent:Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
                        ]
                    };

                    // Bước 4: Chọn định dạng (8-10%)
                    updateDownloadProgress(downloadId, {
                        progress: 8,
                        stage: 'selecting_format',
                        message: 'selectingVideoFormat'
                    }, downloadProgressMap);

                    const child = spawn('yt-dlp', [
                        url,
                        '--format', type === 'video' ? 'bestvideo+bestaudio/best' : 'bestaudio',
                        '--output', `${outputPath}.%(ext)s`,
                        '--no-check-certificate',
                        '--no-warnings',
                        '--prefer-free-formats',
                        '--add-header', 'referer:youtube.com',
                        '--add-header', 'user-agent:Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
                        '--progress-template', 'download:%(progress.downloaded_bytes)s/%(progress.total_bytes)s %(progress.eta)s %(progress.speed)s %(progress._percent_str)s'
                    ], { stdio: ['pipe', 'pipe', 'pipe'] });
                    
                    // Bước 5: Bắt đầu tải xuống (10-90%)
                    let currentProgress = 10;
                    let lastProgressUpdate = Date.now();
                    
                    updateDownloadProgress(downloadId, {
                        progress: 10,
                        stage: 'starting_download',
                        message: 'startingDownload'
                    }, downloadProgressMap);
                    
                    child.stdout.on('data', (data) => {
                        const output = data.toString();
                        logger.debug(`yt-dlp stdout: ${output}`);
                        
                        // Parse progress từ stdout
                        const progressMatch = output.match(/(\d+\.?\d*)%/);
                        if (progressMatch) {
                            const progress = parseFloat(progressMatch[1]);
                            if (progress > currentProgress && Date.now() - lastProgressUpdate > 500) {
                                // Chuyển đổi progress từ 0-100 thành 10-90
                                const mappedProgress = 10 + (progress * 0.8);
                                currentProgress = Math.max(10, Math.min(90, mappedProgress));
                            updateDownloadProgress(downloadId, {
                                    progress: currentProgress,
                                stage: 'downloading_video',
                                    message: 'downloadingVideoProgress',
                                    progressValue: currentProgress.toFixed(1)
                            }, downloadProgressMap);
                                lastProgressUpdate = Date.now();
                            }
                        }
                    });

                    let errorOutput = '';
                    child.stderr.on('data', (data) => {
                        const output = data.toString();
                        errorOutput += output;
                        logger.debug(`yt-dlp stderr: ${output}`);
                        
                        // Parse progress từ stderr (yt-dlp thường gửi progress qua stderr)
                        const progressMatch = output.match(/(\d+\.?\d*)%/);
                        if (progressMatch) {
                            const progress = parseFloat(progressMatch[1]);
                            if (progress > currentProgress && Date.now() - lastProgressUpdate > 500) {
                                // Chuyển đổi progress từ 0-100 thành 10-90
                                const mappedProgress = 10 + (progress * 0.8);
                                currentProgress = Math.max(10, Math.min(90, mappedProgress));
                                updateDownloadProgress(downloadId, {
                                    progress: currentProgress,
                                    stage: 'downloading_video',
                                    message: 'downloadingVideoProgress',
                                    progressValue: currentProgress.toFixed(1)
                                }, downloadProgressMap);
                                lastProgressUpdate = Date.now();
                            }
                        }
                        
                        // Parse download speed và ETA
                        const speedMatch = output.match(/(\d+\.?\d*)\s*([KMGT]iB\/s)/);
                        const etaMatch = output.match(/(\d+:\d+)/);
                        if (speedMatch || etaMatch) {
                            const speed = speedMatch ? `${speedMatch[1]} ${speedMatch[2]}` : '';
                            const eta = etaMatch ? etaMatch[1] : '';
                            updateDownloadProgress(downloadId, {
                                progress: currentProgress,
                                stage: 'downloading_video',
                                message: 'downloadingWithSpeed',
                                speed: speed,
                                eta: eta
                            }, downloadProgressMap);
                        }
                    });

                    child.on('close', (code) => {
                        logger.info(`yt-dlp process closed with code: ${code}`);
                        
                        if (code === 0) {
                            // Kiểm tra file đã được tạo
                            const downloadedFiles = fs.readdirSync(DOWNLOAD_DIR).filter(file => 
                                file.startsWith(safeTitle) && 
                                (file.endsWith('.mp4') || file.endsWith('.webm') || file.endsWith('.mkv'))
                            );
                            
                            if (downloadedFiles.length > 0) {
                                const downloadedFile = downloadedFiles[0];
                                const downloadedFilePath = path.join(DOWNLOAD_DIR, downloadedFile);
                                
                                // Bước 6: Hoàn tất tải xuống (90-95%)
                                updateDownloadProgress(downloadId, {
                                    progress: 90,
                                    stage: 'download_completed',
                                    message: 'downloadCompletedProcessing'
                                }, downloadProgressMap);

                                // Bước 7: Di chuyển file (95-98%)
                                updateDownloadProgress(downloadId, {
                                    progress: 95,
                                    stage: 'moving_file',
                                    message: 'movingFile'
                                }, downloadProgressMap);

                                try {
                                    // Đổi tên file về tên mong muốn
                                    fs.renameSync(downloadedFilePath, filePath);
                                    
                                    // Bước 8: Hoàn tất (98-100%)
                                    updateDownloadProgress(downloadId, {
                                        progress: 98,
                                        stage: 'finalizing',
                                        message: 'finalizing'
                                    }, downloadProgressMap);

                                updateDownloadProgress(downloadId, {
                                    progress: 100,
                                    stage: 'completed',
                                    message: 'Tải video hoàn tất!',
                                    downloadUrl: `/downloads/${encodeURIComponent(fileName)}`,
                                    fileName: fileName
                                }, downloadProgressMap);
                                    
                                    logger.info(`Video downloaded successfully: ${filePath}`);
                                    // Ghi log analytics download_video
                                    try {
                                      const analyticsPath = path.join(__dirname, 'logs', 'analytics.json');
                                      let analytics = [];
                                      try { analytics = JSON.parse(fs.readFileSync(analyticsPath, 'utf8')); } catch {}
                                      analytics.push({
                                        action: 'download_video',
                                        time: new Date().toISOString(),
                                        ip: req.ip,
                                        userAgent: req.headers['user-agent'] || ''
                                      });
                                      fs.writeFileSync(analyticsPath, JSON.stringify(analytics, null, 2));
                                    } catch (e) { logger.warn('Không thể ghi log analytics download_video: ' + e.message); }
                            } catch (err) {
                                logger.error(`Error moving video file: ${err.message}`);
                                    updateDownloadProgress(downloadId, {
                                        progress: 0,
                                        stage: 'error',
                                        error: 'Lỗi khi di chuyển file video. Kiểm tra quyền ghi thư mục downloads.'
                                    }, downloadProgressMap);
                                }
                            } else {
                                logger.error(`No downloaded file found for: ${safeTitle}`);
                                updateDownloadProgress(downloadId, {
                                    progress: 0,
                                    stage: 'error',
                                    error: 'Không tìm thấy file đã tải. Vui lòng thử lại.'
                                }, downloadProgressMap);
                            }
                        } else {
                            logger.error(`yt-dlp failed with code ${code}, error output: ${errorOutput}`);
                            updateDownloadProgress(downloadId, {
                                progress: 0,
                                stage: 'error',
                                error: `Tải video thất bại! (Code: ${code}) - ${errorOutput}`
                            }, downloadProgressMap);
                        }
                    });
                } catch (error) {
                    logger.error(`yt-dlp download failed: ${error.message}`);
                    // await sendErrorAlert(
                    //     'Y2TubeX: Lỗi tải video',
                    //     `Chi tiết lỗi:\n${error.message}\nStack: ${error.stack}\nURL: ${req.body.url || ''}\nThời gian: ${new Date().toLocaleString()}`
                    // );
                    updateDownloadProgress(downloadId, {
                        progress: 100,
                        stage: 'error',
                        message: 'Lỗi tải video!',
                        error: error.message
                    }, downloadProgressMap);
                    return res.status(500).json({ error: error.message || 'Lỗi khi tải video' });
                }



                // File đã được tải và xử lý hoàn tất
            } catch (error) {
                logger.error(`Download error: ${error.message}`);
                updateDownloadProgress(downloadId, {
                    progress: 0,
                    stage: 'error',
                    error: error.message
                }, downloadProgressMap);
                throw error;
            }
        })();
    } else {
        try {
            const response = await fetchWithRetry('https://all-media-downloader1.p.rapidapi.com/media', {
                method: 'POST',
                headers: {
                    'x-rapidapi-key': process.env.RAPIDAPI_KEY,
                    'x-rapidapi-host': 'all-media-downloader1.p.rapidapi.com',
                    'Content-Type': 'application/json'
                },
                data: { url, quality },
                retries: 3, // Thêm số lần thử lại
                retryDelay: 2000 // Delay 2s giữa các lần thử
            });

            const data = response.data;
            if (data.error) {
                logger.warn(`RapidAPI returned error: ${data.error}`);
                return res.status(400).json({ error: data.error });
            }

            if (type === 'video' && data.video) {
                return res.status(200).json({ downloadUrl: data.video });
            } else if (type === 'audio' && data.audio) {
                return res.status(200).json({ downloadUrl: data.audio });
            } else {
                logger.warn(`RapidAPI did not return expected content for type ${type}`);
                return res.status(400).json({ error: 'Không tìm thấy nội dung để tải. API không trả về link tải.' });
            }
        } catch (rapidError) {
            logger.error(`RapidAPI Download Error: ${rapidError.message}`);
            return res.status(500).json({
                error: rapidError.message || 'Lỗi từ RapidAPI. Vui lòng kiểm tra API key hoặc thử lại sau.'
            });
        }
    }
}

module.exports = {
    handleDownload
};