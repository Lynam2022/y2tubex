document.addEventListener('DOMContentLoaded', () => {
    const videoUrlInput = document.getElementById('videoUrl');
    const fetchBtn = document.getElementById('fetchBtn');
    const downloadVideoBtn = document.getElementById('downloadVideoBtn');
    const downloadAudioBtn = document.getElementById('downloadAudioBtn');
    const copyTitleBtn = document.getElementById('copyTitleBtn');
    const resultDiv = document.getElementById('result');
    const platformIcon = document.getElementById('platformIcon');
    const contentPreview = document.getElementById('contentPreview');
    const thumbnail = document.getElementById('thumbnail');
    const title = document.getElementById('title');
    const downloadThumbnailBtn = document.getElementById('downloadThumbnailBtn');
    const thumbnailResolutions = document.getElementById('thumbnailResolutions');
    const thumbnailList = document.querySelector('.thumbnail-list');
    const downloadSubtitleBtn = document.getElementById('downloadSubtitleBtn');
    const subtitleLanguage = document.getElementById('subtitleLanguage');
    const subtitleFormat = document.getElementById('subtitleFormat');

    let selectedThumbnail = null;
    let currentVideoId = null;

    // Hàm helper hiển thị thông báo lỗi bằng Bootstrap Modal
    function showErrorModal(titleKey, messageKey) {
        const modalTitle = document.getElementById('errorModalTitle');
        const modalMessage = document.getElementById('errorModalMessage');
        if (modalTitle) modalTitle.textContent = window.languageManager ? window.languageManager.t(titleKey) : titleKey;
        if (modalMessage) modalMessage.textContent = window.languageManager ? window.languageManager.t(messageKey) : messageKey;
        const errorModal = new bootstrap.Modal(document.getElementById('errorModal'));
        errorModal.show();
    }

    // Hàm helper hiển thị thông báo thành công với download link
    function showSuccessModal(title, message, downloadUrl) {
        // Tạo modal HTML động
        const modalHtml = `
            <div class="modal fade" id="successModal" tabindex="-1">
                <div class="modal-dialog">
                    <div class="modal-content">
                        <div class="modal-header bg-success text-white">
                            <h5 class="modal-title">${window.languageManager ? window.languageManager.t(title) : title}</h5>
                            <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
                        </div>
                        <div class="modal-body">
                            <p>${window.languageManager ? window.languageManager.t(message) : message}</p>
                        </div>
                        <div class="modal-footer">
                            <button type="button" class="btn btn-secondary" data-bs-dismiss="modal" data-i18n="closeBtn">${window.languageManager ? window.languageManager.t('closeBtn') : 'Đóng'}</button>
                            <a href="${downloadUrl}" class="btn btn-success" download>
                                <i class="fas fa-download"></i> <span data-i18n="downloadBtn">${window.languageManager ? window.languageManager.t('downloadBtn') : 'Tải xuống'}</span>
                            </a>
                        </div>
                    </div>
                </div>
            </div>
        `;
        
        // Xóa modal cũ nếu có
        const oldModal = document.getElementById('successModal');
        if (oldModal) {
            oldModal.remove();
        }
        
        // Thêm modal mới vào body
        document.body.insertAdjacentHTML('beforeend', modalHtml);
        
        // Hiển thị modal
        const successModal = new bootstrap.Modal(document.getElementById('successModal'));
        successModal.show();
        
        // Xóa modal khi đóng và clear quảng cáo ngoài modal
        document.getElementById('successModal').addEventListener('hidden.bs.modal', function() {
            clearModalAds();
            this.remove();
        });
    }

    // Logger cho frontend
    const logger = {
        debug: (message) => {
            if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
                console.log(`[DEBUG] ${message}`);
            }
        },
        info: (message) => console.log(`[INFO] ${message}`),
        warn: (message) => console.warn(`[WARN] ${message}`),
        error: (message) => console.error(`[ERROR] ${message}`)
    };

    // Helper: render ad HTML cho modal
    function renderAd(ad) {
      let style = '';
      if (ad.width) style += `width:${ad.width};`;
      if (ad.height) style += `height:${ad.height};`;
      return `<div style="${style}">${ad.html}</div>`;
    }

    // Chèn quảng cáo vào modal với hiệu ứng mượt
    function insertModalAds(ads) {
      if (window.innerWidth < 992) return; // Chỉ PC
      
      // Helper: check if ad should be displayed based on device
      function shouldDisplayAd(ad) {
        if (!ad.display || ad.display === 'all') return true;
        const isMobile = window.innerWidth < 992; // Bootstrap lg breakpoint
        return (ad.display === 'mobile' && isMobile) || (ad.display === 'desktop' && !isMobile);
      }
      
      const modalHeaderAd = ads.find(a => (a.positions.includes('modal_header') || a.positions.includes('header')) && shouldDisplayAd(a));
      const modalFooterAd = ads.find(a => (a.positions.includes('modal_footer') || a.positions.includes('footer')) && shouldDisplayAd(a));
      const modalLeftAd = ads.find(a => (a.positions.includes('modal_left') || a.positions.includes('left')) && shouldDisplayAd(a));
      const modalRightAd = ads.find(a => (a.positions.includes('modal_right') || a.positions.includes('right')) && shouldDisplayAd(a));
      
      // Helper for smooth show
      function showAd(el, adHtml) {
        el.innerHTML = adHtml;
        el.style.opacity = 0;
        el.style.display = 'block';
        setTimeout(() => { el.style.transition = 'opacity 0.4s'; el.style.opacity = 1; }, 10);
      }
      function hideAd(el) {
        el.style.transition = 'opacity 0.4s';
        el.style.opacity = 0;
        setTimeout(() => { el.innerHTML = ''; el.style.display = 'none'; }, 400);
      }
      document.querySelectorAll('.modal-ad-header').forEach(el => {
        if (modalHeaderAd) showAd(el, renderAd(modalHeaderAd));
        else hideAd(el);
      });
      document.querySelectorAll('.modal-ad-footer').forEach(el => {
        if (modalFooterAd) showAd(el, renderAd(modalFooterAd));
        else hideAd(el);
      });
      document.querySelectorAll('.modal-ad-left').forEach(el => {
        if (modalLeftAd) showAd(el, renderAd(modalLeftAd));
        else hideAd(el);
      });
      document.querySelectorAll('.modal-ad-right').forEach(el => {
        if (modalRightAd) showAd(el, renderAd(modalRightAd));
        else hideAd(el);
      });
    }
    function clearModalAds() {
      document.querySelectorAll('.modal-ad').forEach(el => {
        el.style.transition = 'opacity 0.4s';
        el.style.opacity = 0;
        setTimeout(() => { el.innerHTML = ''; el.style.display = 'none'; }, 400);
      });
    }
    let cachedAds = null;

    // Hàm helper hiển thị popup tiến trình
    function showProgressModal(title) {
        const progressModalTitle = document.getElementById('progressModalTitle');
        if (progressModalTitle) {
            progressModalTitle.textContent = window.languageManager ? window.languageManager.t(title) : title;
        }
        
        const progressModal = new bootstrap.Modal(document.getElementById('progressModal'));
        progressModal.show();
        
        // Reset progress khi mở modal
        updateProgress(0, window.languageManager ? window.languageManager.t('preparing') : 'Đang chuẩn bị...');
        
        // Chèn quảng cáo động vào modal (PC)
        if (window.innerWidth >= 992) {
          if (cachedAds) insertModalAds(cachedAds);
          else fetch('/api/admin/public-ads').then(res => res.json()).then(ads => {
            cachedAds = ads;
            insertModalAds(ads);
          });
        }
        // Khi modal hide, xóa quảng cáo
        const modalEl = document.getElementById('progressModal');
        modalEl.addEventListener('hidden.bs.modal', clearModalAds, { once: true });
        
        logger.debug(`Progress modal opened with title: ${title}`);
        return progressModal;
    }

    // Hàm helper cập nhật tiến trình
    function updateProgress(progress, status) {
        const progressBar = document.getElementById('progressBar');
        const progressText = document.getElementById('progressText');
        const progressStatus = document.getElementById('progressStatus');
        
        // Kiểm tra null safety
        if (!progressBar || !progressText || !progressStatus) {
            console.warn('Progress elements not found:', { progressBar: !!progressBar, progressText: !!progressText, progressStatus: !!progressStatus });
            return;
        }
        
        logger.debug(`Updating progress: ${progress}% - ${status}`);
        
        // Cập nhật progress bar với animation mượt mà
        progressBar.style.width = `${progress}%`;
        progressText.textContent = `${progress.toFixed(1)}%`;
        
        // Hiển thị status với icon tương ứng
        let statusIcon = '';
        if (status.includes('khởi tạo')) statusIcon = '🚀';
        else if (status.includes('kiểm tra')) statusIcon = '🔍';
        else if (status.includes('tải')) statusIcon = '⬇️';
        else if (status.includes('xử lý') || status.includes('ghép')) statusIcon = '⚙️';
        else if (status.includes('hoàn tất')) statusIcon = '✅';
        else if (status.includes('lỗi')) statusIcon = '❌';
        else if (status.includes('ytdlp')) statusIcon = '🔧';
        else if (status.includes('ytdl-core')) statusIcon = '📡';
        else if (status.includes('extractor')) statusIcon = '🔍';
        else if (status.includes('chuyển đổi')) statusIcon = '🔄';
        else if (status.includes('dọn dẹp')) statusIcon = '🧹';
        else statusIcon = '⏳';
        
        progressStatus.innerHTML = `${statusIcon} ${status}`;
        
        // Thêm class cho progress bar dựa trên progress
        progressBar.className = 'progress-bar progress-bar-striped progress-bar-animated';
        if (progress >= 100) {
            progressBar.classList.add('bg-success');
        } else if (progress >= 75) {
            progressBar.classList.add('bg-info');
        } else if (progress >= 50) {
            progressBar.classList.add('bg-primary');
        } else if (progress >= 25) {
            progressBar.classList.add('bg-warning');
        } else {
            progressBar.classList.add('bg-secondary');
        }
    }

    // Hàm helper hiển thị popup download
    function showDownloadModal(title, message, downloadCallback) {
        const downloadModalTitle = document.getElementById('downloadModalTitle');
        const downloadModalMessage = document.getElementById('downloadModalMessage');
        
        if (downloadModalTitle) downloadModalTitle.textContent = window.languageManager ? window.languageManager.t(title) : title;
        if (downloadModalMessage) downloadModalMessage.textContent = window.languageManager ? window.languageManager.t(message) : message;
        
        const downloadModal = new bootstrap.Modal(document.getElementById('downloadModal'), {
            backdrop: 'static', // Không đóng khi click bên ngoài
            keyboard: false // Không đóng khi nhấn ESC
        });
        
        const downloadBtn = document.getElementById('downloadConfirmBtn');
        
        // Xóa event listener cũ nếu có
        const newDownloadBtn = downloadBtn.cloneNode(true);
        downloadBtn.parentNode.replaceChild(newDownloadBtn, downloadBtn);
        
        // Thêm event listener mới
        newDownloadBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            
            // Disable button để tránh click nhiều lần
            newDownloadBtn.disabled = true;
            newDownloadBtn.innerHTML = '<i class="fas fa-spinner fa-spin me-2"></i>Đang tải...';
            
            try {
                logger.debug('Download button clicked');
                
                // Thực hiện download
                downloadCallback();
                
                // Đóng modal sau khi download thành công
                setTimeout(() => {
                    downloadModal.hide();
                    // Reset button
                    newDownloadBtn.disabled = false;
                    newDownloadBtn.innerHTML = '<i class="fas fa-download me-2"></i>Download';
                }, 1000);
                
            } catch (error) {
                logger.error(`Download callback error: ${error.message}`);
                
                // Hiển thị lỗi trong modal thay vì đóng
                if (downloadModalMessage) {
                    downloadModalMessage.innerHTML = `
                        <div class="alert alert-danger" role="alert">
                            <i class="fas fa-exclamation-triangle me-2"></i>
                            Lỗi: ${error.message}
                        </div>
                    `;
                }
                
                // Reset button
                newDownloadBtn.disabled = false;
                newDownloadBtn.innerHTML = '<i class="fas fa-download me-2"></i>Thử lại';
            }
        });
        
        // Chèn quảng cáo động vào modal (PC)
        if (window.innerWidth >= 992) {
          if (cachedAds) insertModalAds(cachedAds);
          else fetch('/api/admin/public-ads').then(res => res.json()).then(ads => {
            cachedAds = ads;
            insertModalAds(ads);
          });
        }
        // Khi modal hide, xóa quảng cáo
        const modalEl = document.getElementById('downloadModal');
        modalEl.addEventListener('hidden.bs.modal', clearModalAds, { once: true });
        downloadModal.show();
        logger.debug(`Download modal opened: ${title}`);
        return downloadModal;
    }

    // Hàm helper xử lý download và hiển thị thông báo thành công
    function handleDownloadSuccess(data, type, language, format, successMessage) {
        try {
            logger.debug(`Starting download for: ${JSON.stringify(data)}`);
            logger.debug(`Download type: ${type}, language: ${language}, format: ${format}`);
            
            // Kiểm tra dữ liệu cần thiết
            if (!data || !data.downloadUrl) {
                throw new Error('Không có URL download hợp lệ');
            }
            
            logger.debug(`Download URL: ${data.downloadUrl}`);
            
            // Tạo tên file
            let fileName = data.fileName;
            if (!fileName) {
                const sanitizedTitle = sanitizeFileName(title.textContent || 'content');
                const extension = type === 'video' ? 'mp4' : type === 'audio' ? 'mp3' : `${language}.${format}`;
                fileName = `${sanitizedTitle}.${extension}`;
            }
            
            logger.debug(`File name: ${fileName}`);
            
            // Thực hiện download khi được gọi
            let downloadSuccess = false;
            
            // Phương pháp 1: Tạo link và click
            try {
                const link = document.createElement('a');
                link.href = data.downloadUrl;
                link.target = '_blank';
                link.download = fileName;
                link.style.display = 'none';
                
                logger.debug(`Created download link: ${link.href}`);
                
                document.body.appendChild(link);
                link.click();
                
                setTimeout(() => {
                    document.body.removeChild(link);
                }, 100);
                
                logger.debug(`Download method 1 triggered for: ${fileName}`);
                downloadSuccess = true;
                
            } catch (error) {
                logger.warn(`Download method 1 failed: ${error.message}`);
            }
            
            // Phương pháp 2: Mở URL trong tab mới nếu method 1 thất bại
            if (!downloadSuccess) {
                try {
                    logger.debug(`Trying method 2: window.open(${data.downloadUrl})`);
                    const newWindow = window.open(data.downloadUrl, '_blank');
                    
                    if (newWindow) {
                        logger.debug(`Download method 2 triggered for: ${fileName}`);
                        downloadSuccess = true;
                    } else {
                        throw new Error('Popup blocked');
                    }
                    
                } catch (error2) {
                    logger.error(`Download method 2 failed: ${error2.message}`);
                }
            }
            
            // Phương pháp 3: Chuyển hướng trực tiếp nếu cả 2 method trên thất bại
            if (!downloadSuccess) {
                try {
                    logger.debug(`Trying method 3: direct location change`);
                    window.location.href = data.downloadUrl;
                    logger.debug(`Download method 3 triggered for: ${fileName}`);
                    downloadSuccess = true;
                    
                } catch (error3) {
                    logger.error(`Download method 3 failed: ${error3.message}`);
                    throw new Error('Không thể tải file. Vui lòng thử lại!');
                }
            }
            
            // Hiển thị thông báo thành công trong resultDiv
            if (downloadSuccess) {
                showSuccessToast(successMessage);
                resultDiv.innerHTML = '';
            }
            
        } catch (error) {
            logger.error(`Download error: ${error.message}`);
            logger.error(`Download data: ${JSON.stringify(data)}`);
            showErrorModal('Lỗi tải xuống', `Không thể tải file: ${error.message}`);
        }
    }

    // Hàm chuẩn hóa tên file
    function sanitizeFileName(filename) {
        return filename
            .replace(/[<>:"\/\\|?*\x00-\x1F]/g, '_') // Loại bỏ ký tự không hợp lệ
            .replace(/\s+/g, '_') // Thay khoảng trắng bằng dấu gạch dưới
            .replace(/\.+/g, '.') // Loại bỏ nhiều dấu chấm liên tiếp
            .replace(/^\.+|\.+$/g, '') // Loại bỏ dấu chấm ở đầu và cuối
            .substring(0, 50) // Giới hạn độ dài tên file
            .trim();
    }

    function normalizeUrl(url) {
        if (!url) return '';
        url = url.trim();
        if (!url.match(/^https?:\/\//)) {
            url = 'https://' + url;
        }
        return url;
    }

    function isValidUrl(url) {
        try {
            new URL(url);
            return true;
        } catch {
            return false;
        }
    }

    function detectPlatform(url) {
        if (!url || !isValidUrl(url)) return null;
        url = url.toLowerCase();
        const patterns = {
            tiktok: [/tiktok\.com/i, /tiktok\.com\/t\//i, /vt\.tiktok\.com/i],
            instagram: [/instagram\.com/i, /instagr\.am/i],
            youtube: [/youtube\.com/i, /youtu\.be/i, /youtube-nocookie\.com/i],
            twitter: [/twitter\.com/i, /x\.com/i],
            facebook: [/facebook\.com/i, /fb\.com/i, /fb\.watch/i],
            douyin: [/douyin\.com/i]
        };
        for (const [platform, regexes] of Object.entries(patterns)) {
            if (regexes.some(regex => regex.test(url))) {
                return platform;
            }
        }
        return null;
    }

    function updatePlatformIcon(platform) {
        platformIcon.classList.remove('active', 'fa-tiktok', 'fa-instagram', 'fa-youtube', 'fa-twitter', 'fa-facebook', 'fa-douyin');
        if (platform) {
            const iconClass = platform === 'douyin' ? 'fa-douyin' : `fa-${platform}`;
            platformIcon.classList.add('active', iconClass);
        }
    }

    async function fetchMetadata(url, platform) {
        try {
            const response = await fetch('/api/metadata', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ url, platform })
            });
            const data = await response.json();
            if (!response.ok) {
                throw new Error(data.error || 'Không thể lấy dữ liệu');
            }
            if (!data.title) {
                data.title = platform === 'youtube' ? 'Video YouTube mẫu' : 'Mẫu tiêu đề video';
            }
            return data;
        } catch (error) {
            console.error('Metadata Error:', error);
            throw error;
        }
    }

    function getYouTubeVideoId(url) {
        const regex = /(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/)([^"&?\/\s]{11})/;
        const match = url.match(regex);
        return match ? match[1] : null;
    }

    function displayThumbnailResolutions(videoId) {
        const resolutions = [
            { name: 'HD (1280x720)', url: `https://img.youtube.com/vi/${videoId}/maxresdefault.jpg` },
            { name: 'SD (640x480)', url: `https://img.youtube.com/vi/${videoId}/sddefault.jpg` },
            { name: 'Medium (480x360)', url: `https://img.youtube.com/vi/${videoId}/hqdefault.jpg` },
            { name: 'Small (320x180)', url: `https://img.youtube.com/vi/${videoId}/mqdefault.jpg` },
            { name: 'Tiny (120x90)', url: `https://img.youtube.com/vi/${videoId}/default.jpg` }
        ];

        thumbnailList.innerHTML = '';
        resolutions.forEach(res => {
            const item = document.createElement('div');
            item.className = 'thumbnail-item';
            const img = document.createElement('img');
            img.src = res.url;
            img.alt = res.name;
            img.onerror = () => { img.src = 'https://via.placeholder.com/120x90?text=Not+Available'; };
            const label = document.createElement('span');
            label.textContent = res.name;

            item.addEventListener('click', () => {
                thumbnailList.querySelectorAll('.thumbnail-item').forEach(el => el.classList.remove('selected'));
                item.classList.add('selected');
                selectedThumbnail = { url: res.url, name: res.name };
            });

            item.appendChild(img);
            item.appendChild(label);
            thumbnailList.appendChild(item);
        });

        thumbnailResolutions.style.display = 'block';
        if (resolutions.length > 0) {
            thumbnailList.firstChild.classList.add('selected');
            selectedThumbnail = { url: resolutions[0].url, name: resolutions[0].name };
        }
    }

    function downloadThumbnail(url, name) {
        const spinner = downloadThumbnailBtn.querySelector('.spinner');
        spinner.style.display = 'inline';
        downloadThumbnailBtn.disabled = true;

        try {
            if (!url || url.includes('via.placeholder.com')) {
                throw new Error('Không có thumbnail để tải');
            }

            fetch(url)
                .then(response => response.blob())
                .then(blob => {
                    const blobUrl = window.URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = blobUrl;
                    const sanitizedTitle = sanitizeFileName(title.textContent || 'thumbnail');
                    const sanitizedName = sanitizeFileName(name.replace(/\s*\([^)]+\)/g, ''));
                    a.download = `${sanitizedTitle}_${sanitizedName}.jpg`;
                    document.body.appendChild(a);
                    a.click();
                    document.body.removeChild(a);
                    window.URL.revokeObjectURL(blobUrl);
                })
                .catch(error => {
                    showErrorModal('Lỗi', error.message || 'Không thể tải thumbnail. Vui lòng thử lại!');
                });
        } catch (error) {
            showErrorModal('Lỗi', error.message || 'Không thể tải thumbnail. Vui lòng thử lại!');
        } finally {
            spinner.style.display = 'none';
            downloadThumbnailBtn.disabled = false;
        }
        // Sau khi tải thành công:
        showSuccessToast(window.languageManager.t('successThumbnailDownloaded'));
    }

    async function downloadContent(type, btn, apiEndpoint, successMessage, downloadLabel) {
        const rawUrl = videoUrlInput.value;
        const url = normalizeUrl(rawUrl);
        const platform = detectPlatform(url);
        const quality = document.querySelector('input[name="quality"]:checked')?.value || 'high';
        const language = type === 'subtitle' ? subtitleLanguage.value : null;
        const format = type === 'subtitle' ? subtitleFormat.value : null;
        const audioFormat = type === 'audio' ? document.querySelector('input[name="audio-format"]:checked')?.value || 'mp3' : null;

        console.log('Download content debug:', {
            type,
            language,
            format,
            audioFormat,
            subtitleLanguageValue: subtitleLanguage.value,
            subtitleFormatValue: subtitleFormat.value
        });

        if (!platform) {
            showErrorModal('errorInvalidLink', 'errorInvalidLink');
            return;
        }

        if (type === 'subtitle' && (!language || !format)) {
            console.log('Subtitle validation failed:', { language, format });
            showErrorModal('errorSelectSubtitle', 'errorSelectSubtitle');
            return;
        }

        if (type === 'audio' && !audioFormat) {
            showErrorModal('errorSelectAudioFormat', 'errorSelectAudioFormat');
            return;
        }

        // Additional validation for subtitle download
        if (type === 'subtitle') {
            if (!language || language.trim() === '') {
                console.log('No subtitle language selected');
                showErrorModal('errorSelectSubtitle', 'errorSelectSubtitle');
                return;
            }
            if (!format || format.trim() === '') {
                console.log('No subtitle format selected');
                showErrorModal('errorSelectSubtitle', 'errorSelectSubtitle');
                return;
            }
            console.log('Subtitle validation passed:', { language, format });
        }

        const spinner = btn.querySelector('.spinner');
        spinner.style.display = 'inline';
        btn.disabled = true;

        // Hiển thị popup tiến trình
        const progressModal = showProgressModal(`downloading${type.charAt(0).toUpperCase() + type.slice(1)}`);

        try {
            const requestBody = { 
                url, 
                platform, 
                type, 
                quality, 
                targetLanguage: language, 
                formatPreference: format, 
                videoId: currentVideoId 
            };

            // Thêm audioFormat cho audio requests
            if (type === 'audio' && audioFormat) {
                requestBody.audioFormat = audioFormat;
            }

            logger.debug(`Sending request:`, requestBody);

            const response = await fetch(apiEndpoint, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(requestBody)
            });
            const data = await response.json();

            logger.debug(`Response received: ${JSON.stringify(data)}`);

            if (!response.ok) {
                // Thay vì throw error và đóng popup, hiển thị lỗi trong popup
                const errorMessage = data.error || window.languageManager.t('errorDownload');
                progressModal.hide();
                
                // Hiển thị modal lỗi với thông tin chi tiết
                if (data.availableLanguages) {
                    showErrorModal('errorNotFoundSubtitle', `${errorMessage}\n\n${window.languageManager.t('availableLanguages')}: ${data.availableLanguages.join(', ')}`);
                } else {
                    showErrorModal('errorDownloadContent', window.languageManager ? window.languageManager.t('errorDownloadContent') : 'Lỗi tải nội dung');
                }
                return;
            }
            
            // Nếu backend trả về downloadId, luôn dùng SSE để cập nhật tiến trình thực tế
            if (data.downloadId) {
                const downloadId = data.downloadId;
                logger.debug(`Starting EventSource for downloadId: ${downloadId}`);
                let eventSource = new EventSource(`/api/download-progress/${downloadId}`);
                let lastProgress = 0;
                eventSource.onopen = () => {
                    logger.debug(`EventSource opened for downloadId: ${downloadId}`);
                };
                eventSource.onmessage = (event) => {
                    logger.debug(`EventSource message received: ${event.data}`);
                    const progressData = JSON.parse(event.data);
                    const progress = Math.min(progressData.progress || 0, 100);
                    let status;
                    if (progressData.message) {
                        if (progressData.progressValue) {
                            status = window.languageManager.t(progressData.message, { progress: progressData.progressValue });
                        } else if (progressData.speed && progressData.eta) {
                            status = window.languageManager.t(progressData.message, { speed: progressData.speed, eta: progressData.eta });
                        } else {
                            status = window.languageManager.t(progressData.message);
                        }
                    } else {
                        status = window.languageManager.t('progressDownloading');
                    }
                    const stage = progressData.stage || 'downloading';
                    logger.debug(`Progress update: ${JSON.stringify(progressData)}`);
                    updateProgress(progress, status);
                    if (progress === 100 && stage === 'completed') {
                        eventSource.close();
                progressModal.hide();
                        // Hiển thị popup download như cũ
                        const downloadData = progressData.result || progressData;
                        window.currentDownloadData = {
                            data: downloadData,
                            type: type,
                            language: language,
                            format: type === 'audio' ? audioFormat : format,
                            successMessage: successMessage
                        };
                        showDownloadModal(
                            type === 'subtitle' ? 'downloadSubtitleDoneTitle' : type === 'video' ? 'downloadVideoDoneTitle' : type === 'audio' ? 'downloadAudioDoneTitle' : 'downloadDoneTitle',
                            type === 'subtitle' ? window.languageManager.t('downloadSubtitleDoneMessage', {language, format: format.toUpperCase()}) :
                            type === 'video' ? 'downloadVideoDoneMessage' :
                            type === 'audio' ? window.languageManager.t('downloadAudioDoneMessage', {format: audioFormat.toUpperCase()}) :
                            'downloadDoneMessage',
                            () => {
                                try {
                                    logger.debug(`Download button clicked, executing download...`);
                                    const downloadInfo = window.currentDownloadData;
                                    if (downloadInfo) {
                                        handleDownloadSuccess(
                                            downloadInfo.data, 
                                            downloadInfo.type, 
                                            downloadInfo.language, 
                                            downloadInfo.format, 
                                            downloadInfo.successMessage
                                        );
                                    }
                                } catch (e) {
                                    logger.error('Error in download callback:', e);
                                }
                            }
                        );
                    }
                    if (progressData.error) {
                        eventSource.close();
                        progressModal.hide();
                        showErrorModal('Lỗi tải nội dung', progressData.error || 'Có lỗi xảy ra khi tải nội dung. Vui lòng thử lại!');
                    }
                };
                eventSource.onerror = (error) => {
                    logger.error(`EventSource error: ${error}`);
                    eventSource.close();
                    progressModal.hide();
                    showErrorModal('Lỗi kết nối', 'Không thể theo dõi tiến trình tải. Vui lòng thử lại!');
                };
                return;
            }
            // Nếu không có downloadId mà có downloadUrl thì tải hoàn tất ngay lập tức (file đã có sẵn)
            if (data.downloadUrl) {
                progressModal.hide();
                // Kiểm tra dữ liệu download
                const downloadData = data;
                logger.debug(`Immediate download with data: ${JSON.stringify(downloadData)}`);
                window.currentDownloadData = {
                    data: downloadData,
                    type: type,
                    language: language,
                    format: type === 'audio' ? audioFormat : format,
                    successMessage: successMessage
                };
                showDownloadModal(
                    `Tải ${type === 'video' ? 'video' : type === 'audio' ? 'âm thanh' : 'phụ đề'} hoàn tất!`,
                    `File ${type === 'video' ? 'video' : type === 'audio' ? 'âm thanh' : 'phụ đề'} đã sẵn sàng để tải xuống.${type === 'subtitle' ? `\nNgôn ngữ: ${language}\nĐịnh dạng: ${format.toUpperCase()}` : ''}${type === 'audio' ? `\nĐịnh dạng: ${audioFormat.toUpperCase()}` : ''}\n\nNhấn nút "Download" bên dưới để tải file.`,
                    () => {
                        try {
                            logger.debug(`Download button clicked, executing immediate download...`);
                            const downloadInfo = window.currentDownloadData;
                            if (downloadInfo) {
                                handleDownloadSuccess(
                                    downloadInfo.data, 
                                    downloadInfo.type, 
                                    downloadInfo.language, 
                                    downloadInfo.format, 
                                    downloadInfo.successMessage
                                );
                            } else {
                                throw new Error('Không có dữ liệu download');
                            }
                        } catch (error) {
                            logger.error(`Immediate download execution failed: ${error.message}`);
                            showErrorModal('Lỗi tải xuống', `Không thể tải file: ${error.message}`);
                        }
                    }
                );
                return;
            }

            if (data.message === (window.languageManager ? window.languageManager.t('loadingPleaseWait') : 'Đang tải, vui lòng chờ...')) {
                const downloadId = data.downloadId;
                logger.debug(`Starting EventSource for downloadId: ${downloadId}`);
                let eventSource = new EventSource(`/api/download-progress/${downloadId}`);
                let lastProgress = 0;
                
                eventSource.onopen = () => {
                    logger.debug(`EventSource opened for downloadId: ${downloadId}`);
                };

                eventSource.onmessage = (event) => {
                    logger.debug(`EventSource message received: ${event.data}`);
                    const progressData = JSON.parse(event.data);
                    const progress = Math.min(progressData.progress || 0, 100);
                    const status = progressData.message || progressData.status || 'Đang tải...';
                    const stage = progressData.stage || 'downloading';
                    
                    logger.debug(`Progress update: ${JSON.stringify(progressData)}`);
                    
                    // Cập nhật tiến trình mượt mà với step nhỏ hơn cho audio
                    if (progress > lastProgress) {
                        const step = type === 'audio' ? 0.5 : 1; // Step nhỏ hơn cho audio
                        const updateProgressLocal = () => {
                            if (lastProgress < progress) {
                                lastProgress = Math.min(lastProgress + step, progress);
                                updateProgress(lastProgress, status);
                                
                                if (lastProgress < progress) {
                                    setTimeout(updateProgressLocal, type === 'audio' ? 10 : 20); // Update nhanh hơn cho audio
                                }
                            }
                        };
                        updateProgressLocal();
                    } else {
                        // Cập nhật trạng thái
                        updateProgress(progress, status);
                    }
                    
                    if (progress === 100 && progressData.stage === 'completed') {
                        eventSource.close();
                        progressModal.hide();
                        
                        // Kiểm tra dữ liệu download
                        const downloadData = progressData.result || progressData;
                        logger.debug(`Download completed with data: ${JSON.stringify(downloadData)}`);
                        
                        // Lưu dữ liệu download để sử dụng khi nhấn nút
                        window.currentDownloadData = {
                            data: downloadData,
                            type: type,
                            language: language,
                            format: type === 'audio' ? audioFormat : format,
                            successMessage: successMessage
                        };
                        
                        // Hiển thị popup download
                        showDownloadModal(
                            `Tải ${type === 'video' ? 'video' : type === 'audio' ? 'âm thanh' : 'phụ đề'} hoàn tất!`,
                            `File ${type === 'video' ? 'video' : type === 'audio' ? 'âm thanh' : 'phụ đề'} đã sẵn sàng để tải xuống.${type === 'subtitle' ? `\nNgôn ngữ: ${language}\nĐịnh dạng: ${format.toUpperCase()}` : ''}${type === 'audio' ? `\nĐịnh dạng: ${audioFormat.toUpperCase()}` : ''}\n\nNhấn nút "Download" bên dưới để tải file.`,
                            () => {
                                try {
                                    logger.debug(`Download button clicked, executing download...`);
                                    const downloadInfo = window.currentDownloadData;
                                    if (downloadInfo) {
                                        handleDownloadSuccess(
                                            downloadInfo.data, 
                                            downloadInfo.type, 
                                            downloadInfo.language, 
                                            downloadInfo.format, 
                                            downloadInfo.successMessage
                                        );
                                    } else {
                                        throw new Error('Không có dữ liệu download');
                                    }
                                } catch (error) {
                                    logger.error(`Download execution failed: ${error.message}`);
                                    showErrorModal('Lỗi tải xuống', `Không thể tải file: ${error.message}`);
                                }
                            }
                        );
                    }

                    if (progressData.error) {
                        eventSource.close();
                        progressModal.hide();
                        
                        // Hiển thị modal lỗi thay vì chỉ toast
                        showErrorModal('Lỗi tải nội dung', progressData.error || 'Có lỗi xảy ra khi tải nội dung. Vui lòng thử lại!');
                    }
                };

                eventSource.onerror = (error) => {
                    logger.error(`EventSource error: ${error}`);
                    eventSource.close();
                    progressModal.hide();
                    
                    // Hiển thị modal lỗi thay vì chỉ toast
                    showErrorModal('Lỗi kết nối', 'Không thể theo dõi tiến trình tải. Vui lòng thử lại!');
                };
            } else if (data.downloadUrl) {
                // Tải hoàn tất ngay lập tức (file đã có sẵn)
                const progressBar = document.getElementById('progressBar');
                const progressText = document.getElementById('progressText');
                
                // Hiển thị tiến trình mượt mà từ 0 đến 100
                let progress = 0;
                const animateProgress = () => {
                    if (progress < 100) {
                        progress++;
                        updateProgress(progress, 'Đang tải...');
                        setTimeout(animateProgress, 20);
                    } else {
                        progressModal.hide();
                        
                        // Kiểm tra dữ liệu download
                        const downloadData = data;
                        logger.debug(`Immediate download with data: ${JSON.stringify(downloadData)}`);
                        
                        // Lưu dữ liệu download để sử dụng khi nhấn nút
                        window.currentDownloadData = {
                            data: downloadData,
                            type: type,
                            language: language,
                            format: type === 'audio' ? audioFormat : format,
                            successMessage: successMessage
                        };
                        
                        // Hiển thị popup download
                        showDownloadModal(
                            `Tải ${type === 'video' ? 'video' : type === 'audio' ? 'âm thanh' : 'phụ đề'} hoàn tất!`,
                            `File ${type === 'video' ? 'video' : type === 'audio' ? 'âm thanh' : 'phụ đề'} đã sẵn sàng để tải xuống.${type === 'subtitle' ? `\nNgôn ngữ: ${language}\nĐịnh dạng: ${format.toUpperCase()}` : ''}${type === 'audio' ? `\nĐịnh dạng: ${audioFormat.toUpperCase()}` : ''}\n\nNhấn nút "Download" bên dưới để tải file.`,
                            () => {
                                try {
                                    logger.debug(`Download button clicked, executing immediate download...`);
                                    const downloadInfo = window.currentDownloadData;
                                    if (downloadInfo) {
                                        handleDownloadSuccess(
                                            downloadInfo.data, 
                                            downloadInfo.type, 
                                            downloadInfo.language, 
                                            downloadInfo.format, 
                                            downloadInfo.successMessage
                                        );
                                    } else {
                                        throw new Error('Không có dữ liệu download');
                                    }
                                } catch (error) {
                                    logger.error(`Immediate download execution failed: ${error.message}`);
                                    showErrorModal('Lỗi tải xuống', `Không thể tải file: ${error.message}`);
                                }
                            }
                        );
                    }
                };
                animateProgress();
            } else if (data.images) {
                // Tải ảnh (cho Instagram, v.v.)
                data.images.forEach((url, index) => {
                    const link = document.createElement('a');
                    link.href = url;
                    link.download = `image_${index + 1}.jpg`;
                    document.body.appendChild(link);
                    link.click();
                    document.body.removeChild(link);
                });
                resultDiv.innerHTML = 'Đã tải ảnh thành công!';
                progressModal.hide();
            } else {
                // Fallback: Nếu không có message hoặc downloadUrl, hiển thị lỗi
                logger.warn(`Unexpected response format: ${JSON.stringify(data)}`);
                progressModal.hide();
                showErrorModal('Lỗi tải nội dung', 'Định dạng phản hồi không hợp lệ. Vui lòng thử lại!');
            }
        } catch (error) {
            progressModal.hide();
            resultDiv.classList.remove('loading');
            resultDiv.innerHTML = '';
            
            // Hiển thị modal lỗi thay vì chỉ toast
            showErrorModal('Lỗi tải nội dung', error.message || 'Có lỗi xảy ra khi tải nội dung. Vui lòng thử lại!');
        } finally {
            spinner.style.display = 'none';
            btn.disabled = false;
        }
    }

    videoUrlInput.addEventListener('input', async () => {
        const rawUrl = videoUrlInput.value;
        const url = normalizeUrl(rawUrl);

        if (!rawUrl) {
            updatePlatformIcon(null);
            contentPreview.style.display = 'none';
            currentVideoId = null;
            return;
        }

        if (!isValidUrl(url)) {
            updatePlatformIcon(null);
            contentPreview.style.display = 'none';
            return;
        }

        const platform = detectPlatform(url);
        if (platform) {
            updatePlatformIcon(platform);
            try {
                const metadata = await fetchMetadata(url, platform);
                currentVideoId = metadata.videoId;
            } catch (error) {
                showErrorModal('Lỗi', error.message || 'Không thể lấy dữ liệu. Vui lòng thử lại!');
            }
        } else {
            updatePlatformIcon(null);
            contentPreview.style.display = 'none';
        }
    });

    copyTitleBtn.addEventListener('click', () => {
        const text = title.textContent;
        navigator.clipboard.writeText(text).then(() => {
            // Hiển thị thông báo thành công
            const originalText = copyTitleBtn.innerHTML;
            copyTitleBtn.innerHTML = '<i class="fas fa-check"></i>';
            copyTitleBtn.style.background = '#4CAF50';
            copyTitleBtn.style.color = 'white';
            
            // Khôi phục trạng thái ban đầu sau 2 giây
            setTimeout(() => {
                copyTitleBtn.innerHTML = originalText;
                copyTitleBtn.style.background = '#2196F3';
                copyTitleBtn.style.color = 'white';
            }, 2000);
            showSuccessToast('Đã chép tiêu đề vào clipboard!');
        }).catch(err => {
            showErrorModal('Lỗi', 'Không thể sao chép tiêu đề!');
        });
    });

    fetchBtn.addEventListener('click', async () => {
        const rawUrl = videoUrlInput.value;
        const url = normalizeUrl(rawUrl);

        if (!rawUrl) {
            showErrorModal('Lỗi', 'Vui lòng nhập link nội dung!');
            return;
        }

        if (!isValidUrl(url)) {
            showErrorModal('Link không hợp lệ', 'Vui lòng nhập một URL hợp lệ.');
            return;
        }

        const platform = detectPlatform(url);
        if (!platform) {
            showErrorModal('errorUnsupportedPlatformTitle', 'errorUnsupportedPlatform');
            return;
        }

        resultDiv.classList.add('loading');
        resultDiv.innerHTML = 'Đang lấy dữ liệu...';

        try {
            const metadata = await fetchMetadata(url, platform);
            currentVideoId = metadata.videoId;
            thumbnail.src = metadata.thumbnail || 'https://via.placeholder.com/300x150?text=Thumbnail+Not+Available';
            title.textContent = metadata.title || (platform === 'youtube' ? 'Video YouTube mẫu' : 'Mẫu tiêu đề video');

            contentPreview.style.display = 'flex';
            contentPreview.classList.add('active');
            resultDiv.classList.remove('loading');
            resultDiv.innerHTML = '';

            // Ẩn các section Thông Tin Cập Nhật và Hướng Dẫn Sử Dụng khi hiển thị trang tải
            const updateInfoSection = document.querySelector('.update-info');
            const usageGuideSection = document.querySelector('.usage-guide');
            
            if (updateInfoSection) {
                updateInfoSection.style.display = 'none';
            }
            if (usageGuideSection) {
                usageGuideSection.style.display = 'none';
            }

            if (platform === 'youtube') {
                const videoId = getYouTubeVideoId(url);
                if (videoId) {
                    displayThumbnailResolutions(videoId);
                } else {
                    thumbnailResolutions.style.display = 'none';
                }
            } else {
                thumbnailResolutions.style.display = 'none';
            }
        } catch (error) {
            resultDiv.classList.remove('loading');
            showErrorModal('Lỗi', error.message || 'Không thể lấy dữ liệu. Vui lòng thử lại!');
        }

        updatePlatformIcon(platform);
    });

    downloadVideoBtn.addEventListener('click', () => downloadContent('video', downloadVideoBtn, '/api/download', window.languageManager.t('successVideoDownloaded'), 'Video'));
    downloadAudioBtn.addEventListener('click', () => downloadContent('audio', downloadAudioBtn, '/api/download', window.languageManager.t('successAudioDownloaded'), 'Âm Thanh'));
    downloadSubtitleBtn.addEventListener('click', () => {
        console.log('Download subtitle button clicked');
        const selectionStatus = checkSubtitleSelection();
        console.log('Selection status before download:', selectionStatus);
        
        if (!selectionStatus.canDownload) {
            console.log('Cannot download subtitle - missing language or format');
            showErrorModal('errorSelectSubtitle', 'errorSelectSubtitle');
            return;
        }
        
        downloadContent('subtitle', downloadSubtitleBtn, '/api/download-subtitle', window.languageManager.t('successSubtitleDownloaded'), 'Phụ Đề');
    });

    downloadThumbnailBtn.addEventListener('click', () => {
        const spinner = downloadThumbnailBtn.querySelector('.spinner');
        spinner.style.display = 'inline';
        downloadThumbnailBtn.disabled = true;

        try {
            if (!selectedThumbnail || !selectedThumbnail.url || selectedThumbnail.url.includes('via.placeholder.com')) {
                throw new Error('Vui lòng chọn một thumbnail hợp lệ');
            }

            downloadThumbnail(selectedThumbnail.url, selectedThumbnail.name);
        } catch (error) {
            showErrorModal('Lỗi', error.message || 'Không thể tải thumbnail. Vui lòng thử lại!');
            spinner.style.display = 'none';
            downloadThumbnailBtn.disabled = false;
        }
    });
});

