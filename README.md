# YouTube Downloader

A powerful YouTube video, audio, and subtitle downloader built with Node.js, optimized for Ubuntu and other Linux distributions.

## 🌟 Features

### Video Download
- Download videos in multiple qualities (High, Medium, Low)
- Support for various video formats (MP4, WebM)
- Automatic format selection based on quality preference
- Progress tracking with real-time updates

### Audio Download
- Extract audio from videos in MP3 and WAV formats
- Multiple quality options (320k, 192k, 128k for MP3)
- Automatic audio processing with FFmpeg
- Dedicated audio downloader module

### Subtitle Download
- Download subtitles in multiple languages
- Support for manual and auto-generated subtitles
- Multiple output formats (SRT, VTT, TXT)
- Automatic language detection based on IP location
- Download all available subtitles at once

### Platform Support
- YouTube (primary support)
- TikTok/Douyin (via RapidAPI)
- Facebook (via RapidAPI)
- Instagram (via RapidAPI)
- Twitter (via RapidAPI)

### Technical Features
- Rate limiting and request throttling
- Automatic file cleanup and management
- Comprehensive error handling and logging
- Ubuntu/Linux optimized with proper permissions
- Docker support
- PM2 and systemd service integration

## 🚀 Quick Start

### Prerequisites

- Ubuntu 20.04+ or other Linux distributions
- Node.js 16.0.0 or higher
- FFmpeg
- yt-dlp

### Installation

1. **Clone the repository:**
   ```bash
   git clone https://github.com/yourusername/youtube-downloader.git
   cd youtube-downloader
   ```

2. **Run the Ubuntu installation script:**
   ```bash
   chmod +x install-ubuntu.sh
   ./install-ubuntu.sh
   ```

3. **Configure environment variables:**
   ```bash
   nano .env
   ```
   
   Add your API keys:
   ```env
   YOUTUBE_API_KEY=your_youtube_api_key_here
   RAPIDAPI_KEY=your_rapidapi_key_here
   ```

4. **Start the application:**
   ```bash
   ./start.sh
   ```

The application will be available at `http://localhost:3000`

## 📁 Project Structure

```
youtube-downloader/
├── server.js              # Main server file
├── audioDownloader.js     # Audio download processing
├── videoDownloader.js     # Video download processing
├── subtitleDownloader.js  # Subtitle download processing
├── utils.js              # Utility functions
├── config.js             # Configuration settings
├── package.json          # Dependencies
├── install-ubuntu.sh     # Ubuntu installation script
├── start.sh              # Startup script
├── ecosystem.config.js   # PM2 configuration
├── Dockerfile            # Docker configuration
├── downloads/            # Downloaded videos and audio
├── subtitles/            # Downloaded subtitles
├── temp/                 # Temporary files
├── thumbnails/           # Video thumbnails
├── logs/                 # Application logs
└── public/               # Frontend files
    ├── index.html        # Main interface
    ├── script.js         # Frontend JavaScript
    ├── styles.css        # Styling
    └── js/               # Additional JavaScript modules
```

## 🔧 Configuration

### Environment Variables

Create a `.env` file in the root directory:

```env
# Server Configuration
PORT=3000
HOST=0.0.0.0
NODE_ENV=production

# API Keys
YOUTUBE_API_KEY=your_youtube_api_key_here
RAPIDAPI_KEY=your_rapidapi_key_here

# Directory Configuration
DOWNLOAD_DIR=./downloads
SUBTITLE_DIR=./subtitles
THUMBNAIL_DIR=./thumbnails
LOG_DIR=./logs

# Rate Limiting
RATE_LIMIT_WINDOW_MS=900000
RATE_LIMIT_MAX_REQUESTS=100

# FFmpeg Configuration
FFMPEG_THREADS=auto
FFMPEG_PRESET=medium
FFMPEG_CRF=23

# Logging Configuration
LOG_LEVEL=info
LOG_MAX_SIZE=20m
LOG_MAX_FILES=5
```

### API Keys

