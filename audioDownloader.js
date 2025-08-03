const { RateLimiterMemory } = require('rate-limiter-flexible');
const fs = require('fs');
const fsPromises = require('fs').promises;
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const ytdl = require('@distube/ytdl-core');
const ffmpeg = require('fluent-ffmpeg');
const checkDiskSpace = require('check-disk-space').default || require('check-disk-space');
const retry = require('async-retry');
const {
    logger,
    fetchWithRetry,
    checkFFmpeg,
    validateFile,
    cleanFolder,
    sanitizeFileName,
    checkVideoAvailability,
    getVideoTitle,
    getYouTubeVideoId
} = require('./utils');
const { spawn } = require('child_process');
const { sendErrorAlert } = require('./mailer');

// Rate Limiter: Giới hạn 30 request/phút cho endpoint tải âm thanh
const audioRateLimiter = new RateLimiterMemory({
    points: 30,
    duration: 60,
});

// Hằng số và cấu hình
const AUDIO_DIR = path.join(__dirname, 'downloads');
const TEMP_DIR = path.join(__dirname, 'temp');

const FFMPEG_AUDIO_OPTIONS = {
    threads: Math.max(1, Math.floor(require('os').cpus().length / 2)),
    audioCodec: 'libmp3lame',
    audioBitrate: '192k',
    audioChannels: 2,
    audioSampleRate: 44100,
    format: 'mp3'
};

const FFMPEG_WAV_OPTIONS = {
    threads: Math.max(1, Math.floor(require('os').cpus().length / 2)),
    audioCodec: 'pcm_s16le',
    audioChannels: 2,
    audioSampleRate: 44100,
    format: 'wav'
};

// Khởi tạo thư mục
async function initializeAudioDirectories() {
    try {
        await fsPromises.mkdir(AUDIO_DIR, { recursive: true });
        await fsPromises.mkdir(TEMP_DIR, { recursive: true });
        await fsPromises.chmod(AUDIO_DIR, 0o755);
        await fsPromises.chmod(TEMP_DIR, 0o755);

        if (process.getuid && process.getuid() === 0) {
            let wwwDataUid = 33;
            try {
                const { execSync } = require('child_process');
                const uidOutput = execSync('id -u www-data', { encoding: 'utf8' }).trim();
                wwwDataUid = parseInt(uidOutput);
            } catch (error) {
                logger.warn('Could not detect www-data UID, using default 33');
            }
            await fsPromises.chown(AUDIO_DIR, wwwDataUid, wwwDataUid);
            await fsPromises.chown(TEMP_DIR, wwwDataUid, wwwDataUid);
        }
    } catch (error) {
        logger.error(`Error initializing audio directories: ${error.message}`);
        throw error;
    }
}

// Tạo file với quyền truy cập
async function createAudioFileWithPermissions(filePath) {
    try {
        const fileHandle = await fsPromises.open(filePath, 'w');
        await fileHandle.chmod(0o644);
        if (process.getuid && process.getuid() === 0) {
            let wwwDataUid = 33;
            try {
                const { execSync } = require('child_process');
                const uidOutput = execSync('id -u www-data', { encoding: 'utf8' }).trim();
                wwwDataUid = parseInt(uidOutput);
            } catch (error) {
                logger.warn('Could not detect www-data UID, using default 33');
            }
            await fileHandle.chown(wwwDataUid, wwwDataUid);
        }
        await fileHandle.close();
    } catch (error) {
        logger.error(`Error creating audio file: ${error.message}`);
        throw error;
    }
}

// Dọn dẹp file tạm
async function cleanupAudioTempFiles() {
    try {
        const files = await fsPromises.readdir(TEMP_DIR);
        let totalSize = 0;
        const now = Date.now();

        for (const file of files) {
            const filePath = path.join(TEMP_DIR, file);
            const stats = await fsPromises.stat(filePath);
            totalSize += stats.size;
            if (now - stats.mtimeMs > 3600000) {
                await fsPromises.unlink(filePath);
            }
        }

        if (totalSize > 1024 * 1024 * 1024) { // Vượt quá 1GB
            const fileStats = files.map(file => ({
                path: path.join(TEMP_DIR, file),
                mtime: fs.statSync(path.join(TEMP_DIR, file)).mtimeMs
            })).sort((a, b) => a.mtime - b.mtime);

            for (const file of fileStats) {
                if (totalSize <= 1024 * 1024 * 1024) break;
                totalSize -= (await fsPromises.stat(file.path)).size;
                await fsPromises.unlink(file.path);
            }
        }
    } catch (error) {
        logger.error(`Error cleaning up temp files: ${error.message}`);
    }
}

