const http = require('http');
const config = require('./config');

const healthCheck = async (host = config.server.host, port = config.server.port, timeout = 5000) => {
  return new Promise((resolve, reject) => {
    const req = http.request({
      hostname: host,
      port: port,
      path: config.healthCheck.path,
      method: 'GET',
      timeout: timeout
    }, (res) => {
      let data = '';
      
      res.on('data', (chunk) => {
        data += chunk;
      });
      
      res.on('end', () => {
        try {
          const health = JSON.parse(data);
          
          if (res.statusCode === 200 && health.status === 'healthy') {
            resolve({
              status: 'healthy',
              statusCode: res.statusCode,
              response: health
            });
          } else {
            resolve({
              status: 'unhealthy',
              statusCode: res.statusCode,
              response: health,
              error: `Health check failed with status ${res.statusCode}`
            });
          }
        } catch (error) {
          resolve({
            status: 'unhealthy',
            statusCode: res.statusCode,
            error: `Invalid JSON response: ${error.message}`,
            rawResponse: data
          });
        }
      });
    });

    req.on('error', (error) => {
      resolve({
        status: 'unhealthy',
        error: `Connection failed: ${error.message}`
      });
    });

    req.on('timeout', () => {
      req.destroy();
      resolve({
        status: 'unhealthy',
        error: `Health check timed out after ${timeout}ms`
      });
    });

    req.end();
  });
};

const formatHealthResult = (result) => {
  const timestamp = new Date().toISOString();
  
  console.log(`\n=== Health Check Result - ${timestamp} ===`);
  console.log(`Status: ${result.status.toUpperCase()}`);
  
  if (result.statusCode) {
    console.log(`HTTP Status: ${result.statusCode}`);
  }
  
  if (result.response) {
    console.log(`Uptime: ${Math.round(result.response.uptime)}s`);
    console.log(`Environment: ${result.response.environment}`);
    console.log(`Version: ${result.response.version}`);
    
    if (result.response.queue) {
      console.log('\nQueue Metrics:');
      console.log(`  Status: ${result.response.queue.status}`);
      console.log(`  Jobs in Memory: ${result.response.queue.jobsInMemory}`);
      console.log(`  Queue Length: ${result.response.queue.queueLength}`);
      console.log(`  Success Rate: ${result.response.queue.successRate}%`);
      console.log(`  Avg Processing Time: ${result.response.queue.averageProcessingTime}ms`);
      
      console.log('\nMemory Usage:');
      console.log(`  RSS: ${result.response.queue.memoryUsage.rss}MB`);
      console.log(`  Heap Used: ${result.response.queue.memoryUsage.heapUsed}MB`);
      console.log(`  Heap Total: ${result.response.queue.memoryUsage.heapTotal}MB`);
    }
  }
  
  if (result.error) {
    console.log(`Error: ${result.error}`);
  }
  
  if (result.rawResponse) {
    console.log(`Raw Response: ${result.rawResponse}`);
  }
  
  console.log('=====================================\n');
  
  return result.status === 'healthy' ? 0 : 1;
};

const runHealthCheck = async () => {
  try {
    console.log('Running health check...');
    console.log(`Target: http://${config.server.host}:${config.server.port}${config.healthCheck.path}`);
    
    const result = await healthCheck();
    const exitCode = formatHealthResult(result);
    
    process.exit(exitCode);
  } catch (error) {
    console.error('Health check failed with exception:', error.message);
    process.exit(1);
  }
};

if (require.main === module) {
  runHealthCheck();
}

module.exports = {
  healthCheck,
  formatHealthResult,
  runHealthCheck
};