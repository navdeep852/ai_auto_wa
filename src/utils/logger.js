const EventEmitter = require('events');

class Logger extends EventEmitter {
  constructor() {
    super();
    this.logs = [];
    this.maxLogs = 200;
  }

  log(type, message, data = null) {
    const entry = {
      id: Date.now() + '_' + Math.random().toString(36).substring(2, 7),
      timestamp: new Date().toISOString(),
      type, // 'info', 'success', 'warning', 'error', 'lead', 'whatsapp'
      message,
      data
    };

    this.logs.unshift(entry);
    if (this.logs.length > this.maxLogs) {
      this.logs.pop();
    }

    console.log(`[${entry.timestamp}] [${type.toUpperCase()}] ${message}`);
    this.emit('log', entry);
    return entry;
  }

  info(msg, data) { return this.log('info', msg, data); }
  success(msg, data) { return this.log('success', msg, data); }
  warn(msg, data) { return this.log('warning', msg, data); }
  error(msg, data) { return this.log('error', msg, data); }
  lead(msg, data) { return this.log('lead', msg, data); }
  whatsapp(msg, data) { return this.log('whatsapp', msg, data); }

  getRecentLogs(limit = 50) {
    return this.logs.slice(0, limit);
  }
}

module.exports = new Logger();