initializeAudioDirectories().catch(error => {
    logger.error(`Failed to initialize directories: ${error.message}`);
});

// Lấy thông tin âm thanh
async function getAudioInfo(url) {
    try {
        const info = await ytdl.getInfo(url, { timeout: 30000 });
        const audioFormats = info.formats.filter(format =>
            format.mimeType && format.mimeType.includes('audio')
        );
        return audioFormats.map(format => ({
            itag: format.itag,
            quality: format.audioBitrate || 'Unknown',
            container: format.container,
            mimeType: format.mimeType,
            contentLength: format.contentLength
        }));
    } catch (error) {
        logger.error(`Error getting audio info: ${error.message}`);
        throw error;
    }
}

// Chọn định dạng âm thanh tốt nhất
async function selectBestAudioFormat(url, quality = 'high') {
    try {
        const audioFormats = await getAudioInfo(url);
        if (!audioFormats.length) throw new Error('Không tìm thấy định dạng âm thanh');

        const preferredCodecs = ['opus', 'aac', 'mp3'];
        const sortedFormats = audioFormats.sort((a, b) => {
            const aBitrate = parseInt(a.quality) || 0;
            const bBitrate = parseInt(b.quality) || 0;
            const aCodec = a.mimeType.split(';')[0].split('/')[1];
            const bCodec = b.mimeType.split(';')[0].split('/')[1];
            const aCodecScore = preferredCodecs.indexOf(aCodec) >= 0 ? preferredCodecs.indexOf(aCodec) : 100;
            const bCodecScore = preferredCodecs.indexOf(bCodec) >= 0 ? preferredCodecs.indexOf(bCodec) : 100;
            return (bBitrate - aBitrate) || (aCodecScore - bCodecScore);
        });

        const qualityMap = {
            high: 0,
            medium: Math.floor(sortedFormats.length / 2),
            low: sortedFormats.length - 1
        };
        
        const selectedIndex = qualityMap[quality] || 0;
        return sortedFormats[selectedIndex];
    } catch (error) {
        logger.error(`Error selecting audio format: ${error.message}`);
        throw error;
    }
}

