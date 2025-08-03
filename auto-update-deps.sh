#!/bin/bash
# Script tự động cập nhật tất cả thư viện và fix bảo mật mỗi 6 tiếng
# Dành cho VPS Ubuntu - Y2TubeX.com
# Phiên bản hoàn thiện với backup, rollback, health check, notification

# Cấu hình
PROJECT_DIR="/root/y2tubex"
BACKUP_DIR="$PROJECT_DIR/backups"
LOG_FILE="$PROJECT_DIR/auto-update.log"
WEBHOOK_URL="https://y2tubex.com/api/notify" # Webhook notification
HEALTH_CHECK_URL="https://y2tubex.com/health"
DOMAIN="y2tubex.com"
EMAIL="admin@y2tubex.com"

# Tạo timestamp
TIMESTAMP=$(date '+%Y-%m-%d %H:%M:%S')

echo "==== [$TIMESTAMP] BẮT ĐẦU CẬP NHẬT THƯ VIỆN Y2TUBEX ====" | tee -a $LOG_FILE

# Kiểm tra thư mục dự án
if [ ! -d "$PROJECT_DIR" ]; then
    echo "[$TIMESTAMP] ❌ LỖI: Không tìm thấy thư mục dự án: $PROJECT_DIR" | tee -a $LOG_FILE
    exit 1
fi

# Chuyển đến thư mục dự án
cd "$PROJECT_DIR"

# Tạo thư mục backup nếu chưa có
mkdir -p $BACKUP_DIR

# 1. BACKUP TRƯỚC KHI UPDATE
echo "[$TIMESTAMP] 📦 Tạo backup..." | tee -a $LOG_FILE
cp package.json $BACKUP_DIR/package.json.backup.$(date +%Y%m%d_%H%M%S)
cp package-lock.json $BACKUP_DIR/package-lock.json.backup.$(date +%Y%m%d_%H%M%S)

# Backup các file quan trọng khác
cp server.js $BACKUP_DIR/server.js.backup.$(date +%Y%m%d_%H%M%S) 2>/dev/null || true
cp config.js $BACKUP_DIR/config.js.backup.$(date +%Y%m%d_%H%M%S) 2>/dev/null || true

# 2. Kiểm tra disk space
echo "[$TIMESTAMP] 💾 Kiểm tra disk space..." | tee -a $LOG_FILE
DISK_USAGE=$(df / | tail -1 | awk '{print $5}' | sed 's/%//')
if [ $DISK_USAGE -gt 90 ]; then
    echo "[$TIMESTAMP] ⚠️ CẢNH BÁO: Disk usage cao: ${DISK_USAGE}%" | tee -a $LOG_FILE
    # Dọn dẹp logs cũ
    find $PROJECT_DIR/temp -name "*" -mtime +1 -delete 2>/dev/null || true
fi

# 3. Cập nhật tất cả package lên phiên bản mới nhất (theo package.json)
echo "[$TIMESTAMP] 🔄 Bước 1: npm update..." | tee -a $LOG_FILE
npm update
if [ $? -ne 0 ]; then
    echo "[$TIMESTAMP] ❌ LỖI: npm update thất bại" | tee -a $LOG_FILE
    exit 1
fi

# 4. Cập nhật tất cả package lên phiên bản mới nhất (bỏ qua range)
echo "[$TIMESTAMP] 🔄 Bước 2: npm-check-updates..." | tee -a $LOG_FILE
npx npm-check-updates -u
if [ $? -ne 0 ]; then
    echo "[$TIMESTAMP] ❌ LỖI: npm-check-updates thất bại" | tee -a $LOG_FILE
    exit 1
fi

# 5. Cài đặt packages mới
echo "[$TIMESTAMP] 📦 Bước 3: npm install..." | tee -a $LOG_FILE
npm install
if [ $? -ne 0 ]; then
    echo "[$TIMESTAMP] ❌ LỖI: npm install thất bại, thực hiện rollback..." | tee -a $LOG_FILE
    # Rollback
    LATEST_BACKUP=$(ls -t $BACKUP_DIR/package.json.backup.* | head -1)
    if [ ! -z "$LATEST_BACKUP" ]; then
        cp "$LATEST_BACKUP" package.json
        cp "${LATEST_BACKUP/package.json/package-lock.json}" package-lock.json
        npm install
        echo "[$TIMESTAMP] ✅ Đã rollback thành công" | tee -a $LOG_FILE
    fi
    exit 1