// Hàm đóng quảng cáo nổi cố định
function closeFixedAd() {
    const fixedAd = document.getElementById('fixedBottomAd');
    if (fixedAd) {
        fixedAd.style.display = 'none';
        // Lưu trạng thái vào localStorage để không hiển thị lại trong session này
        localStorage.setItem('fixedAdClosed', 'true');
    }
}

// Kiểm tra và hiển thị quảng cáo nổi cố định
function checkFixedAd() {
    const fixedAd = document.getElementById('fixedBottomAd');
    const isClosed = localStorage.getItem('fixedAdClosed');
    
    if (fixedAd && isClosed !== 'true') {
        // Hiển thị quảng cáo sau 3 giây
        setTimeout(() => {
            fixedAd.style.display = 'flex';
        }, 3000);
    }
}

// Gọi hàm kiểm tra khi trang load
document.addEventListener('DOMContentLoaded', function() {
    checkFixedAd();
});

// Hàm kiểm tra URL YouTube hợp lệ
function isValidYouTubeUrl(url) {
    const youtubeRegex = /^(https?:\/\/)?(www\.)?(youtube\.com|youtu\.be)\/.+/;
    return youtubeRegex.test(url);
}

// Hàm cập nhật trạng thái input
function updateInputState() {
    const input = document.getElementById('videoUrl');
    const validationIcon = document.getElementById('validationIcon');
    const pasteBtn = document.getElementById('pasteBtn');
    const clearBtn = document.getElementById('clearBtn');
    
    if (input.value.trim() !== '') {
        // Có nội dung trong input
        if (isValidYouTubeUrl(input.value.trim())) {
            // Link hợp lệ
            input.classList.add('valid');
            validationIcon.classList.add('visible');
            validationIcon.className = 'fas fa-check-circle validation-icon visible';
            pasteBtn.style.display = 'none';
            clearBtn.style.display = 'flex';
            
            // Tự động hiển thị trang tải sau 1 giây
            setTimeout(() => {
                showDownloadPage();
            }, 1000);
        } else {
            // Link không hợp lệ
            input.classList.remove('valid');
            validationIcon.classList.remove('visible');
            validationIcon.className = 'fas fa-exclamation-circle validation-icon';
            pasteBtn.style.display = 'none';
            clearBtn.style.display = 'flex';
        }
    } else {
        // Input trống
        input.classList.remove('valid');
        validationIcon.classList.remove('visible');
        validationIcon.className = 'fas fa-check-circle validation-icon';
        pasteBtn.style.display = 'flex';
        clearBtn.style.display = 'none';
        
        // Hiển thị lại các section khi input trống
        const updateInfoSection = document.querySelector('.update-info');
        const usageGuideSection = document.querySelector('.usage-guide');
        const contentPreview = document.getElementById('contentPreview');
        
        if (updateInfoSection) {
            updateInfoSection.style.display = 'block';
        }
        if (usageGuideSection) {
            usageGuideSection.style.display = 'block';
        }
        if (contentPreview) {
            contentPreview.style.display = 'none';
            contentPreview.classList.remove('active');
        }
    }
}

