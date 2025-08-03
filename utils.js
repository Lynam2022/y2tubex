const axios = require('axios');
const fs = require('fs');
const fsPromises = require('fs').promises;
const path = require('path');
const winston = require('winston');
const DailyRotateFile = require('winston-daily-rotate-file');
const ffmpeg = require('fluent-ffmpeg');
const ytdl = require('@distube/ytdl-core');
const { spawn } = require('child_process');
const { JSDOM } = require('jsdom');

// Tạo thư mục logs nếu chưa tồn tại
const logDir = path.join(__dirname, 'logs');
if (!fs.existsSync(logDir)) {
    fs.mkdirSync(logDir, { recursive: true });
}

// Khởi tạo logger với rotate log
const logger = winston.createLogger({
    level: 'info',
    format: winston.format.combine(
        winston.format.timestamp(),
        winston.format.json()
    ),
    transports: [
        new DailyRotateFile({
            filename: path.join(logDir, 'error-%DATE%.log'),
            level: 'error',
            datePattern: 'YYYY-MM-DD',
            maxFiles: '3d'
        }),
        new DailyRotateFile({
            filename: path.join(logDir, 'combined-%DATE%.log'),
            datePattern: 'YYYY-MM-DD',
            maxFiles: '3d'
        }),
        new winston.transports.Console()
    ]
});

// Hàm gọi API với retry mechanism
async function fetchWithRetry(url, options, retries = 5, delay = 2000, maxTimeout = 300000) {
    const startTime = Date.now();
    for (let i = 0; i <= retries; i++) {
        if (Date.now() - startTime > maxTimeout) throw new Error('Timeout exceeded for retries');
        try {
            const response = await axios(url, { ...options, timeout: 60000 });
            if (response.status >= 400) throw new Error(`HTTP error ${response.status}: ${response.statusText}`);
            return response;
        } catch (error) {
            logger.warn(`Retry ${i + 1}/${retries + 1} failed for ${url}: ${error.message}`);
            if (i === retries) throw error;
            await new Promise(resolve => setTimeout(resolve, delay * (i + 1)));
        }
    }
}

// Hàm kiểm tra tính khả dụng của FFmpeg
let ffmpegChecked = null;
async function checkFFmpeg() {
    if (ffmpegChecked !== null) return ffmpegChecked;
    return new Promise((resolve) => {
        const binDir = path.join(__dirname, 'bin');
        const originalPath = process.env.PATH;
        if (fs.existsSync(binDir)) process.env.PATH = `${binDir}${path.delimiter}${originalPath}`;
        require('child_process').exec('ffmpeg -version', (err, stdout, stderr) => {
            process.env.PATH = originalPath;
            ffmpegChecked = !(err || stderr.includes('error'));
            if (!ffmpegChecked) logger.error('FFmpeg is not installed or accessible');
            resolve(ffmpegChecked);
        });
    });
}

// Hàm kiểm tra tính toàn vẹn của file
async function validateFile(filePath, type) {
    try {
        return new Promise((resolve) => {
            const timeout = setTimeout(() => {
                logger.error(`Timeout validating file ${filePath}`);
                resolve(false);
            }, 30000); // 30 giây
            ffmpeg.ffprobe(filePath, (err, metadata) => {
                clearTimeout(timeout);
                if (err) {
                    logger.error(`File không hợp lệ (ffprobe error): ${filePath}, error: ${err.message}`);
                    resolve(false);
                    return;
                }
                if (!metadata || !metadata.format || !metadata.streams) {
                    logger.error(`File không hợp lệ (metadata missing): ${filePath}`);
                    resolve(false);
                    return;
                }
                if (type === 'video') {
                    const hasVideo = metadata.streams.some(stream => stream.codec_type === 'video');
                    const hasAudio = metadata.streams.some(stream => stream.codec_type === 'audio');
                    if (!hasVideo || !hasAudio) {
                        logger.error(`File video không hợp lệ: ${filePath}`);
                        resolve(false);
                    } else resolve(true);
                } else if (type === 'audio') {
                    const hasAudio = metadata.streams.some(stream => stream.codec_type === 'audio');
                    resolve(hasAudio);
                } else resolve(true);
            });
        });
    } catch (error) {
        logger.error(`Error validating file ${filePath}: ${error.message}`);
        return false;
    }
}