// Tải âm thanh bằng yt-dlp
async function downloadAudioWithYtDlp(url, format, outputPath, downloadProgressMap, downloadId) {
    return retry(async () => {
        return new Promise((resolve, reject) => {
            try {
                // Bước 6: Bắt đầu tải âm thanh (15-85%)
                updateDownloadProgress(downloadId, {
                    progress: 15,
                    stage: 'starting_audio_download',
                    message: 'startingAudioDownload'
                }, downloadProgressMap);

                const { spawn } = require('child_process');
                
                // Đối với WAV, tải về format gốc trước (m4a/opus) sau đó convert
                const downloadFormat = format.toLowerCase() === 'wav' ? 'm4a' : format.toLowerCase();
                
                const child = spawn('yt-dlp', [
                    url,
                    '--extract-audio',
                    '--audio-format', downloadFormat,
                    '--audio-quality', '0',
                    '--output', outputPath,
                    '--no-check-certificate',
                    '--no-warnings',
                    '--prefer-free-formats',
                    '--add-header', 'referer:youtube.com',
                    '--add-header', 'user-agent:Mozilla/5.0',
                    '--progress-template', 'download:%(progress.downloaded_bytes)s/%(progress.total_bytes)s %(progress.eta)s %(progress.speed)s %(progress._percent_str)s'
                ], { stdio: ['pipe', 'pipe', 'pipe'] });

                let currentProgress = 15;
                let lastProgressUpdate = Date.now();
                let errorOutput = '';

                child.stdout.on('data', (data) => {
                    const output = data.toString();
                    logger.debug(`yt-dlp stdout: ${output}`);
                    
                    // Parse progress từ stdout
                    const progressMatch = output.match(/(\d+\.?\d*)%/);
                    if (progressMatch) {
                        const progress = parseFloat(progressMatch[1]);
                        if (progress > currentProgress && Date.now() - lastProgressUpdate > 500) {
                            // Chuyển đổi progress từ 0-100 thành 15-85
                            const mappedProgress = 15 + (progress * 0.7);
                            currentProgress = Math.max(15, Math.min(85, mappedProgress));
                            updateDownloadProgress(downloadId, {
                                progress: currentProgress,
                                stage: 'downloading_audio',
                                message: 'downloadingAudioProgress',
                                progressValue: currentProgress.toFixed(1)
                            }, downloadProgressMap);
                            lastProgressUpdate = Date.now();
                        }
                    }
                });

                child.stderr.on('data', (data) => {
                    const output = data.toString();
                    errorOutput += output;
                    logger.debug(`yt-dlp stderr: ${output}`);
                    
                    // Parse progress từ stderr (yt-dlp thường gửi progress qua stderr)
                    const progressMatch = output.match(/(\d+\.?\d*)%/);
                    if (progressMatch) {
                        const progress = parseFloat(progressMatch[1]);
                        if (progress > currentProgress && Date.now() - lastProgressUpdate > 500) {
                            // Chuyển đổi progress từ 0-100 thành 15-85
                            const mappedProgress = 15 + (progress * 0.7);
                            currentProgress = Math.max(15, Math.min(85, mappedProgress));
                            updateDownloadProgress(downloadId, {
                                progress: currentProgress,
                                stage: 'downloading_audio',
                                message: 'downloadingAudioProgress',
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
                            stage: 'downloading_audio',
                            message: 'downloadingWithSpeed',
                            speed: speed,
                            eta: eta
                        }, downloadProgressMap);
                    }
                });

                child.on('close', (code) => {
                    logger.info(`yt-dlp audio process closed with code: ${code}`);
                    
                    if (code === 0) {
                        // Bước 7: Tải xuống hoàn tất (85-90%)
                        updateDownloadProgress(downloadId, {
                            progress: 85,
                            stage: 'download_completed',
                            message: 'Tải xuống âm thanh hoàn tất, đang xử lý...'
                        }, downloadProgressMap);

                        // Kiểm tra file đã được tạo
                        if (fs.existsSync(outputPath)) {
                            resolve(outputPath);
                        } else {
                            // Tìm file với extension khác
                            const dir = path.dirname(outputPath);
                            const baseName = path.basename(outputPath, path.extname(outputPath));
                            const files = fs.readdirSync(dir);
                            const audioFile = files.find(file => file.startsWith(baseName) && 
                                (file.endsWith('.mp3') || file.endsWith('.m4a') || file.endsWith('.webm') || file.endsWith('.opus')));
                            
                            if (audioFile) {
                                const actualPath = path.join(dir, audioFile);
                                resolve(actualPath);
                            } else {
                                reject(new Error('Không tìm thấy file âm thanh sau khi tải'));
                            }
                        }
                    } else {
                        logger.error(`yt-dlp audio failed with code ${code}, error output: ${errorOutput}`);
                        reject(new Error(`Tải âm thanh thất bại! (Code: ${code}) - ${errorOutput}`));
                    }
                });

                child.on('error', (error) => {
                    logger.error(`yt-dlp audio spawn error: ${error.message}`);
                    reject(new Error(`Lỗi spawn yt-dlp: ${error.message}`));
                });

            } catch (error) {
                logger.error(`Error in downloadAudioWithYtDlp: ${error.message}`);
                reject(new Error(`Tải âm thanh thất bại: ${error.message}`));
            }
        });
    }, {
        retries: 3,
        minTimeout: 1000,
        factor: 2
    });
}

// Xử lý âm thanh với FFmpeg
async function processAudioWithFFmpeg(inputPath, outputPath, format, options = {}, downloadProgressMap, downloadId) {
    const defaultOptions = format === 'wav' ? FFMPEG_WAV_OPTIONS : FFMPEG_AUDIO_OPTIONS;
    const mergedOptions = { ...defaultOptions, ...options };

    logger.info(`FFmpeg processing:`, {
        inputPath: inputPath,
        outputPath: outputPath,
        format: format,
        defaultOptions: defaultOptions,
        mergedOptions: mergedOptions
    });

    return new Promise((resolve, reject) => {
        const command = ffmpeg()
            .input(inputPath);
        
        // Xử lý khác nhau cho WAV và MP3
        if (format === 'wav') {
            // Cho WAV: sử dụng outputOptions thay vì fluent-ffmpeg methods
            const wavOptions = [
                '-ar', '44100',        // Sample rate
                '-ac', '2',           // Audio channels (stereo)
                '-sample_fmt', 's16',  // Sample format (16-bit)
                '-threads', mergedOptions.threads.toString()
            ];
            
            logger.info(`WAV conversion options:`, wavOptions);
            command.outputOptions(wavOptions);
        } else {
            // Cho MP3: sử dụng fluent-ffmpeg methods
            logger.info(`MP3 conversion options:`, {
                audioCodec: mergedOptions.audioCodec,
                audioBitrate: mergedOptions.audioBitrate,
                audioChannels: mergedOptions.audioChannels,
                audioSampleRate: mergedOptions.audioSampleRate
            });
            
            command
                .audioCodec(mergedOptions.audioCodec)
                .audioBitrate(mergedOptions.audioBitrate)
                .audioChannels(mergedOptions.audioChannels)
                .audioFrequency(mergedOptions.audioSampleRate)
                .outputOptions(['-threads', mergedOptions.threads.toString()]);
        }
        
        command
            .on('progress', (progress) => {
                if (downloadProgressMap && downloadId) {
                    const ffmpegProgress = 90 + Math.round((progress.percent || 0) * 0.05);
                    updateDownloadProgress(downloadId, {
                        progress: Math.min(95, ffmpegProgress),
                        stage: 'processing_audio',
                        message: `Đang xử lý âm thanh... (${ffmpegProgress.toFixed(1)}%)`
                    }, downloadProgressMap);
                }
            })
            .on('end', () => {
                logger.info(`FFmpeg conversion completed successfully: ${outputPath}`);
                resolve(outputPath);
            })
            .on('error', (err) => {
                logger.error(`FFmpeg conversion failed:`, {
                    error: err.message,
                    inputPath: inputPath,
                    outputPath: outputPath,
                    format: format
                });
                reject(err);
            })
            .save(outputPath);
    });
}

// Cập nhật tiến trình tải
function updateDownloadProgress(downloadId, data, downloadProgressMap) {
    const prev = downloadProgressMap.get(downloadId) || {};
    downloadProgressMap.set(downloadId, { ...prev, ...data });
    console.log('[updateDownloadProgress]', downloadId, downloadProgressMap.get(downloadId));
}

// Kiểm tra dung lượng đĩa
async function checkDiskSpaceBeforeDownload() {
    const space = await checkDiskSpace(__dirname);
    if (space.free < 100 * 1024 * 1024) {
        throw new Error('Không đủ dung lượng đĩa');
    }
}

// Xử lý yêu cầu tải âm thanh
async function handleAudioDownload(req, res, downloadProgressMap) {
    const { url, platform, audioFormat = 'mp3', quality = 'high', bitrate } = req.body;
    if (!url || !platform) {
        return res.status(400).json({ error: 'Thiếu thông tin cần thiết (url, platform)' });
    }

    // Chỉ cho phép mp3 hoặc wav
    const allowedFormats = ['mp3', 'wav'];
    if (!allowedFormats.includes(audioFormat.toLowerCase())) {
        return res.status(400).json({ error: 'Định dạng âm thanh không hợp lệ. Chỉ hỗ trợ mp3 hoặc wav.' });
    }

    const downloadId = uuidv4();
    
    // Bước 1: Khởi tạo (0-5%)
                    updateDownloadProgress(downloadId, {
                    progress: 0,
                    stage: 'initializing',
                    message: 'initializingAudioDownload'
                }, downloadProgressMap);
    
    res.json({ downloadId, message: 'Đang tải, vui lòng chờ...' });

    try {
        // Bước 2: Kiểm tra dung lượng đĩa (5-8%)
                        updateDownloadProgress(downloadId, {
                    progress: 5,
                    stage: 'checking_disk_space',
                    message: 'checkingDiskSpaceAudio'
                }, downloadProgressMap);
        
        await checkDiskSpaceBeforeDownload();
        
        // Bước 3: Lấy thông tin video (8-10%)
        updateDownloadProgress(downloadId, {
            progress: 8,
            stage: 'checking_video_info',
            message: 'gettingVideoInfoAudio'
        }, downloadProgressMap);

        // Lấy tiêu đề video và chuẩn hóa tên file
        let videoTitle = await getVideoTitle(getYouTubeVideoId(url));
        if (!videoTitle || videoTitle.trim() === '') {
            videoTitle = `Audio_${downloadId}`;
        }
        // const sanitizedTitle = sanitizeFileName(videoTitle);
        const safeTitle = toSafeFilename(videoTitle);
        const fileName = `${safeTitle}.${audioFormat}`;
        const outputDir = path.join(__dirname, 'downloads');
        const outputPath = path.join(outputDir, fileName);

        logger.info(`Audio download request:`, {
            url,
            platform,
            audioFormat,
            quality,
            bitrate,
            fileName,
            outputPath
        });

        // Đảm bảo thư mục output và temp tồn tại
        if (!fs.existsSync(outputDir)) {
            await fsPromises.mkdir(outputDir, { recursive: true });
        }
        if (!fs.existsSync(TEMP_DIR)) {
            await fsPromises.mkdir(TEMP_DIR, { recursive: true });
        }

        // Bước 4: Chuẩn bị tải xuống (10-12%)
        updateDownloadProgress(downloadId, {
            progress: 10,
            stage: 'preparing_download',
            message: 'Đang chuẩn bị tải xuống...'
        }, downloadProgressMap);

        // Bước 5: Chọn định dạng (12-15%)
        updateDownloadProgress(downloadId, {
            progress: 12,
            stage: 'selecting_format',
            message: 'Đang chọn định dạng âm thanh...'
        }, downloadProgressMap);

        // Tải về file tạm với format phù hợp
        const downloadFormat = audioFormat.toLowerCase() === 'wav' ? 'm4a' : audioFormat.toLowerCase();
        const tempFileName = `${downloadId}.${downloadFormat}`;
        const tempPath = path.join(TEMP_DIR, tempFileName);
        
        logger.info(`Download configuration:`, {
            requestedFormat: audioFormat,
            downloadFormat: downloadFormat,
            tempFileName: tempFileName,
            tempPath: tempPath,
            finalOutputPath: outputPath
        });
        
        await downloadAudioWithYtDlp(url, downloadFormat, tempPath, downloadProgressMap, downloadId);

        // Bước 8: Xử lý âm thanh (90-95%)
        updateDownloadProgress(downloadId, {
            progress: 90,
            stage: 'processing_audio',
            message: 'Đang xử lý âm thanh...'
        }, downloadProgressMap);

        // Tìm file thực tế vừa tải về
        let actualDownloadedPath = tempPath;
        if (!fs.existsSync(tempPath)) {
            // Tìm file với tên khác trong thư mục temp
            const tempDirFiles = await fsPromises.readdir(TEMP_DIR);
            const foundFile = tempDirFiles.find(f => f.startsWith(downloadId) && 
                (f.endsWith('.mp3') || f.endsWith('.m4a') || f.endsWith('.webm') || f.endsWith('.opus')));
            
            if (!foundFile) {
                throw new Error('Không tìm thấy file âm thanh sau khi tải');
            }
            actualDownloadedPath = path.join(TEMP_DIR, foundFile);
        }

        logger.info(`Found downloaded file: ${actualDownloadedPath}`);

        // Convert hoặc rename về tên chuẩn hóa
        logger.info(`Processing audio file:`, {
            audioFormat: audioFormat,
            actualDownloadedPath: actualDownloadedPath,
            outputPath: outputPath,
            isWav: audioFormat.toLowerCase() === 'wav',
            isMp3: audioFormat.toLowerCase() === 'mp3'
        });
        
        if (audioFormat.toLowerCase() === 'wav') {
            // Convert sang WAV bằng FFmpeg command line trực tiếp
            logger.info(`Converting ${actualDownloadedPath} to WAV format: ${outputPath}`);
            logger.info(`Input file exists: ${fs.existsSync(actualDownloadedPath)}`);
            logger.info(`Input file size: ${fs.existsSync(actualDownloadedPath) ? fs.statSync(actualDownloadedPath).size : 'N/A'} bytes`);
            
            try {
                await convertToWavDirectly(actualDownloadedPath, outputPath, downloadProgressMap, downloadId);
                
                logger.info(`WAV conversion completed. Output file exists: ${fs.existsSync(outputPath)}`);
                logger.info(`Output file size: ${fs.existsSync(outputPath) ? fs.statSync(outputPath).size : 'N/A'} bytes`);
            } catch (error) {
                logger.error(`WAV conversion failed, trying fallback method:`, error.message);
                
                // Fallback: thử với processAudioWithFFmpeg
                logger.info(`Trying fallback FFmpeg method...`);
                await processAudioWithFFmpeg(actualDownloadedPath, outputPath, 'wav', bitrate ? { audioBitrate: bitrate } : {}, downloadProgressMap, downloadId);
                
                logger.info(`Fallback WAV conversion completed. Output file exists: ${fs.existsSync(outputPath)}`);
                logger.info(`Output file size: ${fs.existsSync(outputPath) ? fs.statSync(outputPath).size : 'N/A'} bytes`);
            }
        } else if (audioFormat.toLowerCase() === 'mp3') {
            if (!actualDownloadedPath.endsWith('.mp3')) {
                // Convert sang MP3 nếu cần
                logger.info(`Converting ${actualDownloadedPath} to MP3 format: ${outputPath}`);
                await processAudioWithFFmpeg(actualDownloadedPath, outputPath, 'mp3', bitrate ? { audioBitrate: bitrate } : {}, downloadProgressMap, downloadId);
            } else {
                // Rename nếu đã là MP3
                logger.info(`Renaming ${actualDownloadedPath} to ${outputPath}`);
                await fsPromises.rename(actualDownloadedPath, outputPath);
            }
        }

        // Xóa file tạm sau khi xử lý
        try {
            if (fs.existsSync(actualDownloadedPath) && actualDownloadedPath !== outputPath) {
                await fsPromises.unlink(actualDownloadedPath);
                logger.info(`Cleaned up temp file: ${actualDownloadedPath}`);
            }
        } catch (cleanupError) {
            logger.warn(`Failed to cleanup temp file: ${cleanupError.message}`);
        }

        // Bước 9: Hoàn tất (95-100%)
        updateDownloadProgress(downloadId, {
            progress: 95,
            stage: 'finalizing',
            message: 'Đang hoàn tất...'
        }, downloadProgressMap);

        // Kiểm tra file cuối cùng
        const finalFileExists = fs.existsSync(outputPath);
        const finalFileSize = finalFileExists ? fs.statSync(outputPath).size : 0;
        const finalFileExtension = path.extname(outputPath);
        
        logger.info(`Final result:`, {
            outputPath: outputPath,
            fileName: fileName,
            fileExists: finalFileExists,
            fileSize: finalFileSize,
            fileExtension: finalFileExtension,
            requestedFormat: audioFormat,
            downloadUrl: `/downloads/${encodeURIComponent(fileName)}`
        });

        updateDownloadProgress(downloadId, {
            progress: 100,
            stage: 'completed',
            message: 'Tải âm thanh hoàn tất!',
            downloadUrl: `/downloads/${encodeURIComponent(fileName)}`,
            fileName: fileName
        }, downloadProgressMap);
        
        // Ghi log analytics download_audio
        try {
          const analyticsPath = path.join(__dirname, 'logs', 'analytics.json');
          let analytics = [];
          try { analytics = JSON.parse(fs.readFileSync(analyticsPath, 'utf8')); } catch {}
          analytics.push({
            action: 'download_audio',
            time: new Date().toISOString(),
            ip: req.ip,
            userAgent: req.headers['user-agent'] || ''
          });
          fs.writeFileSync(analyticsPath, JSON.stringify(analytics, null, 2));
        } catch (e) { logger.warn('Không thể ghi log analytics download_audio: ' + e.message); }

    } catch (error) {
        logger.error(`Audio download error: ${error.message}`, { error: error.stack, url, platform, audioFormat });
        // Gửi email cảnh báo lỗi
        // await sendErrorAlert(
        //     'Y2TubeX: Lỗi tải âm thanh',
        //     `Chi tiết lỗi:\n${error.message}\nStack: ${error.stack}\nURL: ${url || ''}\nThời gian: ${new Date().toLocaleString()}`
        // );
        updateDownloadProgress(downloadId, {
            progress: 100,
            stage: 'error',
            message: 'Lỗi tải âm thanh!',
            error: error.message
        }, downloadProgressMap);
    }
}

// Convert sang WAV sử dụng command line trực tiếp
async function convertToWavDirectly(inputPath, outputPath, downloadProgressMap, downloadId) {
    return new Promise((resolve, reject) => {
        const { spawn } = require('child_process');
        
        logger.info(`Converting to WAV using direct command: ffmpeg -i "${inputPath}" -ar 44100 -ac 2 -sample_fmt s16 "${outputPath}"`);
        
        const ffmpegProcess = spawn('ffmpeg', [
            '-i', inputPath,
            '-ar', '44100',
            '-ac', '2', 
            '-sample_fmt', 's16',
            '-y', // Overwrite output file
            outputPath
        ], { stdio: ['pipe', 'pipe', 'pipe'] });

        let errorOutput = '';
        let progressOutput = '';

        ffmpegProcess.stderr.on('data', (data) => {
            const output = data.toString();
            errorOutput += output;
            progressOutput += output;
            
            // Parse progress từ FFmpeg output
            const timeMatch = output.match(/time=(\d{2}):(\d{2}):(\d{2})\.(\d{2})/);
            if (timeMatch && downloadProgressMap && downloadId) {
                const hours = parseInt(timeMatch[1]);
                const minutes = parseInt(timeMatch[2]);
                const seconds = parseInt(timeMatch[3]);
                const centiseconds = parseInt(timeMatch[4]);
                
                const totalSeconds = hours * 3600 + minutes * 60 + seconds + centiseconds / 100;
                // Giả sử file có độ dài khoảng 3-5 phút, tính progress tương đối
                const estimatedDuration = 240; // 4 phút
                const progress = Math.min(95, 90 + (totalSeconds / estimatedDuration) * 5);
                
                updateDownloadProgress(downloadId, {
                    progress: progress,
                    stage: 'processing_audio',
                    message: `Đang xử lý âm thanh... (${progress.toFixed(1)}%)`
                }, downloadProgressMap);
            }
        });

        ffmpegProcess.on('close', (code) => {
            if (code === 0) {
                logger.info(`Direct FFmpeg WAV conversion completed successfully: ${outputPath}`);
                resolve(outputPath);
            } else {
                logger.error(`Direct FFmpeg WAV conversion failed with code ${code}:`, errorOutput);
                reject(new Error(`FFmpeg conversion failed with code ${code}: ${errorOutput}`));
            }
        });

        ffmpegProcess.on('error', (error) => {
            logger.error(`Direct FFmpeg process error:`, error);
            reject(error);
        });
    });
}

// Định nghĩa lại hàm toSafeFilename giống subtitleDownloader.js/videoDownloader.js
function toSafeFilename(title) {
    if (!title) return 'Unknown';
    // Loại bỏ ký tự đặc biệt, giữ lại tiếng Việt không dấu, viết hoa chữ cái đầu mỗi từ, không có dấu chấm ở giữa
    let safe = title.normalize('NFD').replace(/\p{Diacritic}/gu, '');
    safe = safe.replace(/[^\p{L}\p{N}\s]/gu, ''); // Chỉ giữ lại chữ, số, khoảng trắng
    safe = safe.replace(/\s+/g, ' ').trim(); // Rút gọn khoảng trắng
    safe = safe.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
    safe = `[Y2TubeX.com] ${safe}`;
    return safe;
}

module.exports = {
    handleAudioDownload,
    getAudioInfo,
    selectBestAudioFormat,
    downloadAudioWithYtDlp,
    processAudioWithFFmpeg,
    cleanupAudioTempFiles,
    convertToWavDirectly
};