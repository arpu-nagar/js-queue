const winston = require('winston');
const DailyRotateFile = require('winston-daily-rotate-file');
const path = require('path');
const fs = require('fs');
const config = require('./config');

const logDir = config.logging.dir;
if (!fs.existsSync(logDir)) {
  fs.mkdirSync(logDir, { recursive: true });
}

const customFormat = winston.format.combine(
  winston.format.timestamp({
    format: 'YYYY-MM-DD HH:mm:ss.SSS'
  }),
  winston.format.errors({ stack: true }),
  winston.format.printf(({ timestamp, level, message, stack, ...meta }) => {
    let log = `${timestamp} [${level.toUpperCase()}]`;
    
    if (meta.component) {
      log += ` [${meta.component}]`;
    }
    
    if (meta.jobId) {
      log += ` [Job:${meta.jobId}]`;
    }
    
    log += `: ${message}`;
    
    if (stack) {
      log += `\n${stack}`;
    }
    
    if (Object.keys(meta).filter(key => !['component', 'jobId'].includes(key)).length > 0) {
      log += ` ${JSON.stringify(meta)}`;
    }
    
    return log;
  })
);

const transports = [
  new winston.transports.Console({
    format: winston.format.combine(
      winston.format.colorize(),
      customFormat
    ),
    level: config.logging.level
  })
];

if (config.logging.fileEnabled) {
  transports.push(
    new DailyRotateFile({
      filename: path.join(logDir, 'application-%DATE%.log'),
      datePattern: 'YYYY-MM-DD',
      maxSize: config.logging.maxSize,
      maxFiles: config.logging.maxFiles,
      format: customFormat,
      level: config.logging.level
    })
  );

  transports.push(
    new DailyRotateFile({
      filename: path.join(logDir, 'error-%DATE%.log'),
      datePattern: 'YYYY-MM-DD',
      maxSize: config.logging.maxSize,
      maxFiles: config.logging.maxFiles,
      format: customFormat,
      level: 'error'
    })
  );

  if (config.server.isDevelopment) {
    transports.push(
      new winston.transports.File({
        filename: path.join(logDir, 'debug.log'),
        format: customFormat,
        level: 'debug',
        maxsize: 5242880,
        maxFiles: 3
      })
    );
  }
}

const logger = winston.createLogger({
  level: config.logging.level,
  format: customFormat,
  transports,
  exitOnError: false
});

logger.createJobLogger = function(jobId) {
  return {
    debug: (message, meta = {}) => logger.debug(message, { ...meta, jobId }),
    info: (message, meta = {}) => logger.info(message, { ...meta, jobId }),
    warn: (message, meta = {}) => logger.warn(message, { ...meta, jobId }),
    error: (message, meta = {}) => logger.error(message, { ...meta, jobId })
  };
};

logger.createComponentLogger = function(component) {
  return {
    debug: (message, meta = {}) => logger.debug(message, { ...meta, component }),
    info: (message, meta = {}) => logger.info(message, { ...meta, component }),
    warn: (message, meta = {}) => logger.warn(message, { ...meta, component }),
    error: (message, meta = {}) => logger.error(message, { ...meta, component }),
    
    createJobLogger: (jobId) => ({
      debug: (message, meta = {}) => logger.debug(message, { ...meta, component, jobId }),
      info: (message, meta = {}) => logger.info(message, { ...meta, component, jobId }),
      warn: (message, meta = {}) => logger.warn(message, { ...meta, component, jobId }),
      error: (message, meta = {}) => logger.error(message, { ...meta, component, jobId })
    })
  };
};

process.on('unhandledRejection', (reason, promise) => {
  logger.error('Unhandled Promise Rejection', { 
    component: 'Process',
    reason: reason?.message || reason,
    stack: reason?.stack,
    promise: promise.toString()
  });
});

process.on('uncaughtException', (error) => {
  logger.error('Uncaught Exception', { 
    component: 'Process',
    error: error.message,
    stack: error.stack
  });
  
  setTimeout(() => {
    process.exit(1);
  }, 1000);
});

module.exports = logger;