// Hàm hiển thị trang tải
function showDownloadPage() {
    const fetchBtn = document.getElementById('fetchBtn');
    if (fetchBtn && !fetchBtn.disabled) {
        // Mô phỏng click vào nút Download
        fetchBtn.click();
    }
}

// Event listeners cho input
document.addEventListener('DOMContentLoaded', function() {
    const input = document.getElementById('videoUrl');
    const pasteBtn = document.getElementById('pasteBtn');
    const clearBtn = document.getElementById('clearBtn');
    
    // Lắng nghe sự thay đổi trong input
    input.addEventListener('input', updateInputState);
    input.addEventListener('paste', updateInputState);
    input.addEventListener('keyup', updateInputState);
    
    // Nút dán
    pasteBtn.addEventListener('click', function() {
        navigator.clipboard.readText().then(function(text) {
            input.value = text;
            updateInputState();
            input.focus();
        }).catch(function(err) {
            console.error('Không thể đọc clipboard:', err);
        });
    });
    
    // Nút xóa
    clearBtn.addEventListener('click', function() {
        input.value = '';
        updateInputState();
        input.focus();
        
        // Hiển thị lại các section khi xóa input
        const updateInfoSection = document.querySelector('.update-info');
        const usageGuideSection = document.querySelector('.usage-guide');
        const contentPreview = document.getElementById('contentPreview');
        
        if (updateInfoSection) {
            updateInfoSection.style.display = 'block';
        }
        if (usageGuideSection) {
            usageGuideSection.style.display = 'block';
        }
        if (contentPreview) {
            contentPreview.style.display = 'none';
            contentPreview.classList.remove('active');
        }
    });
    
    // Khởi tạo trạng thái ban đầu
    updateInputState();
});

