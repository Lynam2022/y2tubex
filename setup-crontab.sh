#!/bin/bash
# Script thiết lập crontab cho Y2TubeX auto-update
# Chạy mỗi 6 tiếng tự động trên Ubuntu VPS

echo "==== THIẾT LẬP CRONTAB CHO Y2TUBEX AUTO-UPDATE ===="

# Cấu hình
PROJECT_DIR="/root/y2tubex"
UPDATE_SCRIPT="$PROJECT_DIR/auto-update-deps.sh"
DOMAIN="y2tubex.com"

# Kiểm tra quyền root
if [ "$EUID" -ne 0 ]; then
    echo "❌ LỖI: Script này cần chạy với quyền root"
    echo "Sử dụng: sudo bash setup-crontab.sh"
    exit 1
fi

# Kiểm tra thư mục dự án
if [ ! -d "$PROJECT_DIR" ]; then
    echo "❌ LỖI: Không tìm thấy thư mục dự án: $PROJECT_DIR"
    exit 1
fi

# Kiểm tra script update
if [ ! -f "$UPDATE_SCRIPT" ]; then
    echo "❌ LỖI: Không tìm thấy script update: $UPDATE_SCRIPT"
    exit 1
fi

# Cấp quyền thực thi cho script
chmod +x "$UPDATE_SCRIPT"
echo "✅ Đã cấp quyền thực thi cho script update"

# Tạo thư mục logs nếu chưa có
mkdir -p "$PROJECT_DIR/logs"
mkdir -p "$PROJECT_DIR/backups"

# Tạo crontab entry
CRON_JOB="0 */6 * * * cd $PROJECT_DIR && $UPDATE_SCRIPT >> $PROJECT_DIR/logs/cron.log 2>&1"

echo "📋 Crontab entry sẽ được tạo:"
echo "$CRON_JOB"
echo ""

# Kiểm tra xem đã có crontab entry chưa
if crontab -l 2>/dev/null | grep -q "$UPDATE_SCRIPT"; then
    echo "⚠️ Crontab entry đã tồn tại"
    echo "Có muốn cập nhật không? (y/n)"
    read -r response
    if [[ "$response" =~ ^([yY][eE][sS]|[yY])$ ]]; then
        # Xóa entry cũ
        crontab -l 2>/dev/null | grep -v "$UPDATE_SCRIPT" | crontab -
        echo "✅ Đã xóa crontab entry cũ"
    else
        echo "❌ Hủy thiết lập"
        exit 0
    fi
fi

# Thêm vào crontab
(crontab -l 2>/dev/null; echo "$CRON_JOB") | crontab -

if [ $? -eq 0 ]; then
    echo "✅ Đã thêm crontab entry thành công"
else
    echo "❌ LỖI: Không thể thêm crontab entry"
    exit 1
fi

# Hiển thị crontab hiện tại
echo ""
echo "📋 Crontab hiện tại:"
crontab -l

# Tạo script kiểm tra trạng thái
STATUS_SCRIPT="$PROJECT_DIR/check-status.sh"
cat > "$STATUS_SCRIPT" << 'EOF'
#!/bin/bash
# Script kiểm tra trạng thái Y2TubeX

PROJECT_DIR="/root/y2tubex"
DOMAIN="y2tubex.com"

echo "==== KIỂM TRA TRẠNG THÁI Y2TUBEX ===="
echo ""

# Kiểm tra PM2 processes
echo "🔍 PM2 Processes:"
if command -v pm2 &> /dev/null; then
    pm2 list
else
    echo "❌ PM2 không được cài đặt"
fi

echo ""

# Kiểm tra disk usage
echo "💾 Disk Usage:"
df -h /

echo ""

# Kiểm tra memory usage
echo "🧠 Memory Usage:"
free -h

echo ""

# Kiểm tra network connections
echo "🌐 Network Connections:"
netstat -tlnp | grep :3000 || echo "❌ Không tìm thấy service trên port 3000"

echo ""

# Kiểm tra SSL certificate
echo "🔐 SSL Certificate:"
if command -v openssl &> /dev/null; then
    echo | openssl s_client -servername $DOMAIN -connect $DOMAIN:443 2>/dev/null | openssl x509 -noout -dates
else
    echo "❌ OpenSSL không được cài đặt"
fi

echo ""

# Kiểm tra logs
echo "📝 Recent Logs:"
if [ -f "$PROJECT_DIR/auto-update.log" ]; then
    echo "Auto-update log (last 10 lines):"
    tail -10 "$PROJECT_DIR/auto-update.log"
else
    echo "❌ Không tìm thấy auto-update.log"
fi

echo ""

# Kiểm tra crontab
echo "⏰ Crontab Entries:"
crontab -l | grep -E "y2tubex|auto-update" || echo "❌ Không tìm thấy crontab entries"

echo ""