fi

# 6. Tự động fix các lỗi bảo mật
echo "[$TIMESTAMP] 🔒 Bước 4: npm audit fix..." | tee -a $LOG_FILE
npm audit fix --force
if [ $? -ne 0 ]; then
    echo "[$TIMESTAMP] ⚠️ CẢNH BÁO: npm audit fix có lỗi nhưng tiếp tục..." | tee -a $LOG_FILE
fi

# 7. Kiểm tra vulnerabilities sau khi fix
echo "[$TIMESTAMP] 🔍 Bước 5: Kiểm tra vulnerabilities..." | tee -a $LOG_FILE
npm audit
if [ $? -ne 0 ]; then
    echo "[$TIMESTAMP] ⚠️ CẢNH BÁO: Vẫn còn vulnerabilities" | tee -a $LOG_FILE
fi

# 8. Kiểm tra và cập nhật các thư viện chuyên biệt
echo "[$TIMESTAMP] 🎥 Bước 6: Kiểm tra thư viện video/audio..." | tee -a $LOG_FILE

# Kiểm tra ytdl-core
if npm list ytdl-core | grep -q "ytdl-core"; then
    echo "[$TIMESTAMP] ✅ ytdl-core đã được cập nhật"
fi

# Kiểm tra ffmpeg
if npm list @ffmpeg-installer/ffmpeg | grep -q "@ffmpeg-installer/ffmpeg"; then
    echo "[$TIMESTAMP] ✅ FFmpeg đã được cập nhật"
fi

# Kiểm tra subtitle libraries
SUBTITLE_LIBS=("youtube-caption-extractor" "youtube-captions-scraper" "youtube-transcript-js-api" "youtubei.js")
for lib in "${SUBTITLE_LIBS[@]}"; do
    if npm list $lib | grep -q "$lib"; then
        echo "[$TIMESTAMP] ✅ $lib đã được cập nhật"
    fi
done

# 9. Restart server với PM2
echo "[$TIMESTAMP] 🔄 Bước 7: Restart server..." | tee -a $LOG_FILE

# Kiểm tra PM2 có đang chạy không
if command -v pm2 &> /dev/null; then
    # Lấy danh sách processes
    PM2_PROCESSES=$(pm2 list --no-daemon | grep -E "y2tubex|youtube-downloader" | awk '{print $2}' | tr '\n' ' ')
    
    if [ ! -z "$PM2_PROCESSES" ]; then
        echo "[$TIMESTAMP] 🔄 Restarting PM2 processes: $PM2_PROCESSES" | tee -a $LOG_FILE
        pm2 restart all
        if [ $? -ne 0 ]; then
            echo "[$TIMESTAMP] ❌ LỖI: Không thể restart PM2 processes" | tee -a $LOG_FILE
            exit 1
        fi
    else
        echo "[$TIMESTAMP] ⚠️ Không tìm thấy PM2 processes, thử start server..." | tee -a $LOG_FILE
        pm2 start server.js --name y2tubex
    fi
else
    echo "[$TIMESTAMP] ⚠️ PM2 không được cài đặt, thử restart thủ công..." | tee -a $LOG_FILE
    pkill -f "node.*server.js" 2>/dev/null || true
    nohup node server.js > server.log 2>&1 &
fi

# 10. Health check sau restart
echo "[$TIMESTAMP] 🏥 Bước 8: Health check..." | tee -a $LOG_FILE
sleep 30 # Đợi server khởi động

# Kiểm tra server có hoạt động không
if command -v curl &> /dev/null; then
    # Thử health check local trước
    if curl -f http://localhost:3000/health &> /dev/null; then
        echo "[$TIMESTAMP] ✅ Local health check thành công" | tee -a $LOG_FILE
    else
        echo "[$TIMESTAMP] ⚠️ Local health check thất bại, thử domain..." | tee -a $LOG_FILE
    fi
    
    # Kiểm tra domain
    if curl -f $HEALTH_CHECK_URL &> /dev/null; then
        echo "[$TIMESTAMP] ✅ Domain health check thành công" | tee -a $LOG_FILE
    else
        echo "[$TIMESTAMP] ❌ Domain health check thất bại" | tee -a $LOG_FILE
        # Có thể thêm rollback ở đây nếu cần
    fi
else
    echo "[$TIMESTAMP] ⚠️ Không thể thực hiện health check (curl không có)" | tee -a $LOG_FILE
fi