// Hàm hiển thị toast thành công
function showSuccessToast(message) {
    // Xóa toast cũ nếu có
    const oldToast = document.getElementById('successToast');
    if (oldToast) oldToast.remove();
    // Tạo HTML toast
    const toastHtml = `
        <div id="successToast" style="
            position: fixed;
            top: 24px;
            right: 24px;
            left: auto;
            z-index: 9999;
            min-width: 260px;
            max-width: 98vw;
            background: #28a745;
            color: #fff;
            border-radius: 8px;
            box-shadow: 0 2px 12px rgba(0,0,0,0.15);
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 16px 20px;
            font-size: 1rem;
            animation: fadeIn 0.3s;
        ">
            <i class="fas fa-check-circle" style="font-size: 1.5em; margin-right: 12px;"></i>
            <span>${message}</span>
        </div>
        <style>
        @keyframes fadeIn { from { opacity: 0; transform: translateY(-20px);} to { opacity: 1; transform: none;}}
        @media (max-width: 600px) {
            #successToast {
                left: 50% !important;
                right: auto !important;
                transform: translateX(-50%) !important;
                min-width: 210px;
                max-width: 98vw;
                font-size: 0.95rem;
            }
        }
        </style>
    `;
    document.body.insertAdjacentHTML('beforeend', toastHtml);
    setTimeout(() => {
        const toast = document.getElementById('successToast');
        if (toast) toast.remove();
    }, 2500);
}

