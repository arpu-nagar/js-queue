# Job Queue System

A production-ready, modern job queue system built with Express.js and Socket.IO. Features comprehensive logging, environment-based configuration, health monitoring, and a beautiful real-time web interface.

## ✨ Features

### Core Functionality
- **Sequential Job Processing**: Jobs execute one at a time with configurable delays
- **Priority Queue Support**: Jobs can be prioritized for processing order
- **Job Retry Mechanism**: Automatic retries for failed jobs with exponential backoff
- **Real-time Updates**: Live WebSocket updates showing job status changes
- **Bulk Operations**: Add multiple jobs at once with efficient batch processing
- **Job Cancellation**: Cancel queued jobs before they start processing

### Production Features
- **Comprehensive Logging**: Structured logging with rotation and multiple levels
- **Environment Configuration**: Full .env support with validation
- **Health Monitoring**: Built-in health checks and metrics endpoints
- **Security Middleware**: Helmet, CORS, compression, and rate limiting
- **Memory Management**: Automatic cleanup of old jobs to prevent memory leaks
- **Graceful Shutdown**: Proper cleanup on process termination
- **Docker Support**: Production-ready containerization

### Web Interface
- **Modern Design**: Beautiful, responsive interface with animations and gradients
- **Real-time Dashboard**: Live statistics and job monitoring
- **Connection Status**: Visual indicators for WebSocket connectivity
- **Mobile Responsive**: Works perfectly on all device sizes

## 🚀 Quick Start

### Development Mode

1. **Install Dependencies**
   ```bash
   npm install
   ```

2. **Copy Environment File**
   ```bash
   cp .env.example .env
   ```

3. **Start Development Server**
   ```bash
   npm run dev
   ```

4. **Open Web Interface**
   ```
   http://localhost:3000
   ```

### Production Mode

1. **Install Production Dependencies**
   ```bash
   npm ci --only=production
   ```

2. **Configure Environment**
   ```bash
   cp .env.example .env
   # Edit .env with your production settings
   ```

3. **Start Production Server**
   ```bash
   npm run prod
   ```

4. **Run Health Check**
   ```bash
   npm run health
   ```

## 🐳 Docker Deployment

### Using Docker Compose (Recommended)

```bash
# Build and start the service
docker-compose up -d

# View logs
docker-compose logs -f

# Scale the service
docker-compose up -d --scale job-queue=3

# Health check
docker-compose exec job-queue npm run health
```

### Manual Docker Build

```bash
# Build image
docker build -t job-queue-system .

# Run container
docker run -d \
  -p 3000:3000 \
  --name job-queue \
  -e NODE_ENV=production \
  -e LOG_LEVEL=info \
  job-queue-system

# Check health
docker exec job-queue npm run health
```

## 📁 Project Structure

```
js-queue-system/
├── server.js                 # Simple development server
├── server-production.js      # Production server with full features
├── config.js                 # Environment configuration
├── logger.js                 # Winston logging setup
├── health-check.js           # Health monitoring script
├── public/
│   └── index.html           # Web UI with Socket.IO client
├── test.js                  # API testing script
├── package.json             # Dependencies and scripts
├── .env.example             # Environment template
├── Dockerfile               # Docker container setup
├── docker-compose.yml       # Docker Compose configuration
├── .dockerignore           # Docker ignore rules
├── .gitignore              # Git ignore rules
└── README.md               # This file
```

## ⚙️ Configuration

All configuration is managed through environment variables. Copy `.env.example` to `.env` and customize:

### Server Configuration
```env
NODE_ENV=production          # Environment: development, production
PORT=3000                   # Server port
HOST=localhost              # Server host
```

### Job Queue Configuration
```env
JOB_PROCESSING_DELAY_MS=1000      # Delay between jobs
JOB_FAILURE_RATE=0.1              # Failure rate for testing (0-1)
MAX_JOBS_IN_MEMORY=10000          # Maximum jobs in memory
JOB_TIMEOUT_MS=30000              # Job timeout
```

### Logging Configuration
```env
LOG_LEVEL=info                    # Log level: error, warn, info, debug
LOG_FILE_ENABLED=true             # Enable file logging
LOG_DIR=./logs                    # Log directory
LOG_MAX_SIZE=10m                  # Max log file size
LOG_MAX_FILES=14d                 # Log retention period
```

### Security Configuration
```env
CORS_ORIGIN=*                     # CORS origins
RATE_LIMIT_WINDOW_MS=900000       # Rate limit window
RATE_LIMIT_MAX_REQUESTS=1000      # Max requests per window
```

## 🔧 API Endpoints

### Job Management

#### POST /api/jobs
Add a single job to the queue.

**Request Body:**
```json
{
  "data": { "any": "custom data" },
  "options": {
    "priority": 5,
    "timeoutMs": 10000,
    "retries": 2
  }
}
```

**Response:**
```json
{
  "success": true,
  "job": {
    "id": "job_1635789123456_abc123",
    "status": "queued",
    "priority": 5,
    "createdAt": "2023-11-01T12:00:00.000Z"
  }
}
```

#### POST /api/jobs/bulk
Add multiple jobs at once.

**Request Body:**
```json
{
  "count": 10,
  "data": { "batch": true },
  "options": { "priority": 3 }
}
```

#### GET /api/jobs/:jobId
Get details for a specific job.

#### DELETE /api/jobs/:jobId
Cancel a queued job.

### Monitoring

#### GET /api/status
Get comprehensive queue status and statistics.