# Kiểm tra health check
echo "🏥 Health Check:"
if command -v curl &> /dev/null; then
    if curl -f "https://$DOMAIN/health" &> /dev/null; then
        echo "✅ Website hoạt động bình thường"
    else
        echo "❌ Website không phản hồi"
    fi
else
    echo "❌ Curl không được cài đặt"
fi

echo ""
echo "==== HOÀN THÀNH KIỂM TRA ===="
EOF

chmod +x "$STATUS_SCRIPT"
echo "✅ Đã tạo script kiểm tra trạng thái: $STATUS_SCRIPT"

# Tạo script manual update
MANUAL_SCRIPT="$PROJECT_DIR/manual-update.sh"
cat > "$MANUAL_SCRIPT" << 'EOF'
#!/bin/bash
# Script chạy update thủ công

PROJECT_DIR="/root/y2tubex"
UPDATE_SCRIPT="$PROJECT_DIR/auto-update-deps.sh"

echo "==== CHẠY UPDATE THỦ CÔNG ===="
echo "Thời gian: $(date)"
echo ""

if [ -f "$UPDATE_SCRIPT" ]; then
    echo "🚀 Bắt đầu update..."
    bash "$UPDATE_SCRIPT"
else
    echo "❌ Không tìm thấy script update"
    exit 1
fi
EOF

chmod +x "$MANUAL_SCRIPT"
echo "✅ Đã tạo script manual update: $MANUAL_SCRIPT"

# Tạo script view logs
LOGS_SCRIPT="$PROJECT_DIR/view-logs.sh"
cat > "$LOGS_SCRIPT" << 'EOF'
#!/bin/bash
# Script xem logs

PROJECT_DIR="/root/y2tubex"

echo "==== XEM LOGS Y2TUBEX ===="
echo ""

echo "📝 Auto-update log:"
if [ -f "$PROJECT_DIR/auto-update.log" ]; then
    tail -20 "$PROJECT_DIR/auto-update.log"
else
    echo "❌ Không tìm thấy auto-update.log"
fi

echo ""
echo "📝 Cron log:"
if [ -f "$PROJECT_DIR/logs/cron.log" ]; then
    tail -10 "$PROJECT_DIR/logs/cron.log"
else
    echo "❌ Không tìm thấy cron.log"
fi

echo ""
echo "📝 Server log:"
if [ -f "$PROJECT_DIR/logs/combined-$(date +%Y-%m-%d).log" ]; then
    tail -10 "$PROJECT_DIR/logs/combined-$(date +%Y-%m-%d).log"
else
    echo "❌ Không tìm thấy server log hôm nay"
fi
EOF

chmod +x "$LOGS_SCRIPT"
echo "✅ Đã tạo script view logs: $LOGS_SCRIPT"

# Tạo file cấu hình
CONFIG_FILE="$PROJECT_DIR/auto-update-config.txt"
cat > "$CONFIG_FILE" << EOF
Y2TUBEX AUTO-UPDATE CONFIGURATION
==================================
Domain: $DOMAIN
Project Directory: $PROJECT_DIR
Update Script: $UPDATE_SCRIPT
Cron Schedule: 0 */6 * * * (mỗi 6 tiếng)

Log Files:
- Auto-update: $PROJECT_DIR/auto-update.log
- Cron: $PROJECT_DIR/logs/cron.log
- Server: $PROJECT_DIR/logs/combined-*.log

Backup Directory: $PROJECT_DIR/backups

Scripts:
- Status Check: $STATUS_SCRIPT
- Manual Update: $MANUAL_SCRIPT
- View Logs: $LOGS_SCRIPT

Commands:
- Check status: $STATUS_SCRIPT
- Manual update: $MANUAL_SCRIPT
- View logs: $LOGS_SCRIPT
- Edit crontab: crontab -e
- View crontab: crontab -l
EOF

echo "✅ Đã tạo file cấu hình: $CONFIG_FILE"

echo ""
echo "==== THIẾT LẬP HOÀN TẤT ===="
echo "📅 Auto-update sẽ chạy mỗi 6 tiếng"
echo "🌐 Website: https://$DOMAIN"
echo "📁 Project: $PROJECT_DIR"
echo ""
echo "🔧 Các lệnh hữu ích:"
echo "   Kiểm tra trạng thái: $STATUS_SCRIPT"
echo "   Update thủ công: $MANUAL_SCRIPT"
echo "   Xem logs: $LOGS_SCRIPT"
echo "   Xem crontab: crontab -l"
echo "   Chỉnh sửa crontab: crontab -e"
echo ""
echo "📝 Log files:"
echo "   Auto-update: $PROJECT_DIR/auto-update.log"
echo "   Cron: $PROJECT_DIR/logs/cron.log"
echo ""
echo "🎉 Y2TubeX auto-update đã được thiết lập thành công!" 