const express = require('express');
const cors = require('cors');
const path = require('path');
const config = require('./config');
const logger = require('./src/utils/logger');
const leadStore = require('./src/store/leadStore');
const leadAgent = require('./src/ai/leadAgent');
const googleSheetsService = require('./src/sheets/googleSheetsService');
const baileysClient = require('./src/whatsapp/baileysClient');

const { requireApiKey } = require('./src/middleware/auth');
const {
  simulateChatLimiter,
  whatsappConnectLimiter,
  configWriteLimiter,
  generalApiLimiter
} = require('./src/middleware/rateLimiter');
const { updateEnvFile, InvalidEnvValueError } = require('./src/utils/envWriter');

const app = express();

// --- CORS: restrict to your own frontend origin(s) instead of allowing all ---
// Set ALLOWED_ORIGINS in .env as a comma-separated list, e.g.
// ALLOWED_ORIGINS=http://localhost:5173,https://dashboard.grovyx.com
const allowedOrigins = (process.env.ALLOWED_ORIGINS || 'http://localhost:3000')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

app.use(cors({
  origin(origin, callback) {
    // Allow non-browser tools (curl, server-to-server) with no Origin header.
    if (!origin || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    return callback(new Error('Not allowed by CORS'));
  }
}));

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Light rate limit on every /api route, on top of the stricter per-route ones below.
app.use('/api', generalApiLimiter);

const llmProvider = require('./src/ai/llmProvider');

// 1. System Status API — read-only, safe to leave public, but auth is cheap insurance.
app.get('/api/status', requireApiKey, (req, res) => {
  const waStatus = baileysClient.getStatus();
  const stats = leadStore.getStats();
  const sheetsConfigured = googleSheetsService.isConfigured();
  const llmStatus = llmProvider.getStatus();

  res.json({
    agency: config.agency,
    whatsapp: waStatus,
    llm: llmStatus,
    googleSheets: {
      configured: sheetsConfigured,
      spreadsheetId: config.googleSheets.spreadsheetId ? (config.googleSheets.spreadsheetId.substring(0, 8) + '...') : 'Not Set',
      sheetName: config.googleSheets.sheetName
    },
    stats
  });
});

// 2. WhatsApp Connection Control — auth + strict rate limit (repeated resets risk a ban).
app.post('/api/whatsapp/connect', requireApiKey, whatsappConnectLimiter, async (req, res) => {
  const { forceReset } = req.body || {};
  baileysClient.connect(forceReset);
  res.json({ success: true, message: 'Initiated WhatsApp connection refresh.' });
});

// 3. Lead Records & Analytics
app.get('/api/leads', requireApiKey, (req, res) => {
  const leads = leadStore.getAllLeads();
  const stats = leadStore.getStats();
  res.json({ leads, stats });
});

// 4. Update Lead Record
app.post('/api/leads/update', requireApiKey, (req, res) => {
  const { phone, status, notes } = req.body;
  if (!phone) {
    return res.status(400).json({ error: 'Phone number is required.' });
  }

  const updated = leadStore.saveOrUpdateLead({
    phone,
    status,
    summary: notes
  });

  res.json({ success: true, lead: updated });
});

// 5. Google Sheets Sync Endpoint
app.post('/api/sheets/sync', requireApiKey, async (req, res) => {
  const result = await googleSheetsService.syncAllLeads();
  res.json(result);
});

// 6. Update Google Sheets Settings in .env — auth + rate limit + whitelisted, injection-safe writer.
app.post('/api/sheets/config', requireApiKey, configWriteLimiter, (req, res) => {
  const { sheetId, sheetName, serviceEmail, privateKey } = req.body || {};
  const envPath = path.join(__dirname, '.env');

  try {
    const { updated } = updateEnvFile(envPath, {
      GOOGLE_SHEET_ID: sheetId,
      GOOGLE_SHEET_NAME: sheetName,
      GOOGLE_SERVICE_ACCOUNT_EMAIL: serviceEmail,
      GOOGLE_PRIVATE_KEY: privateKey
    });

    if (updated.length > 0) {
      logger.success(`Updated .env keys: ${updated.join(', ')}`);
    }

    res.json({
      success: true,
      updated,
      message: 'Configuration saved! Restart server or invoke sync to activate Google Sheets.'
    });
  } catch (err) {
    if (err instanceof InvalidEnvValueError) {
      return res.status(400).json({ error: err.message });
    }
    logger.error(`Failed to update .env: ${err.message}`);
    res.status(500).json({ error: 'Failed to save configuration.' });
  }
});

// 7. Live Web WhatsApp Simulator API — auth + strict rate limit (this burns your AI API quota).
app.post('/api/simulate-chat', requireApiKey, simulateChatLimiter, async (req, res) => {
  const { phone = '+15550009999', message, name = 'Simulator Lead' } = req.body;
  if (!message || typeof message !== 'string' || !message.trim()) {
    return res.status(400).json({ error: 'Message content is required.' });
  }
  if (message.length > 4000) {
    return res.status(400).json({ error: 'Message is too long.' });
  }

  const botReply = await leadAgent.processIncomingMessage(phone, message, name);
  const currentLead = leadStore.getLead(phone);

  if (googleSheetsService.isConfigured() && currentLead) {
    googleSheetsService.appendLead(currentLead);
  }

  res.json({
    reply: botReply,
    leadState: currentLead,
    session: leadStore.getSession(phone)
  });
});

// 8. Server-Sent Events (SSE) Stream for Live Logs & Dashboard Updates — auth required.
// Note: EventSource in browsers can't send custom headers, so this endpoint accepts the
// key as a query param too. Rotate API_KEY periodically since query params can end up in
// server access logs.
app.get('/api/logs/stream', (req, res, next) => {
  const providedKey = req.header('x-api-key') || req.query.apiKey;
  if (!process.env.API_KEY || providedKey !== process.env.API_KEY) {
    return res.status(401).json({ error: 'Unauthorized.' });
  }
  next();
}, (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');

  const onLog = (logEntry) => {
    res.write(`data: ${JSON.stringify(logEntry)}\n\n`);
  };

  logger.on('log', onLog);

  req.on('close', () => {
    logger.removeListener('log', onLog);
  });
});

const PORT = config.server.port;
app.listen(PORT, '0.0.0.0', () => {
  logger.success(`🚀 Grovyx WhatsApp Automation Server running on http://localhost:${PORT} and http://127.0.0.1:${PORT}`);
  logger.info(`Open http://127.0.0.1:${PORT} or http://localhost:${PORT} in your browser.`);

  if (!process.env.API_KEY) {
    logger.error('⚠️  API_KEY is not set in .env — all protected /api routes will refuse requests until you set one.');
  }

  baileysClient.connect();
});

process.on('uncaughtException', (err) => {
  logger.error(`Uncaught exception: ${err.stack || err.message}`);
});

process.on('unhandledRejection', (reason) => {
  logger.error(`Unhandled rejection: ${reason}`);
});
