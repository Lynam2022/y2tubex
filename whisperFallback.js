const { exec } = require('child_process');
const fs = require('fs');
const path = require('path');
const { logger } = require('./utils');

/**
 * Tải audio từ video YouTube bằng yt-dlp
 * @param {string} url - URL video YouTube
 * @param {string} outputDir - Thư mục lưu file audio
 * @param {string} filename - Tên file (không có extension)
 * @returns {Promise<string>} - Đường dẫn file audio đã tải
 */
async function downloadAudio(url, outputDir, filename) {
    return new Promise((resolve, reject) => {
        // Ưu tiên tải audio chất lượng cao (m4a, mp3)
        const cmd = `yt-dlp --extract-audio --audio-format m4a --audio-quality 0 --no-check-certificate --add-header "referer:youtube.com" --add-header "user-agent:Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36" --extractor-args "youtube:player_client=android" --force-ipv4 -o "${path.join(outputDir, filename)}.%(ext)s" "${url}"`;
        
        logger.info(`[WHISPER] Downloading audio: ${cmd}`);
        
        exec(cmd, (error, stdout, stderr) => {
            if (error) {
                logger.error(`[WHISPER] Audio download failed: ${error.message}`);
                reject(error);
                return;
            }
            
            logger.info(`[WHISPER] Audio download completed`);
            logger.debug(`[WHISPER] STDOUT: ${stdout}`);
            if (stderr) logger.debug(`[WHISPER] STDERR: ${stderr}`);
            
            // Tìm file audio đã tải
            const files = fs.readdirSync(outputDir);
            const audioFile = files.find(file => 
                file.startsWith(filename) && 
                (file.endsWith('.m4a') || file.endsWith('.mp3') || file.endsWith('.webm'))
            );
            
            if (audioFile) {
                const audioPath = path.join(outputDir, audioFile);
                logger.info(`[WHISPER] Found audio file: ${audioPath}`);
                resolve(audioPath);
            } else {
                reject(new Error('Audio file not found after download'));
            }
        });
    });
}

/**
 * Chạy Whisper để sinh phụ đề từ file audio
 * @param {string} audioPath - Đường dẫn file audio
 * @param {string} outputPrefix - Prefix cho file output (không có extension)
 * @param {string} lang - Ngôn ngữ (optional, auto-detect nếu không set)
 * @returns {Promise<Object>} - Thông tin các file phụ đề đã tạo
 */
async function runWhisper(audioPath, outputPrefix, lang = null) {
    return new Promise((resolve, reject) => {
        const langArg = lang ? `--lang ${lang}` : '';
        const cmd = `python whisper_transcribe.py --audio "${audioPath}" --output "${outputPrefix}" ${langArg}`;
        
        logger.info(`[WHISPER] Running Whisper: ${cmd}`);
        
        exec(cmd, (error, stdout, stderr) => {
            if (error) {
                logger.error(`[WHISPER] Whisper failed: ${error.message}`);
                reject(error);
                return;
            }
            
            logger.info(`[WHISPER] Whisper completed successfully`);
            logger.debug(`[WHISPER] STDOUT: ${stdout}`);
            if (stderr) logger.debug(`[WHISPER] STDERR: ${stderr}`);
            
            // Kiểm tra các file đã tạo
            const outputDir = path.dirname(outputPrefix);
            const baseName = path.basename(outputPrefix);
            const files = fs.readdirSync(outputDir);
            
            const result = {
                vtt: null,
                srt: null,
                txt: null
            };
            
            files.forEach(file => {
                if (file.startsWith(baseName)) {
                    if (file.endsWith('.vtt')) {
                        result.vtt = path.join(outputDir, file);
                    } else if (file.endsWith('.srt')) {
                        result.srt = path.join(outputDir, file);
                    } else if (file.endsWith('.txt')) {
                        result.txt = path.join(outputDir, file);
                    }
                }
            });
            
            logger.info(`[WHISPER] Generated files: VTT=${result.vtt}, SRT=${result.srt}, TXT=${result.txt}`);
            resolve(result);
        });
    });
}

/**
 * Fallback chính: Tải audio và sinh phụ đề bằng Whisper
 * @param {string} url - URL video YouTube
 * @param {string} targetLanguage - Ngôn ngữ mục tiêu
 * @param {string} formatPreference - Định dạng ưu tiên (vtt, srt, txt)
 * @param {string|null} outputFileName - Tên file đầu ra (không extension, không thư mục), nếu null sẽ dùng whisper_generated_TIMESTAMP
 * @returns {Promise<Object>} - Thông tin file phụ đề và download URL
 */