// Hàm xóa file cũ nhất nếu vượt quá giới hạn
async function cleanFolder(folderPath, maxFiles = 10, maxSizeMB = 100) {
    try {
        const exists = await fsPromises.access(folderPath).then(() => true).catch(() => false);
        if (!exists) {
            await fsPromises.mkdir(folderPath, { recursive: true });
            return;
        }
        const files = await fsPromises.readdir(folderPath);
        const fileStats = await Promise.all(files.map(async file => {
            const filePath = path.join(folderPath, file);
            const stats = await fsPromises.stat(filePath).catch(() => null);
            return stats?.isFile() ? { file, mtimeMs: stats.mtimeMs, size: stats.size } : null;
        })).then(results => results.filter(Boolean));
        const totalSizeMB = fileStats.reduce((sum, f) => sum + f.size, 0) / (1024 * 1024);
        if (fileStats.length > maxFiles || totalSizeMB > maxSizeMB) {
            fileStats.sort((a, b) => a.mtimeMs - b.mtimeMs);
            const fileToDelete = path.join(folderPath, fileStats[0].file);
            await fsPromises.unlink(fileToDelete).catch(err => logger.error(`Failed to delete ${fileToDelete}: ${err.message}`));
            logger.info(`Đã xóa file cũ nhất: ${fileToDelete}`);
        }
    } catch (error) {
        logger.error(`Error cleaning folder ${folderPath}: ${error.message}`);
    }
}

