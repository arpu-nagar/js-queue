const express = require('express');
const { Server } = require('socket.io');
const http = require('http');
const path = require('path');
const helmet = require('helmet');
const cors = require('cors');
const compression = require('compression');

const config = require('./config');
const logger = require('./logger');

/**
 * Production-ready Job Queue System
 * 
 * A robust, configurable job queue implementation with:
 * - Sequential job processing with configurable delays
 * - Comprehensive logging and monitoring
 * - Environment-based configuration
 * - Security middleware
 * - Health checks and graceful shutdown
 * 
 * @class JobQueue
 */
class JobQueue {
  /**
   * Creates a new JobQueue instance
   * 
   * @param {Object} io - Socket.IO server instance for real-time updates
   * @param {Object} options - Configuration options
   * @param {number} options.processingDelayMs - Delay between job processing (default: 1000ms)
   * @param {number} options.failureRate - Probability of job failure for testing (0-1, default: 0.1)
   * @param {number} options.maxJobsInMemory - Maximum number of jobs to keep in memory (default: 10000)
   * @param {number} options.jobTimeoutMs - Maximum time a job can run before timeout (default: 30000ms)
   */
  constructor(io, options = {}) {
    this.io = io;
    this.logger = logger.createComponentLogger('JobQueue');
    
    this.config = {
      processingDelayMs: options.processingDelayMs || config.queue.processingDelayMs,
      failureRate: options.failureRate || config.queue.failureRate,
      maxJobsInMemory: options.maxJobsInMemory || config.queue.maxJobsInMemory,
      jobTimeoutMs: options.jobTimeoutMs || config.queue.jobTimeoutMs
    };

    this.jobs = new Map();
    this.jobsArray = [];
    this.isProcessing = false;
    this.currentJobTimeout = null;
    this.startTime = new Date();
    
    this.stats = {
      total: 0,
      completed: 0,
      failed: 0,
      queued: 0,
      processing: 0,
      averageProcessingTime: 0,
      totalProcessingTime: 0
    };

    this.logger.info('JobQueue initialized', {
      config: this.config,
      startTime: this.startTime
    });
  }