// Custom Dropdown with Flag Icons
function initializeCustomDropdown() {
    const customSelect = document.getElementById('subtitleLanguageCustom');
    const hiddenSelect = document.getElementById('subtitleLanguage');
    const options = document.querySelectorAll('#subtitleLanguageOptions .custom-option');
    
    if (!customSelect || !hiddenSelect) return;
    
    // Toggle dropdown
    customSelect.addEventListener('click', function(e) {
        e.stopPropagation();
        this.classList.toggle('open');
    });
    
    // Handle option selection
    options.forEach(option => {
        option.addEventListener('click', function(e) {
            e.stopPropagation();
            
            const value = this.getAttribute('data-value');
            const flag = this.getAttribute('data-flag');
            const name = this.getAttribute('data-name');
            
            console.log('Custom dropdown selected:', { value, flag, name });
            
            // Prevent selecting the placeholder option (empty value)
            if (!value || value.trim() === '') {
                console.log('Placeholder option clicked, ignoring selection');
                return;
            }
            
            // Update hidden select
            hiddenSelect.value = value;
            console.log('Hidden select value updated to:', hiddenSelect.value);
            
            // Update custom select display
            const selectedDiv = customSelect.querySelector('.custom-select__selected');
            if (flag && flag.trim() !== '') {
                selectedDiv.innerHTML = `
                    <img src="https://flagcdn.com/24x18/${flag}.png" class="flag-icon" alt="${name}">
                    <span>${name}</span>
                `;
            } else {
                selectedDiv.innerHTML = `
                    <span>${name}</span>
                `;
            }
            
            // Update selected state
            options.forEach(opt => opt.classList.remove('selected'));
            this.classList.add('selected');
            
            // Close dropdown
            customSelect.classList.remove('open');
            
            // Trigger change event on hidden select for compatibility
            const event = new Event('change', { bubbles: true });
            hiddenSelect.dispatchEvent(event);
            
            console.log('Final hidden select value:', hiddenSelect.value);
        });
    });
    
    // Close dropdown when clicking outside
    document.addEventListener('click', function(e) {
        if (!customSelect.contains(e.target)) {
            customSelect.classList.remove('open');
        }
    });
    
    // Handle keyboard navigation
    customSelect.addEventListener('keydown', function(e) {
        const selectedOption = document.querySelector('#subtitleLanguageOptions .custom-option.selected');
        const allOptions = Array.from(document.querySelectorAll('#subtitleLanguageOptions .custom-option'));
        
        if (!this.classList.contains('open')) {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                this.classList.add('open');
            }
            return;
        }
        
        switch (e.key) {
            case 'Escape':
                this.classList.remove('open');
                break;
            case 'ArrowDown':
                e.preventDefault();
                if (!selectedOption) {
                    allOptions[0].classList.add('selected');
                } else {
                    const currentIndex = allOptions.indexOf(selectedOption);
                    const nextIndex = (currentIndex + 1) % allOptions.length;
                    selectedOption.classList.remove('selected');
                    allOptions[nextIndex].classList.add('selected');
                }
                break;
            case 'ArrowUp':
                e.preventDefault();
                if (!selectedOption) {
                    allOptions[allOptions.length - 1].classList.add('selected');
                } else {
                    const currentIndex = allOptions.indexOf(selectedOption);
                    const prevIndex = currentIndex === 0 ? allOptions.length - 1 : currentIndex - 1;
                    selectedOption.classList.remove('selected');
                    allOptions[prevIndex].classList.add('selected');
                }
                break;
            case 'Enter':
                e.preventDefault();
                const selected = document.querySelector('#subtitleLanguageOptions .custom-option.selected');
                if (selected) {
                    selected.click();
                }
                break;
        }
    });
    
    // Initialize with current value from hidden select
    const currentValue = hiddenSelect.value;
    console.log('Initializing custom dropdown with value:', currentValue);
    
    if (currentValue && currentValue.trim() !== '') {
        const currentOption = document.querySelector(`#subtitleLanguageOptions .custom-option[data-value="${currentValue}"]`);
        if (currentOption) {
            currentOption.classList.add('selected');
            const flag = currentOption.getAttribute('data-flag');
            const name = currentOption.getAttribute('data-name');
            const selectedDiv = customSelect.querySelector('.custom-select__selected');
            if (flag && flag.trim() !== '') {
                selectedDiv.innerHTML = `
                    <img src="https://flagcdn.com/24x18/${flag}.png" class="flag-icon" alt="${name}">
                    <span>${name}</span>
                `;
            } else {
                selectedDiv.innerHTML = `
                    <span>${name}</span>
                `;
            }
            console.log('Custom dropdown initialized with selected language:', name);
        }
    } else {
        // No language selected, show placeholder
        const selectedDiv = customSelect.querySelector('.custom-select__selected');
        selectedDiv.innerHTML = `
            <span data-i18n="selectLanguage">Chọn ngôn ngữ phụ đề</span>
        `;
        console.log('Custom dropdown initialized with placeholder');
    }
}