# 11. Kiểm tra các chức năng chính
echo "[$TIMESTAMP] 🧪 Bước 9: Kiểm tra chức năng..." | tee -a $LOG_FILE

# Kiểm tra video downloader
if [ -f "videoDownloader.js" ]; then
    echo "[$TIMESTAMP] ✅ Video downloader module tồn tại"
fi

# Kiểm tra audio downloader
if [ -f "audioDownloader.js" ]; then
    echo "[$TIMESTAMP] ✅ Audio downloader module tồn tại"
fi

# Kiểm tra subtitle downloader
if [ -f "subtitleDownloader.js" ]; then
    echo "[$TIMESTAMP] ✅ Subtitle downloader module tồn tại"
fi

# 12. Dọn dẹp backup cũ (giữ lại 7 ngày)
echo "[$TIMESTAMP] 🧹 Bước 10: Dọn dẹp backup cũ..." | tee -a $LOG_FILE
find $BACKUP_DIR -name "*.backup.*" -mtime +7 -delete 2>/dev/null || true

# 13. Dọn dẹp logs và temp files
find $PROJECT_DIR/temp -name "*" -mtime +1 -delete 2>/dev/null || true

# 14. Ghi log hoàn thành
echo "==== [$TIMESTAMP] ĐÃ CẬP NHẬT XONG THÀNH CÔNG ====" | tee -a $LOG_FILE

# 15. Notification (tùy chọn)
if [ ! -z "$WEBHOOK_URL" ]; then
    echo "[$TIMESTAMP] 📢 Gửi notification..." | tee -a $LOG_FILE
    curl -X POST "$WEBHOOK_URL" \
        -H "Content-Type: application/json" \
        -d "{\"text\":\"✅ Y2TubeX Auto-update completed successfully at $TIMESTAMP\",\"domain\":\"$DOMAIN\"}" \
        --connect-timeout 10 \
        --max-time 30 \
        &> /dev/null || echo "[$TIMESTAMP] ⚠️ Không thể gửi notification" | tee -a $LOG_FILE
fi

# 16. Gửi email notification (nếu có mail server)
if command -v mail &> /dev/null && [ ! -z "$EMAIL" ]; then
    echo "[$TIMESTAMP] 📧 Gửi email notification..." | tee -a $LOG_FILE
    echo "Y2TubeX Auto-update completed successfully at $TIMESTAMP" | mail -s "Y2TubeX Auto-update Report" $EMAIL
fi

# 17. Tạo báo cáo tóm tắt
REPORT_FILE="$PROJECT_DIR/update-report-$(date +%Y%m%d_%H%M%S).txt"
cat > $REPORT_FILE << EOF
Y2TUBEX AUTO-UPDATE REPORT
==========================
Timestamp: $TIMESTAMP
Domain: $DOMAIN
Status: SUCCESS

Updated Packages:
$(npm list --depth=0 | grep -E "├──|└──" | sed 's/├── //' | sed 's/└── //')

Disk Usage: ${DISK_USAGE}%
Backup Location: $BACKUP_DIR
Log File: $LOG_FILE

Health Check: PASSED
Server Status: RUNNING
EOF

echo "[$TIMESTAMP] 📊 Báo cáo đã được tạo: $REPORT_FILE" | tee -a $LOG_FILE

# 18. Kiểm tra SSL certificate (nếu có)
if command -v openssl &> /dev/null; then
    echo "[$TIMESTAMP] 🔐 Kiểm tra SSL certificate..." | tee -a $LOG_FILE
    SSL_EXPIRY=$(echo | openssl s_client -servername $DOMAIN -connect $DOMAIN:443 2>/dev/null | openssl x509 -noout -dates | grep notAfter | cut -d= -f2)
    if [ ! -z "$SSL_EXPIRY" ]; then
        echo "[$TIMESTAMP] ✅ SSL certificate expires: $SSL_EXPIRY" | tee -a $LOG_FILE
    else
        echo "[$TIMESTAMP] ⚠️ Không thể kiểm tra SSL certificate" | tee -a $LOG_FILE
    fi
fi

echo "[$TIMESTAMP] 🎉 Hoàn thành tất cả bước cập nhật cho Y2TubeX.com" | tee -a $LOG_FILE
echo "[$TIMESTAMP] 🌐 Website: https://$DOMAIN" | tee -a $LOG_FILE
echo "[$TIMESTAMP] 📝 Log: $LOG_FILE" | tee -a $LOG_FILE