  /**
   * Adds a single job to the queue
   * 
   * @param {Object} data - Job data/payload
   * @param {Object} options - Job options
   * @param {number} options.priority - Job priority (higher = processed first, default: 0)
   * @param {number} options.timeoutMs - Job-specific timeout override
   * @param {number} options.retries - Number of retry attempts (default: 0)
   * @returns {Object} The created job object
   */
  addJob(data = {}, options = {}) {
    if (this.jobs.size >= this.config.maxJobsInMemory) {
      this.cleanupOldJobs();
      if (this.jobs.size >= this.config.maxJobsInMemory) {
        const error = new Error('Job queue is at maximum capacity');
        this.logger.warn('Job queue at capacity', {
          currentSize: this.jobs.size,
          maxSize: this.config.maxJobsInMemory
        });
        throw error;
      }
    }

    const job = {
      id: `job_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      data,
      status: 'queued',
      priority: options.priority || 0,
      timeoutMs: options.timeoutMs || this.config.jobTimeoutMs,
      retries: options.retries || 0,
      maxRetries: options.retries || 0,
      createdAt: new Date(),
      startedAt: null,
      completedAt: null,
      processingTimeMs: null,
      error: null,
      attempts: 0
    };

    this.jobs.set(job.id, job);
    this.jobsArray.push(job);
    this.stats.total++;
    this.stats.queued++;

    const jobLogger = this.logger.createJobLogger(job.id);
    jobLogger.info('Job queued', {
      data: job.data,
      priority: job.priority,
      timeoutMs: job.timeoutMs
    });

    this.emitJobUpdate('job:queued', job);
    this.emitQueueStatus();

    if (!this.isProcessing) {
      setImmediate(() => this.processNext());
    }

    return job;
  }

  /**
   * Adds multiple jobs to the queue in bulk
   * 
   * @param {number} count - Number of jobs to create
   * @param {Object} baseData - Base data for all jobs
   * @param {Object} options - Options for all jobs
   * @returns {Array} Array of created job objects
   */
  addBulkJobs(count, baseData = {}, options = {}) {
    const jobs = [];
    const maxBulkSize = Math.min(count, 1000);

    this.logger.info('Adding bulk jobs', {
      requestedCount: count,
      actualCount: maxBulkSize,
      baseData
    });

    for (let i = 0; i < maxBulkSize; i++) {
      const jobData = {
        ...baseData,
        batch: true,
        batchIndex: i + 1,
        batchTotal: maxBulkSize
      };
      
      try {
        const job = this.addJob(jobData, options);
        jobs.push(job);
      } catch (error) {
        this.logger.error('Failed to add job in bulk operation', {
          batchIndex: i + 1,
          error: error.message
        });
        break;
      }
    }

    this.logger.info('Bulk jobs added', {
      successful: jobs.length,
      failed: maxBulkSize - jobs.length
    });

    return jobs;
  }

  /**
   * Processes the next job in the queue
   * 
   * Jobs are processed in priority order (highest first), then FIFO.
   * Only one job is processed at a time (sequential processing).
   * 
   * @private
   */
  async processNext() {
    if (this.isProcessing) {
      return;
    }

    const nextJob = this.getNextJob();
    if (!nextJob) {
      return;
    }

    this.isProcessing = true;
    const jobLogger = this.logger.createJobLogger(nextJob.id);

    try {
      nextJob.status = 'processing';
      nextJob.startedAt = new Date();
      nextJob.attempts++;
      this.stats.queued--;
      this.stats.processing++;

      jobLogger.info('Job processing started', {
        attempt: nextJob.attempts,
        maxRetries: nextJob.maxRetries,
        timeoutMs: nextJob.timeoutMs
      });

      this.emitJobUpdate('job:processing', nextJob);
      this.emitQueueStatus();

      const result = await this.executeJob(nextJob);

      nextJob.status = 'completed';
      nextJob.completedAt = new Date();
      nextJob.processingTimeMs = nextJob.completedAt - nextJob.startedAt;
      
      this.stats.processing--;
      this.stats.completed++;
      this.updateProcessingTimeStats(nextJob.processingTimeMs);

      jobLogger.info('Job completed successfully', {
        processingTimeMs: nextJob.processingTimeMs,
        result: typeof result === 'object' ? '[Object]' : result
      });

      this.emitJobUpdate('job:completed', nextJob);

    } catch (error) {
      jobLogger.error('Job execution failed', {
        error: error.message,
        attempt: nextJob.attempts,
        maxRetries: nextJob.maxRetries
      });

      if (nextJob.attempts < nextJob.maxRetries + 1) {
        nextJob.status = 'queued';
        nextJob.startedAt = null;
        this.stats.processing--;
        this.stats.queued++;
        
        jobLogger.info('Job queued for retry', {
          nextAttempt: nextJob.attempts + 1
        });
        
        this.emitJobUpdate('job:retry', nextJob);
      } else {
        nextJob.status = 'failed';
        nextJob.error = error.message;
        nextJob.completedAt = new Date();
        nextJob.processingTimeMs = nextJob.completedAt - nextJob.startedAt;
        
        this.stats.processing--;
        this.stats.failed++;

        this.emitJobUpdate('job:failed', nextJob);
      }
    } finally {
      if (this.currentJobTimeout) {
        clearTimeout(this.currentJobTimeout);
        this.currentJobTimeout = null;
      }
    }

    this.emitQueueStatus();
    this.isProcessing = false;

    setTimeout(() => {
      this.processNext();
    }, this.config.processingDelayMs);
  }

  /**
   * Executes a job with timeout protection
   * 
   * @private
   * @param {Object} job - The job to execute
   * @returns {Promise} Promise that resolves with job result or rejects with error
   */
  async executeJob(job) {
    return new Promise((resolve, reject) => {
      this.currentJobTimeout = setTimeout(() => {
        reject(new Error(`Job timed out after ${job.timeoutMs}ms`));
      }, job.timeoutMs);

      const workTime = Math.random() * 500 + 500;
      
      setTimeout(() => {
        clearTimeout(this.currentJobTimeout);
        this.currentJobTimeout = null;

        const shouldFail = Math.random() < this.config.failureRate;
        
        if (shouldFail) {
          reject(new Error('Simulated job failure'));
        } else {
          resolve({
            processed: true,
            processingTime: workTime,
            timestamp: new Date()
          });
        }
      }, workTime);
    });
  }

  /**
   * Gets the next job to process based on priority and creation time
   * 
   * @private
   * @returns {Object|null} Next job to process or null if queue is empty
   */
  getNextJob() {
    const queuedJobs = this.jobsArray
      .filter(job => job.status === 'queued')
      .sort((a, b) => {
        if (a.priority !== b.priority) {
          return b.priority - a.priority;
        }
        return a.createdAt - b.createdAt;
      });

    return queuedJobs[0] || null;
  }

  /**
   * Cleans up old completed and failed jobs to free memory
   * 
   * @private
   */
  cleanupOldJobs() {
    const cutoffDate = new Date(Date.now() - 24 * 60 * 60 * 1000);
    let cleanedCount = 0;

    this.jobsArray = this.jobsArray.filter(job => {
      if ((job.status === 'completed' || job.status === 'failed') && 
          job.completedAt < cutoffDate) {
        this.jobs.delete(job.id);
        cleanedCount++;
        return false;
      }
      return true;
    });

    if (cleanedCount > 0) {
      this.logger.info('Cleaned up old jobs', {
        cleanedCount,
        remainingJobs: this.jobs.size
      });
    }
  }

  /**
   * Updates processing time statistics
   * 
   * @private
   * @param {number} processingTime - Processing time in milliseconds
   */
  updateProcessingTimeStats(processingTime) {
    this.stats.totalProcessingTime += processingTime;
    this.stats.averageProcessingTime = Math.round(
      this.stats.totalProcessingTime / this.stats.completed
    );
  }

  /**
   * Emits job update events to connected clients
   * 
   * @private
   * @param {string} event - Event name
   * @param {Object} job - Job object
   */
  emitJobUpdate(event, job) {
    const safeJob = {
      id: job.id,
      status: job.status,
      priority: job.priority,
      createdAt: job.createdAt,
      startedAt: job.startedAt,
      completedAt: job.completedAt,
      processingTimeMs: job.processingTimeMs,
      error: job.error,
      attempts: job.attempts
    };

    this.io.emit(event, safeJob);
  }

  /**
   * Emits current queue status to all connected clients
   * 
   * @private
   */
  emitQueueStatus() {
    const status = this.getStatus();
    this.io.emit('queue:status', status);
  }

  /**
   * Gets current queue status and statistics
   * 
   * @returns {Object} Queue status object
   */
  getStatus() {
    const uptime = Date.now() - this.startTime.getTime();
    
    return {
      ...this.stats,
      queued: this.jobsArray.filter(job => job.status === 'queued').length,
      processing: this.jobsArray.filter(job => job.status === 'processing').length,
      totalJobs: this.jobs.size,
      uptime,
      config: {
        processingDelayMs: this.config.processingDelayMs,
        maxJobsInMemory: this.config.maxJobsInMemory,
        failureRate: this.config.failureRate
      },
      jobs: this.jobsArray.slice(-50).map(job => ({
        id: job.id,
        status: job.status,
        priority: job.priority,
        createdAt: job.createdAt,
        startedAt: job.startedAt,
        completedAt: job.completedAt,
        processingTimeMs: job.processingTimeMs,
        error: job.error,
        attempts: job.attempts
      }))
    };
  }

  /**
   * Gets a job by ID
   * 
   * @param {string} jobId - Job ID
   * @returns {Object|null} Job object or null if not found
   */
  getJob(jobId) {
    return this.jobs.get(jobId) || null;
  }

  /**
   * Cancels a queued job
   * 
   * @param {string} jobId - Job ID to cancel
   * @returns {boolean} True if job was cancelled, false if not found or already processing
   */
  cancelJob(jobId) {
    const job = this.jobs.get(jobId);
    if (!job || job.status !== 'queued') {
      return false;
    }

    job.status = 'cancelled';
    job.completedAt = new Date();
    this.stats.queued--;

    const jobLogger = this.logger.createJobLogger(jobId);
    jobLogger.info('Job cancelled');

    this.emitJobUpdate('job:cancelled', job);
    this.emitQueueStatus();

    return true;
  }

  /**
   * Gets queue health metrics
   * 
   * @returns {Object} Health metrics
   */
  getHealthMetrics() {
    const uptime = Date.now() - this.startTime.getTime();
    const memoryUsage = process.memoryUsage();
    
    return {
      status: this.isProcessing ? 'processing' : 'idle',
      uptime,
      jobsInMemory: this.jobs.size,
      queueLength: this.jobsArray.filter(job => job.status === 'queued').length,
      averageProcessingTime: this.stats.averageProcessingTime,
      successRate: this.stats.total > 0 ? 
        Math.round((this.stats.completed / this.stats.total) * 100) : 0,
      memoryUsage: {
        rss: Math.round(memoryUsage.rss / 1024 / 1024),
        heapUsed: Math.round(memoryUsage.heapUsed / 1024 / 1024),
        heapTotal: Math.round(memoryUsage.heapTotal / 1024 / 1024)
      }
    };
  }
}

config.validate();

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: config.security.corsOrigin,
    methods: ['GET', 'POST']
  }
});

const appLogger = logger.createComponentLogger('ExpressApp');
const jobQueue = new JobQueue(io, config.queue);

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", "data:", "https:"],
    },
  },
}));

app.use(cors({
  origin: config.security.corsOrigin,
  credentials: true
}));

app.use(compression());
app.use(express.json({ limit: '1mb' }));
app.use(express.static('public'));

app.use((req, res, next) => {
  const start = Date.now();
  
  res.on('finish', () => {
    const duration = Date.now() - start;
    appLogger.info('HTTP Request', {
      method: req.method,
      url: req.url,
      status: res.statusCode,
      duration,
      userAgent: req.get('User-Agent'),
      ip: req.ip
    });
  });
  
  next();
});

if (config.healthCheck.enabled) {
  app.get(config.healthCheck.path, (req, res) => {
    const health = {
      status: 'healthy',
      timestamp: new Date(),
      uptime: process.uptime(),
      version: require('./package.json').version,
      environment: config.server.nodeEnv,
      queue: jobQueue.getHealthMetrics()
    };

    res.json(health);
  });
}

app.post('/api/jobs', (req, res) => {
  try {
    const { data, options } = req.body;
    const job = jobQueue.addJob(data || {}, options || {});
    
    res.json({
      success: true,
      job: {
        id: job.id,
        status: job.status,
        priority: job.priority,
        createdAt: job.createdAt
      }
    });
  } catch (error) {
    appLogger.error('Failed to add job', {
      error: error.message,
      requestBody: req.body
    });
    
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

app.post('/api/jobs/bulk', (req, res) => {
  try {
    const { count = 1, data, options } = req.body;
    const sanitizedCount = Math.min(Math.max(count, 1), 1000);
    
    const jobs = jobQueue.addBulkJobs(sanitizedCount, data || {}, options || {});
    
    res.json({
      success: true,
      message: `${jobs.length} jobs added to queue`,
      jobs: jobs.map(job => ({
        id: job.id,
        status: job.status,
        priority: job.priority,
        createdAt: job.createdAt
      }))
    });
  } catch (error) {
    appLogger.error('Failed to add bulk jobs', {
      error: error.message,
      requestBody: req.body
    });
    
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

app.get('/api/status', (req, res) => {
  try {
    res.json({
      success: true,
      status: jobQueue.getStatus()
    });
  } catch (error) {
    appLogger.error('Failed to get status', {
      error: error.message
    });
    
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

app.get('/api/jobs/:jobId', (req, res) => {
  try {
    const job = jobQueue.getJob(req.params.jobId);
    
    if (!job) {
      return res.status(404).json({
        success: false,
        error: 'Job not found'
      });
    }

    res.json({
      success: true,
      job: {
        id: job.id,
        status: job.status,
        priority: job.priority,
        data: job.data,
        createdAt: job.createdAt,
        startedAt: job.startedAt,
        completedAt: job.completedAt,
        processingTimeMs: job.processingTimeMs,
        error: job.error,
        attempts: job.attempts
      }
    });
  } catch (error) {
    appLogger.error('Failed to get job', {
      error: error.message,
      jobId: req.params.jobId
    });
    
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

app.delete('/api/jobs/:jobId', (req, res) => {
  try {
    const cancelled = jobQueue.cancelJob(req.params.jobId);
    
    if (!cancelled) {
      return res.status(404).json({
        success: false,
        error: 'Job not found or cannot be cancelled'
      });
    }

    res.json({
      success: true,
      message: 'Job cancelled successfully'
    });
  } catch (error) {
    appLogger.error('Failed to cancel job', {
      error: error.message,
      jobId: req.params.jobId
    });
    
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

app.use((error, req, res, next) => {
  appLogger.error('Unhandled error', {
    error: error.message,
    stack: error.stack,
    url: req.url,
    method: req.method
  });

  res.status(500).json({
    success: false,
    error: config.server.isProduction ? 'Internal server error' : error.message
  });
});

app.use((req, res) => {
  res.status(404).json({
    success: false,
    error: 'Endpoint not found'
  });
});

io.on('connection', (socket) => {
  appLogger.info('Client connected', {
    socketId: socket.id,
    address: socket.handshake.address
  });
  
  socket.emit('queue:status', jobQueue.getStatus());

  socket.on('disconnect', (reason) => {
    appLogger.info('Client disconnected', {
      socketId: socket.id,
      reason
    });
  });

  socket.on('error', (error) => {
    appLogger.error('Socket error', {
      socketId: socket.id,
      error: error.message
    });
  });
});

server.listen(config.server.port, config.server.host, () => {
  appLogger.info('Job Queue System started', {
    port: config.server.port,
    host: config.server.host,
    environment: config.server.nodeEnv,
    pid: process.pid,
    nodeVersion: process.version
  });
});

const gracefulShutdown = (signal) => {
  appLogger.info('Shutdown signal received', { signal });
  
  server.close(() => {
    appLogger.info('HTTP server closed');
    
    io.close(() => {
      appLogger.info('Socket.IO server closed');
      
      setTimeout(() => {
        appLogger.info('Process exiting');
        process.exit(0);
      }, 1000);
    });
  });

  setTimeout(() => {
    appLogger.error('Forced shutdown due to timeout');
    process.exit(1);
  }, 10000);
};

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));

module.exports = { JobQueue, app, server, io };