1. **YouTube API Key:**
   - Go to [Google Cloud Console](https://console.cloud.google.com/)
   - Create a new project or select existing one
   - Enable YouTube Data API v3
   - Create credentials (API Key)
   - Add the key to your `.env` file

2. **RapidAPI Key:**
   - Sign up at [RapidAPI](https://rapidapi.com/)
   - Subscribe to "All Media Downloader" API
   - Get your API key
   - Add the key to your `.env` file

## 🎯 Usage

### Web Interface

1. Open your browser and go to `http://localhost:3000`
2. Enter a YouTube URL
3. Select download type (Video, Audio, or Subtitle)
4. Choose quality and format options
5. Click download and wait for completion

### API Endpoints

#### Download Video
```bash
POST /api/download
Content-Type: application/json

{
  "url": "https://www.youtube.com/watch?v=VIDEO_ID",
  "platform": "youtube",
  "type": "video",
  "quality": "high"
}
```

#### Download Audio
```bash
POST /api/download
Content-Type: application/json

{
  "url": "https://www.youtube.com/watch?v=VIDEO_ID",
  "platform": "youtube",
  "type": "audio",
  "format": "mp3",
  "quality": "high"
}
```

#### Download Subtitle
```bash
POST /api/download-subtitle
Content-Type: application/json

{
  "url": "https://www.youtube.com/watch?v=VIDEO_ID",
  "platform": "youtube",
  "targetLanguage": "en",
  "formatPreference": "srt"
}
```

#### Download All Subtitles
```bash
POST /api/download-all-subtitles
Content-Type: application/json

{
  "url": "https://www.youtube.com/watch?v=VIDEO_ID"
}
```

#### Get Download Progress
```bash
GET /api/download-progress/{downloadId}
```

## 🐳 Docker Support

### Build and Run with Docker

```bash
# Build the image
docker build -t youtube-downloader .

# Run the container
docker run -d \
  --name youtube-downloader \
  -p 3000:3000 \
  -v $(pwd)/downloads:/app/downloads \
  -v $(pwd)/subtitles:/app/subtitles \
  -v $(pwd)/temp:/app/temp \
  -v $(pwd)/logs:/app/logs \
  youtube-downloader
```

### Docker Compose

Create a `docker-compose.yml` file:

```yaml
version: '3.8'
services:
  youtube-downloader:
    build: .
    ports:
      - "3000:3000"
    volumes:
      - ./downloads:/app/downloads
      - ./subtitles:/app/subtitles
      - ./temp:/app/temp
      - ./logs:/app/logs
      - ./.env:/app/.env
    environment:
      - NODE_ENV=production
    restart: unless-stopped
```

Run with:
```bash
docker-compose up -d
```

## 🔄 Process Management

### PM2 (Recommended)

```bash
# Install PM2 globally
npm install -g pm2

# Start the application
pm2 start ecosystem.config.js

# Monitor the application
pm2 monit

# View logs
pm2 logs youtube-downloader

# Restart the application
pm2 restart youtube-downloader

# Stop the application
pm2 stop youtube-downloader
```

### Systemd Service

```bash
# Start the service
sudo systemctl start youtube-downloader

# Enable auto-start
sudo systemctl enable youtube-downloader

# Check status
sudo systemctl status youtube-downloader

# View logs
sudo journalctl -u youtube-downloader -f
```

## 📊 Monitoring and Logs

### Log Files

- `logs/app.log` - Application logs
- `logs/error.log` - Error logs
- `logs/combined.log` - Combined logs (PM2)

### Health Check

```bash
curl http://localhost:3000/health
```

Response:
```json
{
  "status": "OK",
  "timestamp": "2024-01-01T00:00:00.000Z",
  "uptime": 3600,
  "memory": {
    "rss": 123456789,
    "heapTotal": 987654321,
    "heapUsed": 123456789
  },
  "platform": "linux",
  "arch": "x64",
  "nodeVersion": "v18.17.0"
}
```

## 🔒 Security Features

- Rate limiting to prevent abuse
- Input validation and sanitization
- CORS protection
- File type validation
- Automatic cleanup of temporary files
- Proper file permissions on Ubuntu

## 🛠️ Troubleshooting

### Common Issues

1. **FFmpeg not found:**
   ```bash
   sudo apt update
   sudo apt install ffmpeg
   ```

2. **yt-dlp not found:**
   ```bash
   sudo curl -L https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp -o /usr/local/bin/yt-dlp
   sudo chmod a+rx /usr/local/bin/yt-dlp
   ```

3. **Permission denied errors:**
   ```bash
   sudo chown -R $USER:$USER downloads subtitles temp logs
   chmod 755 downloads subtitles temp logs
   ```

4. **Port already in use:**
   ```bash
   # Find process using port 3000
   sudo lsof -i :3000
   
   # Kill the process
   sudo kill -9 <PID>
   ```

### Log Analysis

```bash
# View real-time logs
tail -f logs/app.log

# Search for errors
grep "ERROR" logs/app.log

# View recent downloads
grep "Download completed" logs/app.log
```

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## 🙏 Acknowledgments

- [@distube/ytdl-core](https://github.com/distubejs/ytdl-core) - YouTube video downloader
- [yt-dlp](https://github.com/yt-dlp/yt-dlp) - Feature-rich command-line audio/video downloader
- [FFmpeg](https://ffmpeg.org/) - Multimedia framework
- [Express.js](https://expressjs.com/) - Web application framework
- [PM2](https://pm2.keymetrics.io/) - Process manager for Node.js

## 📞 Support

If you encounter any issues or have questions:

1. Check the [troubleshooting section](#troubleshooting)
2. Search existing [issues](https://github.com/yourusername/youtube-downloader/issues)
3. Create a new issue with detailed information

---

**Happy downloading! 🎵**#   y 2 t u b e x  
 