**Response:**
```json
{
  "success": true,
  "status": {
    "total": 150,
    "completed": 120,
    "failed": 8,
    "queued": 15,
    "processing": 1,
    "averageProcessingTime": 750,
    "uptime": 3600000,
    "config": { "processingDelayMs": 1000 },
    "jobs": [...]
  }
}
```

#### GET /health
Health check endpoint with detailed metrics.

**Response:**
```json
{
  "status": "healthy",
  "timestamp": "2023-11-01T12:00:00.000Z",
  "uptime": 3600,
  "version": "1.0.0",
  "environment": "production",
  "queue": {
    "status": "processing",
    "jobsInMemory": 1250,
    "queueLength": 15,
    "successRate": 92,
    "memoryUsage": {
      "rss": 45,
      "heapUsed": 32,
      "heapTotal": 48
    }
  }
}
```

## 📡 Socket.IO Events

### Client Receives:
- `job:queued` - New job added to queue
- `job:processing` - Job started processing  
- `job:completed` - Job completed successfully
- `job:failed` - Job failed (after all retries)
- `job:retry` - Job queued for retry
- `job:cancelled` - Job was cancelled
- `queue:status` - Updated queue statistics

### Job States:
- `queued` - Waiting to be processed
- `processing` - Currently being executed
- `completed` - Successfully finished
- `failed` - Failed after all retry attempts
- `cancelled` - Cancelled before processing

## 🧪 Testing

### Automated Test Suite

The `test.js` script provides comprehensive testing:

```bash
# Run all tests
npm test

# Individual test scenarios:
node test.js
```

Test scenarios include:
1. **Basic Test**: Single jobs and bulk operations
2. **Concurrent Test**: Multiple simultaneous API calls
3. **Stress Test**: High-volume rapid requests
4. **Priority Test**: Priority-based job ordering
5. **Retry Test**: Failure and retry mechanisms

### Manual Testing

Use the web interface to manually test:
- Add jobs with different priorities
- Monitor real-time status updates
- Test concurrent job additions
- Observe failure and retry behavior

## 📊 JobQueue Class Documentation

The `JobQueue` class is fully documented with JSDoc comments. Key methods:

### Constructor
```javascript
/**
 * Creates a new JobQueue instance
 * @param {Object} io - Socket.IO server instance
 * @param {Object} options - Configuration options
 */
new JobQueue(io, options)
```

### Core Methods
```javascript
// Add single job
addJob(data, options)

// Add bulk jobs
addBulkJobs(count, baseData, options)

// Get queue status
getStatus()

// Get specific job
getJob(jobId)

// Cancel job
cancelJob(jobId)

// Get health metrics
getHealthMetrics()
```

## 📈 Monitoring & Logging

### Log Levels
- **error**: Application errors, failed jobs
- **warn**: Warnings, capacity issues
- **info**: Job lifecycle, HTTP requests, connections
- **debug**: Detailed debugging information

### Log Files
- `application-YYYY-MM-DD.log`: All application logs
- `error-YYYY-MM-DD.log`: Error logs only
- `debug.log`: Debug logs (development only)

### Health Monitoring

```bash
# Check application health
npm run health

# View live logs
tail -f logs/application-$(date +%Y-%m-%d).log

# Monitor specific job
grep "Job:job_123" logs/application-*.log
```

## 🎯 Production Deployment

### Prerequisites
- Node.js 16+ 
- PM2 (for process management)
- Nginx (for reverse proxy)
- Docker (optional)

### PM2 Deployment
```bash
# Install PM2
npm install -g pm2

# Start application
pm2 start server-production.js --name job-queue

# Configure auto-restart
pm2 startup
pm2 save

# Monitor
pm2 monit
```

### Nginx Configuration
```nginx
server {
    listen 80;
    server_name your-domain.com;

    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
    }
}
```

## 🛡️ Security Considerations

- **Helmet.js**: Security headers
- **CORS**: Configurable cross-origin policies  
- **Rate Limiting**: Prevent abuse
- **Input Validation**: Sanitize all inputs
- **Error Handling**: No sensitive data in responses
- **Logging**: No secrets in logs
- **Container Security**: Non-root user in Docker

## 🔍 Troubleshooting

### Common Issues

1. **Port Already in Use**
   ```bash
   # Check what's using the port
   lsof -i :3000
   
   # Use different port
   PORT=8080 npm start
   ```

2. **Memory Issues**
   ```bash
   # Check memory usage
   npm run health
   
   # Reduce max jobs in memory
   MAX_JOBS_IN_MEMORY=5000 npm start
   ```

3. **Log File Permissions**
   ```bash
   # Create logs directory with correct permissions
   mkdir -p logs && chmod 755 logs
   ```

### Debug Mode

```bash
# Enable debug logging
LOG_LEVEL=debug npm run dev

# View debug logs
tail -f logs/debug.log
```

## 🎯 Key Requirements Met

✅ **Sequential Processing**: Configurable delays between jobs  
✅ **Concurrent API Calls**: Thread-safe job management  
✅ **Real-time UI**: WebSocket updates with connection status  
✅ **Production Ready**: Comprehensive logging, health checks, Docker  
✅ **Environment Config**: Full .env support with validation  
✅ **Documentation**: Complete JSDoc and API documentation  
✅ **No External Dependencies**: Pure JavaScript queue implementation  
✅ **Security**: Production security middleware  
✅ **Monitoring**: Health endpoints and metrics  
✅ **Scalability**: Memory management and cleanup  

## 📝 License

MIT License - Open source and production-ready!