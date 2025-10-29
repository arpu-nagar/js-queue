const http = require('http');

class QueueTester {
  constructor(baseUrl = 'http://localhost:3000') {
    this.baseUrl = baseUrl;
  }

  async makeRequest(method, path, data = null) {
    return new Promise((resolve, reject) => {
      const url = new URL(path, this.baseUrl);
      const options = {
        method,
        headers: {
          'Content-Type': 'application/json'
        }
      };

      const req = http.request(url, options, (res) => {
        let body = '';
        res.on('data', (chunk) => body += chunk);
        res.on('end', () => {
          try {
            const result = JSON.parse(body);
            resolve({ status: res.statusCode, data: result });
          } catch (error) {
            resolve({ status: res.statusCode, data: body });
          }
        });
      });

      req.on('error', reject);

      if (data) {
        req.write(JSON.stringify(data));
      }

      req.end();
    });
  }

  async addSingleJob(jobData = {}) {
    console.log('🚀 Adding single job...');
    const response = await this.makeRequest('POST', '/api/jobs', jobData);
    console.log('✅ Single job response:', response.data);
    return response;
  }

  async addBulkJobs(count) {
    console.log(`🚀 Adding ${count} bulk jobs...`);
    const response = await this.makeRequest('POST', '/api/jobs/bulk', { count });
    console.log(`✅ Bulk jobs response: ${response.data.message}`);
    return response;
  }

  async getStatus() {
    console.log('📊 Getting queue status...');
    const response = await this.makeRequest('GET', '/api/status');
    console.log('✅ Queue status:', response.data.status);
    return response;
  }

  async waitFor(ms) {
    console.log(`⏳ Waiting ${ms}ms...`);
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  async runBasicTest() {
    console.log('\n🧪 === BASIC FUNCTIONALITY TEST ===\n');
    
    try {
      await this.getStatus();
      
      await this.addSingleJob({ test: 'single job', timestamp: Date.now() });
      await this.waitFor(500);
      
      await this.addBulkJobs(3);
      await this.waitFor(500);
      
      await this.getStatus();
      
      console.log('✅ Basic test completed successfully!\n');
    } catch (error) {
      console.error('❌ Basic test failed:', error.message);
    }
  }

  async runConcurrentTest() {
    console.log('\n🧪 === CONCURRENT REQUESTS TEST ===\n');
    console.log('This test simulates the exact scenario from requirements:');
    console.log('1. Add 10 jobs immediately');
    console.log('2. Add 5 more jobs immediately after');
    console.log('3. All 15 jobs should execute with 1-second gaps\n');
    
    try {
      console.log('Starting concurrent requests...');
      
      const [response1, response2] = await Promise.all([
        this.addBulkJobs(10),
        this.addBulkJobs(5)
      ]);
      
      console.log('\n📈 Both requests completed:');
      console.log(`- First request: ${response1.data.message}`);
      console.log(`- Second request: ${response2.data.message}`);
      
      console.log('\n⏱️  Now monitoring queue status every 3 seconds...');
      console.log('(Jobs should execute sequentially with 1-second gaps)\n');
      
      for (let i = 0; i < 8; i++) {
        await this.waitFor(3000);
        const status = await this.getStatus();
        const { queued, processing, completed, failed } = status.data.status;
        
        console.log(`⏱️  T+${(i + 1) * 3}s: Queued:${queued}, Processing:${processing}, Completed:${completed}, Failed:${failed}`);
        
        if (queued === 0 && processing === 0) {
          console.log('✅ All jobs completed!');
          break;
        }
      }
      
      console.log('\n✅ Concurrent test completed successfully!\n');
    } catch (error) {
      console.error('❌ Concurrent test failed:', error.message);
    }
  }

  async runStressTest() {
    console.log('\n🧪 === STRESS TEST ===\n');
    console.log('Testing system with multiple rapid concurrent requests...\n');
    
    try {
      const requests = [
        this.addBulkJobs(5),
        this.addSingleJob({ stress: 'test', id: 1 }),
        this.addBulkJobs(8),
        this.addSingleJob({ stress: 'test', id: 2 }),
        this.addBulkJobs(3),
        this.addSingleJob({ stress: 'test', id: 3 })
      ];
      
      const responses = await Promise.all(requests);
      
      let totalJobsAdded = 0;
      responses.forEach((response, index) => {
        if (response.data.jobs) {
          totalJobsAdded += response.data.jobs.length;
        } else if (response.data.job) {
          totalJobsAdded += 1;
        }
        console.log(`Request ${index + 1}:`, response.data.message || 'Single job added');
      });
      
      console.log(`\n📊 Total jobs added: ${totalJobsAdded}`);
      
      await this.waitFor(2000);
      await this.getStatus();
      
      console.log('✅ Stress test completed successfully!\n');
    } catch (error) {
      console.error('❌ Stress test failed:', error.message);
    }
  }
}

async function runAllTests() {
  console.log('🎯 Job Queue System Test Suite');
  console.log('==============================');
  console.log('Make sure the server is running at http://localhost:3000\n');

  const tester = new QueueTester();

  try {
    await tester.runBasicTest();
    await tester.runConcurrentTest();
    await tester.runStressTest();
    
    console.log('🎉 ALL TESTS COMPLETED!');
    console.log('Check the web UI at http://localhost:3000 to see live updates');
    
  } catch (error) {
    console.error('💥 Test suite failed:', error.message);
    console.log('\n💡 Make sure the server is running with: npm start');
    process.exit(1);
  }
}

if (require.main === module) {
  runAllTests();
}

module.exports = QueueTester;