async function whisperFallback(url, targetLanguage, formatPreference = 'vtt', outputFileName = null) {
    const tempDir = path.join(__dirname, 'temp');
    const subtitlesDir = path.join(__dirname, 'subtitles');
    
    // Tạo thư mục nếu chưa có
    if (!fs.existsSync(tempDir)) {
        fs.mkdirSync(tempDir, { recursive: true });
    }
    if (!fs.existsSync(subtitlesDir)) {
        fs.mkdirSync(subtitlesDir, { recursive: true });
    }
    
    const timestamp = Date.now();
    const audioFilename = `whisper_audio_${timestamp}`;
    const whisperOutputPrefix = path.join(tempDir, `whisper_output_${timestamp}`);
    
    try {
        // Bước 1: Tải audio
        logger.info(`[WHISPER] Starting fallback for URL: ${url}`);
        const audioPath = await downloadAudio(url, tempDir, audioFilename);
        
        // Bước 2: Chạy Whisper
        const whisperResult = await runWhisper(audioPath, whisperOutputPrefix, targetLanguage);
        
        // Bước 3: Di chuyển file phụ đề vào thư mục subtitles
        const finalFiles = {};
        // Nếu có outputFileName thì dùng, không thì dùng whisper_generated_TIMESTAMP
        const baseName = outputFileName ? outputFileName : `whisper_generated_${timestamp}`;
        
        if (whisperResult.vtt) {
            const finalVttPath = path.join(subtitlesDir, `${baseName}.${targetLanguage}.vtt`);
            fs.copyFileSync(whisperResult.vtt, finalVttPath);
            finalFiles.vtt = {
                path: finalVttPath,
                downloadUrl: `/subtitles/${encodeURIComponent(path.basename(finalVttPath))}`
            };
        }
        
        if (whisperResult.srt) {
            const finalSrtPath = path.join(subtitlesDir, `${baseName}.${targetLanguage}.srt`);
            fs.copyFileSync(whisperResult.srt, finalSrtPath);
            finalFiles.srt = {
                path: finalSrtPath,
                downloadUrl: `/subtitles/${encodeURIComponent(path.basename(finalSrtPath))}`
            };
        }
        
        if (whisperResult.txt) {
            const finalTxtPath = path.join(subtitlesDir, `${baseName}.${targetLanguage}.txt`);
            fs.copyFileSync(whisperResult.txt, finalTxtPath);
            finalFiles.txt = {
                path: finalTxtPath,
                downloadUrl: `/subtitles/${encodeURIComponent(path.basename(finalTxtPath))}`
            };
        }
        
        // Bước 4: Dọn dẹp file tạm
        try {
            if (fs.existsSync(audioPath)) fs.unlinkSync(audioPath);
            if (whisperResult.vtt) fs.unlinkSync(whisperResult.vtt);
            if (whisperResult.srt) fs.unlinkSync(whisperResult.srt);
            if (whisperResult.txt) fs.unlinkSync(whisperResult.txt);
        } catch (cleanupError) {
            logger.warn(`[WHISPER] Cleanup warning: ${cleanupError.message}`);
        }
        
        // Trả về file theo format ưu tiên
        const preferredFile = finalFiles[formatPreference] || finalFiles.vtt || finalFiles.srt || finalFiles.txt;
        
        if (!preferredFile) {
            throw new Error('No subtitle files generated by Whisper');
        }
        
        logger.info(`[WHISPER] Fallback completed successfully: ${preferredFile.path}`);
        
        return {
            success: true,
            fileName: path.basename(preferredFile.path),
            downloadUrl: preferredFile.downloadUrl,
            message: `Đã tạo phụ đề bằng AI (Whisper) cho ngôn ngữ ${targetLanguage}`,
            isWhisperGenerated: true,
            availableFormats: Object.keys(finalFiles)
        };
        
    } catch (error) {
        logger.error(`[WHISPER] Fallback failed: ${error.message}`);
        
        // Dọn dẹp file tạm nếu có lỗi
        try {
            const files = fs.readdirSync(tempDir);
            files.forEach(file => {
                if (file.includes(audioFilename) || file.includes(`whisper_output_${timestamp}`)) {
                    fs.unlinkSync(path.join(tempDir, file));
                }
            });
        } catch (cleanupError) {
            logger.warn(`[WHISPER] Cleanup error: ${cleanupError.message}`);
        }
        
        throw error;
    }
}

module.exports = {
    whisperFallback,
    downloadAudio,
    runWhisper
}; 