// Hàm xử lý tiêu đề thành tên file hợp lệ
function sanitizeFileName(title) {
    return title
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[<>:"\/\\|?*\x00-\x1F]/g, '_')
        .replace(/\s+/g, '_')
        .replace(/\.+/g, '.')
        .replace(/^\.+|\.+$/g, '')
        .substring(0, 50)
        .trim();
}

// Hàm kiểm tra tính khả dụng của video YouTube
async function checkVideoAvailability(videoId) {
    try {
        // Kiểm tra xem có API key không
        if (!process.env.YOUTUBE_API_KEY) {
            logger.warn('YouTube API key not found, skipping availability check');
            return { isAvailable: true }; // Giả sử video khả dụng nếu không có API key
        }
        
        const response = await fetchWithRetry(`https://www.googleapis.com/youtube/v3/videos`, {
            params: {
                part: 'status',
                id: videoId,
                key: process.env.YOUTUBE_API_KEY
            }
        });
        const video = response.data.items[0];
        if (!video) {
            return { isAvailable: false, reason: 'Video không tồn tại hoặc đã bị xóa.' };
        }
        if (video.status.uploadStatus !== 'processed') {
            return { isAvailable: false, reason: 'Video chưa được xử lý hoàn tất.' };
        }
        return { isAvailable: true };
    } catch (error) {
        logger.error(`Error checking video availability: ${error.message}`);
        // Nếu có lỗi API, giả sử video khả dụng để tiếp tục tải
        return { isAvailable: true };
    }
}

// Hàm lấy tiêu đề video từ YouTube API
async function getVideoTitle(videoId) {
    try {
        // Kiểm tra xem có API key không
        if (!process.env.YOUTUBE_API_KEY) {
            logger.warn('YouTube API key not found, using default title');
            return `Video_YouTube_${videoId}`;
        }
        const response = await fetchWithRetry(`https://www.googleapis.com/youtube/v3/videos`, {
            params: {
                part: 'snippet',
                id: videoId,
                key: process.env.YOUTUBE_API_KEY
            }
        });
        const item = response.data.items[0];
        if (item) {
            return item.snippet.title; // Trả về tiêu đề gốc
        }
        return `Video_YouTube_${videoId}`;
    } catch (error) {
        logger.error(`Error fetching video title: ${error.message}`);
        return `Video_YouTube_${videoId}`;
    }
}

// Hàm cắt đoạn văn bản nếu vượt quá giới hạn ký tự
function truncateSubtitleText(text, maxLength = 100) {
    if (!text || typeof text !== 'string') return '';
    const cleanedText = text
        .replace(/<[^>]+>/g, '')
        .replace(/ /g, ' ')
        .replace(/&/g, '&')
        .replace(/</g, '<')
        .replace(/>/g, '>')
        .replace(/"/g, '"')
        .replace(/'/g, "'")
        .replace(/\u200B|\u200C|\u200D|\u200E|\u200F/g, '')
        .replace(/[\x00-\x1F\x7F-\x9F]/g, '')
        .trim();
    return cleanedText.length <= maxLength ? cleanedText : cleanedText.substring(0, maxLength - 3) + '...';
}

// Hàm chuyển đổi phụ đề sang VTT
function arrayToVtt(subtitles) {
    if (!subtitles || !Array.isArray(subtitles) || subtitles.length === 0) return null;
    let vtt = 'WEBVTT\n\n';
    subtitles.forEach((sub, index) => {
        const startMs = sub.startMs ?? sub.start * 1000;
        const endMs = sub.startMs ? startMs + (sub.durationMs ?? 0) : sub.end * 1000;
        const text = (sub.subtitle || sub.text || '').trim();
        if (text && index < subtitles.length - 1) {
            vtt += `${msToTime(startMs)} --> ${msToTime(endMs)}\n${truncateSubtitleText(text)}\n\n`;
        }
    });
    return vtt.trim() === 'WEBVTT' ? null : vtt.trim();
}

// Hàm chuyển đổi phụ đề sang SRT
function arrayToSrt(subtitles) {
    if (!subtitles || !Array.isArray(subtitles) || subtitles.length === 0) return null;
    let srt = '';
    subtitles.forEach((sub, index) => {
        const startMs = sub.startMs ?? sub.start * 1000;
        const endMs = sub.startMs ? startMs + (sub.durationMs ?? 0) : sub.end * 1000;
        const text = (sub.subtitle || sub.text || '').trim();
        if (text) {
            srt += `${index + 1}\n${msToTimeSrt(startMs)} --> ${msToTimeSrt(endMs)}\n${truncateSubtitleText(text)}\n\n`;
        }
    });
    return srt.trim() === '' ? null : srt.trim();
}

// Hàm chuyển đổi phụ đề sang XML
function arrayToXml(subtitles) {
    if (!subtitles || !Array.isArray(subtitles) || subtitles.length === 0) return null;
    let xml = '<?xml version="1.0" encoding="UTF-8"?>\n<transcript>\n';
    subtitles.forEach((sub, index) => {
        const startMs = sub.startMs ?? sub.start * 1000;
        const endMs = sub.startMs ? startMs + (sub.durationMs ?? 0) : sub.end * 1000;
        const text = (sub.subtitle || sub.text || '').trim();
        if (text) {
            xml += `  <text id="${index + 1}" start="${(startMs / 1000).toFixed(3)}" dur="${((endMs - startMs) / 1000).toFixed(3)}">${text}</text>\n`;
        }
    });
    xml += '</transcript>';
    return xml.trim() === '<?xml version="1.0" encoding="UTF-8"?>\n<transcript>\n</transcript>' ? null : xml;
}

// Hàm chuyển đổi phụ đề sang TXT
function arrayToTxt(subtitles) {
    if (!subtitles || !Array.isArray(subtitles) || subtitles.length === 0) return null;
    const text = subtitles
        .filter(sub => (sub.subtitle || sub.text) && (sub.subtitle || sub.text).trim())
        .map(sub => truncateSubtitleText(sub.subtitle || sub.text))
        .join('\n\n');
    return text.trim() === '' ? null : text.trim();
}

// Hàm chuyển đổi thời gian từ milliseconds sang định dạng VTT
function msToTime(ms) {
    const totalSeconds = Math.floor(ms / 1000);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    const milliseconds = ms % 1000;
    return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}.${pad(milliseconds, 3)}`;
}

// Hàm chuyển đổi thời gian từ milliseconds sang định dạng SRT
function msToTimeSrt(ms) {
    const totalSeconds = Math.floor(ms / 1000);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    const milliseconds = ms % 1000;
    return `${pad(hours)}:${pad(minutes)}:${pad(seconds)},${pad(milliseconds, 3)}`;
}

// Hàm bổ sung số 0 cho định dạng thời gian
function pad(num, size = 2) {
    return num.toString().padStart(size, '0');
}

// Hàm chuyển đổi VTT sang SRT
function convertVttToSrt(vttContent) {
    if (!vttContent || typeof vttContent !== 'string') return null;
    try {
        const lines = vttContent.split('\n');
        const srtLines = [];
        let subtitleIndex = 1;
        let currentSubtitle = [];
        for (let i = 0; i < lines.length; i++) {
            const line = lines[i].trim();
            if (line === 'WEBVTT' || line === '') continue;
            const timestampMatch = line.match(/^(\d{2}:\d{2}:\d{2}\.\d{3}) --> (\d{2}:\d{2}:\d{2}\.\d{3})$/);
            if (timestampMatch) {
                if (currentSubtitle.length > 0) {
                    srtLines.push(subtitleIndex.toString());
                    srtLines.push(currentSubtitle[0].replace(/\./g, ','));
                    srtLines.push(...currentSubtitle.slice(1));
                    srtLines.push('');
                    subtitleIndex++;
                }
                currentSubtitle = [line.replace(/\./g, ',')];
            } else if (line && currentSubtitle.length > 0) {
                currentSubtitle.push(line);
            }
        }
        if (currentSubtitle.length > 0) {
            srtLines.push(subtitleIndex.toString());
            srtLines.push(currentSubtitle[0].replace(/\./g, ','));
            srtLines.push(...currentSubtitle.slice(1));
        }
        return srtLines.join('\n') || null;
    } catch (error) {
        logger.error(`Error converting VTT to SRT: ${error.message}`);
        return null;
    }
}

// Hàm trích xuất text từ VTT
function extractTextFromVtt(vttContent) {
    if (!vttContent || typeof vttContent !== 'string') return null;
    try {
        const lines = vttContent.split('\n');
        return lines
            .filter(line => line.trim() && !line.match(/^(WEBVTT|\d{2}:\d{2}:\d{2}\.\d{3} --> \d{2}:\d{2}:\d{2}\.\d{3}|\d+$)/))
            .join('\n')
            .trim() || null;
    } catch (error) {
        logger.error(`Error extracting text from VTT: ${error.message}`);
        return null;
    }
}

// Hàm parse XML phụ đề từ YouTube
function parseXmlSubtitles(xmlContent) {
    try {
        const { JSDOM } = require('jsdom');
        const dom = new JSDOM(`<root>${xmlContent}</root>`);
        const document = dom.window.document;
        const textElements = document.querySelectorAll('text');
        if (textElements.length === 0) return [];
        const subtitles = Array.from(textElements).map(element => {
            const start = parseFloat(element.getAttribute('start') || '0');
            const dur = parseFloat(element.getAttribute('dur') || '5');
            const text = element.textContent.trim() || '';
            return { start, duration: dur, text };
        });
        logger.info(`Parsed ${subtitles.length} subtitles from XML`);
        return subtitles;
    } catch (error) {
        logger.error(`Error parsing XML subtitles: ${error.message}`);
        return [];
    }
}

// Hàm lấy danh sách ngôn ngữ phụ đề khả dụng
async function getAvailableSubtitleLanguages(url) {
    try {
        let ytDlpOutput = '';
        const args = [
            url, '--list-subs', '--skip-download', '--no-check-certificate', '--no-warnings',
            '--prefer-free-formats', '--add-header', 'referer:youtube.com',
            '--add-header', 'user-agent:Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            '--extractor-args', 'youtube:player_client=android',
            '--force-ipv4'
        ];
        const ytDlp = spawn('yt-dlp', args);
        return new Promise((resolve, reject) => {
            ytDlp.stdout.on('data', data => ytDlpOutput += data.toString());
            ytDlp.on('close', code => {
                if (code !== 0) {
                    logger.error(`yt-dlp failed with code ${code}`);
                    return resolve({ manual: [], auto: [] });
                }
                const lines = ytDlpOutput.split('\n');
                const languages = { manual: [], auto: [] };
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
                        const langCode = line.trim().split(/\s+/)[0];
                        if (langCode && langCode.length <= 10) { // Filter out invalid language codes
                            (parsingManual ? languages.manual : languages.auto).push(langCode);
                        }
                    }
                }
                if (languages.manual.length > 0 || languages.auto.length > 0) return resolve(languages);
                resolve({ manual: [], auto: [] });
            });
            ytDlp.on('error', reject);
        });
    } catch (error) {
        logger.error(`Error getting subtitle languages with yt-dlp: ${error.message}`);
        try {
            const info = await ytdl.getInfo(url, { timeout: 30000 });
            const captions = info.player_response.captions;
            if (captions?.playerCaptionsTracklistRenderer) {
                const manual = captions.playerCaptionsTracklistRenderer.captionTracks.map(t => t.languageCode);
                const auto = captions.playerCaptionsTracklistRenderer.translationLanguages.map(t => t.languageCode);
                return { manual, auto };
            }
        } catch (ytdlError) {
            logger.error(`ytdl-core subtitle language fetch failed: ${ytdlError.message}`);
        }
        return { manual: [], auto: [] };
    }
}

// Hàm trả về ngôn ngữ mặc định cố định
function getDefaultLanguage() {
    return 'en';
}

// Hàm chuyển đổi XML sang VTT
function convertXmlToVtt(xmlContent) {
    if (!xmlContent || typeof xmlContent !== 'string') return null;
    try {
        const dom = new JSDOM(`<root>${xmlContent}</root>`);
        const document = dom.window.document;
        const textElements = document.querySelectorAll('text');
        if (textElements.length === 0) return null;
        let vttContent = 'WEBVTT\n\n';
        textElements.forEach(element => {
            const start = parseFloat(element.getAttribute('start') || '0') * 1000;
            const dur = parseFloat(element.getAttribute('dur') || '5') * 1000;
            if (!isNaN(start) && !isNaN(dur)) {
                const endMs = start + dur;
                vttContent += `${msToTime(start)} --> ${msToTime(endMs)}\n${element.textContent.trim()}\n\n`;
            }
        });
        return vttContent.trim() || null;
    } catch (error) {
        logger.error(`Error converting XML to VTT: ${error.message}`);
        return null;
    }
}

// Hàm lấy ID video từ URL
function getYouTubeVideoId(url) {
    if (!url) return null;
    
    // Các pattern để match URL YouTube
    const patterns = [
        /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([a-zA-Z0-9_-]{11})/,
        /youtube\.com\/shorts\/([a-zA-Z0-9_-]{11})/,
        /youtube\.com\/v\/([a-zA-Z0-9_-]{11})/
    ];
    
    for (const pattern of patterns) {
        const match = url.match(pattern);
        if (match && match[1]) {
            // Kiểm tra xem video ID có đúng format không (11 ký tự)
            if (match[1].length === 11) {
                return match[1];
    }
        }
    }
    
    return null;
}

// Xuất khẩu các hàm
module.exports = {
    logger,
    fetchWithRetry,
    checkFFmpeg,
    validateFile,
    cleanFolder,
    sanitizeFileName,
    checkVideoAvailability,
    getVideoTitle,
    truncateSubtitleText,
    arrayToVtt,
    arrayToSrt,
    arrayToXml,
    arrayToTxt,
    msToTime,
    msToTimeSrt,
    pad,
    convertVttToSrt,
    extractTextFromVtt,
    parseXmlSubtitles,
    getAvailableSubtitleLanguages,
    getDefaultLanguage,
    getYouTubeVideoId,
    convertXmlToVtt
};