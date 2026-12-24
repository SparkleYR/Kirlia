'use strict';
const {Worker, isMainThread, parentPort, workerData} = require('node:worker_threads');

if (!isMainThread) {
  const {Simulator} = require('./bridge.cjs');
  const {analyzeLive} = require('./live-model.cjs');
  const owner = new Simulator(workerData.directory, workerData.format, 'live-md');
  parentPort.on('message', message => {
    const id = message.id;
    try {
      const result = analyzeLive(owner, message, fallback => parentPort.postMessage({id, fallback}), message.watchdogEnd);
      parentPort.postMessage({id, result});
    } catch (error) { parentPort.postMessage({id, error:error.message}); }
  });
}

// The Python RPC client serializes calls. A timed-out thread is detached
// before termination so that even a queued reply cannot satisfy a later RPC.
class LiveWorker {
  constructor(directory, format, create = () => new Worker(__filename, {workerData:{directory,format}})) {
    this.create = create;
    this.ensure();
  }
  ensure() {
    if (this.worker) return;
    const worker = this.worker = this.create();
    worker.on('message', message => {
      if (worker !== this.worker || !this.job || message.id !== this.job.id) return;
      if (performance.now() >= this.job.end) return this.job.finish('Search deadline reached');
      if (message.fallback) this.job.fallback = message.fallback;
      else this.job.finish(message.error, message.result);
    });
    worker.on('error', error => this.retire(worker,error.message));
    worker.on('exit', () => this.retire(worker,'Search worker exited'));
  }
  retire(worker, reason) {
    if (this.worker !== worker) return;
    this.worker = null;
    this.job?.finish(reason);
    worker.terminate();
  }
  run(message) {
    if (this.job) throw Error('Search worker is busy');
    this.ensure();
    const worker = this.worker;
    const budget = Math.min(10000, Math.max(100, message.budget_ms || 8000));
    return new Promise((resolve,reject) => {
      const job = this.job = {id:message.id,end:performance.now()+budget};
      job.finish = (error, result) => {
        if (this.job !== job) return;
        clearTimeout(job.timer);
        this.job = null;
        if (!error) return resolve(result);
        if (worker === this.worker) this.retire(worker,error);
        if (!job.fallback) return reject(Error(error));
        if (job.fallback.search?.review) job.fallback.search.review.reason=error;
        else job.fallback.policy.reason = error;
        resolve(job.fallback);
      };
      job.timer = setTimeout(() => job.finish('Search deadline reached'),budget);
      // performance.now() uses the same process time origin in Node workers.
      // Queueing and cold start consume the budget too. Never accept an input deadline.
      worker.postMessage(message.practice_context==='verified-private-doubles' ?
        {...message, watchdogEnd:job.end} : message);
    });
  }
  close() {
    if (this.worker) this.retire(this.worker,'Search closed');
  }
}
module.exports = {LiveWorker};
