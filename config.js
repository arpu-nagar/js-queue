const path = require('path');

require('dotenv').config();

const config = {
  server: {
    nodeEnv: process.env.NODE_ENV || 'development',
    port: parseInt(process.env.PORT) || 3000,
    host: process.env.HOST || 'localhost',
    isDevelopment: process.env.NODE_ENV === 'development',
    isProduction: process.env.NODE_ENV === 'production'
  },

  queue: {
    processingDelayMs: parseInt(process.env.JOB_PROCESSING_DELAY_MS) || 1000,
    failureRate: parseFloat(process.env.JOB_FAILURE_RATE) || 0.1,
    maxConcurrentJobs: parseInt(process.env.MAX_CONCURRENT_JOBS) || 1,
    maxJobsInMemory: parseInt(process.env.MAX_JOBS_IN_MEMORY) || 10000,
    jobTimeoutMs: parseInt(process.env.JOB_TIMEOUT_MS) || 30000
  },

  logging: {
    level: process.env.LOG_LEVEL || (process.env.NODE_ENV === 'production' ? 'info' : 'debug'),
    fileEnabled: process.env.LOG_FILE_ENABLED === 'true' || process.env.NODE_ENV === 'production',
    dir: process.env.LOG_DIR || path.join(__dirname, 'logs'),
    maxSize: process.env.LOG_MAX_SIZE || '10m',
    maxFiles: process.env.LOG_MAX_FILES || '14d'
  },

  security: {
    corsOrigin: process.env.CORS_ORIGIN || (process.env.NODE_ENV === 'production' ? false : '*'),
    rateLimitWindowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
    rateLimitMaxRequests: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS) || 1000
  },

  healthCheck: {
    enabled: process.env.HEALTH_CHECK_ENABLED !== 'false',
    path: process.env.HEALTH_CHECK_PATH || '/health'
  },

  monitoring: {
    enabled: process.env.METRICS_ENABLED === 'true',
    path: process.env.METRICS_PATH || '/metrics'
  }
};

config.validate = function() {
  const errors = [];

  if (config.server.port < 1 || config.server.port > 65535) {
    errors.push('PORT must be between 1 and 65535');
  }

  if (config.queue.processingDelayMs < 0) {
    errors.push('JOB_PROCESSING_DELAY_MS must be non-negative');
  }

  if (config.queue.failureRate < 0 || config.queue.failureRate > 1) {
    errors.push('JOB_FAILURE_RATE must be between 0 and 1');
  }

  if (config.queue.maxConcurrentJobs < 1) {
    errors.push('MAX_CONCURRENT_JOBS must be at least 1');
  }

  if (config.queue.maxJobsInMemory < 1) {
    errors.push('MAX_JOBS_IN_MEMORY must be at least 1');
  }

  if (errors.length > 0) {
    throw new Error(`Configuration validation failed:\n${errors.join('\n')}`);
  }
};

module.exports = config;