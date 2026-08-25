const baileys = require('@whiskeysockets/baileys');
const makeWASocket = baileys.default || baileys;
const useMultiFileAuthState = baileys.useMultiFileAuthState;
const makeCacheableSignalKeyStore = baileys.makeCacheableSignalKeyStore;
const fetchLatestBaileysVersion = baileys.fetchLatestBaileysVersion;
const DisconnectReason = baileys.DisconnectReason;
const Browsers = baileys.Browsers;
const QRCode = require('qrcode');
const path = require('path');
const pino = require('pino');
const logger = require('../utils/logger');
const messageHandler = require('./messageHandler');

class BaileysClient {
  constructor() {
    this.sock = null;
    this.qrCodeDataUrl = null;
    this.connectionState = 'disconnected'; // 'disconnected', 'connecting', 'qr_ready', 'connected'
    this.authFolder = path.join(__dirname, '../../auth_info_baileys');
    this.retryCount = 0;
    this.maxRetries = 5;
  }

  clearAuthSession() {
    const fs = require('fs');
    try {
      if (fs.existsSync(this.authFolder)) {
        fs.rmSync(this.authFolder, { recursive: true, force: true });
        logger.info('Cleared WhatsApp authentication folder.');
      }
    } catch (err) {
      logger.error(`Error clearing auth session: ${err.message}`);
    }
  }

  async connect(forceReset = false) {
    if (this.isConnecting) {
      logger.warn('WhatsApp connection attempt already in progress, skipping duplicate call.');
      return;
    }

    try {
      this.isConnecting = true;
      if (this.reconnectTimer) {
        clearTimeout(this.reconnectTimer);
        this.reconnectTimer = null;
      }

      if (this.sock) {
        try {
          this.sock.ev.removeAllListeners();
          if (this.sock.ws) this.sock.ws.close();
        } catch (e) {
          // ignore cleanup errors
        }
        this.sock = null;
      }

      if (forceReset) {
        this.clearAuthSession();
      }

      this.connectionState = 'connecting';
      logger.whatsapp('Initializing WhatsApp Baileys multi-device connection...');

      const { state, saveCreds } = await useMultiFileAuthState(this.authFolder);
      const socketLogger = pino({ level: 'silent' });

      // Dynamically fetch the latest WhatsApp Web version to prevent protocol mismatch logouts (Status 401)
      let version = [2, 3000, 1015901307];
      let isLatest = false;
      try {
        const fetched = await fetchLatestBaileysVersion();
        version = fetched.version;
        isLatest = fetched.isLatest;
        logger.whatsapp(`WhatsApp Web Protocol Version: [${version.join('.')}] (Latest: ${isLatest})`);
      } catch (vErr) {
        logger.warn(`Could not fetch latest WhatsApp Web version, using fallback [${version.join('.')}]: ${vErr.message}`);
      }

      this.sock = makeWASocket({
        version,
        auth: {
          creds: state.creds,
          keys: makeCacheableSignalKeyStore(state.keys, socketLogger)
        },
        printQRInTerminal: true,
        logger: socketLogger,
        browser: Browsers.macOS('Desktop'),
        markOnlineOnConnect: true,
        generateHighQualityLinkPreview: true,
        syncFullHistory: false,
        getMessage: async (key) => {
          return {
            conversation: 'AI Assistant Response'
          };
        }
      });


      this.sock.ev.on('creds.update', saveCreds);

      this.sock.ev.on('connection.update', async (update) => {
        const { connection, lastDisconnect, qr } = update;

        if (qr) {
          try {
            this.qrCodeDataUrl = await QRCode.toDataURL(qr);
            this.connectionState = 'qr_ready';
            logger.whatsapp('New WhatsApp QR code generated. Scan via Web Dashboard or terminal.');
          } catch (err) {
            logger.error(`Error generating QR code image: ${err.message}`);
          }
        }

        if (connection === 'close') {
          this.isConnecting = false;
          const statusCode = lastDisconnect?.error?.output?.statusCode;
          const isLoggedOut = statusCode === DisconnectReason.loggedOut;
          
          this.connectionState = 'disconnected';
          this.qrCodeDataUrl = null;
          logger.warn(`WhatsApp connection closed (Status code: ${statusCode || 'unknown'}).`);

          if (isLoggedOut) {
            logger.warn(`WhatsApp session logged out explicitly (DisconnectReason.loggedOut). Resetting auth files for a fresh QR scan...`);
            this.clearAuthSession();
            this.retryCount = 0;
            this.reconnectTimer = setTimeout(() => this.connect(), 3000);
          } else {
            const isRestart = statusCode === DisconnectReason.restartRequired;
            const delay = isRestart ? 1000 : Math.min(30000, 3000 * Math.pow(1.5, this.retryCount));
            this.retryCount++;
            logger.info(`Reconnecting Baileys session (Attempt ${this.retryCount}) in ${Math.round(delay / 1000)}s using existing auth credentials...`);
            this.reconnectTimer = setTimeout(() => this.connect(), delay);
          }
        } else if (connection === 'open') {
          this.isConnecting = false;
          this.connectionState = 'connected';
          this.qrCodeDataUrl = null;
          this.retryCount = 0;
          logger.success('✅ WhatsApp Connected successfully! Grovyx AI Lead Agent is active.');
        }

      });

      this.sock.ev.on('messages.upsert', async (m) => {
        if (m.type === 'notify') {
          for (const msg of m.messages) {
            if (!msg.key.fromMe) {
              await messageHandler.handleMessage(this.sock, msg);
            }
          }
        }
      });

    } catch (err) {
      this.isConnecting = false;
      this.connectionState = 'error';
      logger.error(`Failed to start WhatsApp Baileys client: ${err.message}`);
    }
  }

  getStatus() {
    return {
      state: this.connectionState,
      qrCodeDataUrl: this.qrCodeDataUrl,
      retryCount: this.retryCount
    };
  }

  async sendMessage(to, text) {
    if (this.sock && this.connectionState === 'connected') {
      const jid = to.includes('@') ? to : `${to.replace(/[^0-9]/g, '')}@s.whatsapp.net`;
      await this.sock.sendMessage(jid, { text });
      logger.whatsapp(`Sent message to ${jid}: "${text.substring(0, 40)}..."`);
      return true;
    } else {
      logger.warn(`Cannot send WhatsApp message to ${to}. WhatsApp client is not connected.`);
      return false;
    }
  }
}

module.exports = new BaileysClient();