// Initialize custom dropdown when DOM is loaded
document.addEventListener('DOMContentLoaded', function() {
    initializeCustomDropdown();
});

// Helper function to check subtitle selection status
function checkSubtitleSelection() {
    const language = document.getElementById('subtitleLanguage').value;
    const format = document.getElementById('subtitleFormat').value;
    const customSelect = document.getElementById('subtitleLanguageCustom');
    
    console.log('Current subtitle selection:', {
        language,
        format,
        customSelectDisplay: customSelect ? customSelect.querySelector('.custom-select__selected').textContent.trim() : 'N/A'
    });
    
    return {
        languageSelected: language && language.trim() !== '',
        formatSelected: format && format.trim() !== '',
        canDownload: language && language.trim() !== '' && format && format.trim() !== ''
    };
}

// Update custom dropdown when interface language changes
function updateCustomDropdownLanguage() {
    const customSelect = document.getElementById('subtitleLanguageCustom');
    const hiddenSelect = document.getElementById('subtitleLanguage');
    
    if (!customSelect || !hiddenSelect) return;
    
    const currentValue = hiddenSelect.value;
    if (currentValue) {
        const currentOption = document.querySelector(`#subtitleLanguageOptions .custom-option[data-value="${currentValue}"]`);
        if (currentOption) {
            const flag = currentOption.getAttribute('data-flag');
            const name = currentOption.getAttribute('data-name');
            const selectedDiv = customSelect.querySelector('.custom-select__selected');
            
            // Update the display text based on current interface language
            let displayName = name;
            if (window.languageManager && window.languageManager.getCurrentLanguage) {
                const currentLang = window.languageManager.getCurrentLanguage();
                // You can add specific translations for language names here if needed
                // For now, we'll keep the original names
            }
            
            if (flag && flag.trim() !== '') {
                selectedDiv.innerHTML = `
                    <img src="https://flagcdn.com/24x18/${flag}.png" class="flag-icon" alt="${displayName}">
                    <span>${displayName}</span>
                `;
            } else {
                selectedDiv.innerHTML = `
                    <span>${displayName}</span>
                `;
            }
        }
    }
}

// Listen for language changes
document.addEventListener('languageChanged', function() {
    updateCustomDropdownLanguage();
});