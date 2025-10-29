const express = require('express');
const { Server } = require('socket.io');
const http = require('http');
const path = require('path');

class JobQueue {
  constructor(io) {
    this.jobs = [];
    this.isProcessing = false;
    this.io = io;
    this.stats = {
      total: 0,
      completed: 0,
      failed: 0,
      queued: 0
    };
  }

  addJob(data = {}) {
    const job = {
      id: Date.now() + Math.random(),
      data,
      status: 'queued',
      createdAt: new Date(),
      startedAt: null,
      completedAt: null,
      error: null
    };

    this.jobs.push(job);
    this.stats.total++;
    this.stats.queued++;

    this.io.emit('job:queued', job);
    this.io.emit('queue:status', this.getStatus());

    if (!this.isProcessing) {
      this.processNext();
    }

    return job;
  }

  addBulkJobs(count) {
    const jobs = [];
    for (let i = 0; i < count; i++) {
      jobs.push(this.addJob({ batch: true, index: i + 1 }));
    }
    return jobs;
  }

  async processNext() {
    if (this.isProcessing) return;

    const nextJob = this.jobs.find(job => job.status === 'queued');
    if (!nextJob) return;

    this.isProcessing = true;

    try {
      nextJob.status = 'processing';
      nextJob.startedAt = new Date();
      this.stats.queued--;

      this.io.emit('job:processing', nextJob);
      this.io.emit('queue:status', this.getStatus());

      const workTime = Math.random() * 500 + 500;
      await new Promise(resolve => setTimeout(resolve, workTime));

      const shouldFail = Math.random() < 0.1;

      if (shouldFail) {
        throw new Error('Simulated job failure');
      }

      nextJob.status = 'completed';
      nextJob.completedAt = new Date();
      this.stats.completed++;

      this.io.emit('job:completed', nextJob);

    } catch (error) {
      nextJob.status = 'failed';
      nextJob.error = error.message;
      nextJob.completedAt = new Date();
      this.stats.failed++;

      this.io.emit('job:failed', nextJob);
    }

    this.io.emit('queue:status', this.getStatus());

    this.isProcessing = false;

    setTimeout(() => {
      this.processNext();
    }, 1000);
  }

  getStatus() {
    return {
      ...this.stats,
      queued: this.jobs.filter(job => job.status === 'queued').length,
      processing: this.jobs.filter(job => job.status === 'processing').length,
      jobs: this.jobs.slice(-50)
    };
  }

  getAllJobs() {
    return this.jobs;
  }
}

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const jobQueue = new JobQueue(io);

app.use(express.json());
app.use(express.static('public'));

app.post('/api/jobs', (req, res) => {
  try {
    const job = jobQueue.addJob(req.body);
    res.json({
      success: true,
      job: {
        id: job.id,
        status: job.status,
        createdAt: job.createdAt
      }
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

app.post('/api/jobs/bulk', (req, res) => {
  try {
    const { count = 1 } = req.body;
    const jobs = jobQueue.addBulkJobs(Math.min(count, 100));
    res.json({
      success: true,
      message: `${jobs.length} jobs added to queue`,
      jobs: jobs.map(job => ({
        id: job.id,
        status: job.status,
        createdAt: job.createdAt
      }))
    });
  } catch (error) {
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
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

io.on('connection', (socket) => {
  console.log('Client connected:', socket.id);
  
  socket.emit('queue:status', jobQueue.getStatus());

  socket.on('disconnect', () => {
    console.log('Client disconnected:', socket.id);
  });
});

const PORT = process.env.PORT || 3000;

server.listen(PORT, () => {
  console.log(`Job Queue System running on http://localhost:${PORT}`);
  console.log('Press Ctrl+C to stop');
});

process.on('SIGINT', () => {
  console.log('\nGracefully shutting down...');
  server.close(() => {
    console.log('Server closed');
    process.exit(0);
  });
});