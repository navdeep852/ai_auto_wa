const leadAgent = require('../ai/leadAgent');
const googleSheetsService = require('../sheets/googleSheetsService');
const leadStore = require('../store/leadStore');
const logger = require('../utils/logger');
const config = require('../../config');

class MessageHandler {
  async handleMessage(sock, msg) {
    try {
      const fromJid = msg.key.remoteJid;
      if (fromJid.endsWith('@g.us')) {
        return;
      }

      logger.whatsapp(`Incoming msg.key: ${JSON.stringify(msg.key)}`);

      const rawJid = msg.key.remoteJid;
      const phoneJid = msg.key.senderPn || (rawJid?.endsWith('@lid') ? msg.key.remoteJidAlt : null);
      const pushName = msg.pushName || 'Client';
      
      const phone = phoneJid ? phoneJid.split('@')[0] : (rawJid ? rawJid.split('@')[0] : 'Unknown');
      
      const messageText = msg.message?.conversation || 
                          msg.message?.extendedTextMessage?.text || 
                          msg.message?.imageMessage?.caption || '';

      if (!messageText.trim()) {
        return;
      }

      console.log(`\n=================================================================`);
      console.log(`[LIVE TRACE ${new Date().toISOString()}] Incoming WhatsApp Message`);
      console.log(`From: ${pushName} (${phone}) [JID: ${rawJid}]`);
      console.log(`Text: "${messageText}"`);
      console.log(`Routing to: leadAgent.processIncomingMessage('${phone}', '${messageText}', '${pushName}')`);
      console.log(`=================================================================\n`);

      logger.whatsapp(`Incoming message from ${pushName} (${phone}) [Raw: ${rawJid} | PhoneJID: ${phoneJid}]: "${messageText}"`);

      // Process message with AI Lead Agent
      const responseText = await leadAgent.processIncomingMessage(phone, messageText, pushName);

      console.log(`\n=================================================================`);
      console.log(`[LIVE TRACE ${new Date().toISOString()}] AI Response Generated`);
      console.log(`To: ${pushName} (${phone})`);
      console.log(`Response Text: "${responseText}"`);
      console.log(`=================================================================\n`);

      if (sock) {
        const readDelayMs = parseInt(process.env.READ_DELAY_MS, 10) || config.delays?.readDelayMs || 5000;
        const replyDelayMs = parseInt(process.env.REPLY_DELAY_MS, 10) || config.delays?.replyDelayMs || 8000;

        // Step 1: Wait READ_DELAY_MS (5s default) before marking message as read
        logger.whatsapp(`[Timing] Waiting ${readDelayMs}ms read delay before marking message as read...`);
        await new Promise(resolve => setTimeout(resolve, readDelayMs));

        // Step 2: Send read receipt to WhatsApp servers
        try {
          await sock.readMessages([msg.key]);
          logger.whatsapp(`[Timing] Marked message as read for ${pushName} (${phone})`);
        } catch (err) {
          logger.warn(`Non-fatal read receipt error: ${err.message}`);
        }

        // Step 3: Send typing presence indicator ('composing') during REPLY_DELAY_MS (8s default) window
        try {
          await sock.sendPresenceUpdate('composing', rawJid);
        } catch (err) {}

        logger.whatsapp(`[Timing] Typing indicator active. Waiting ${replyDelayMs}ms reply delay before sending text...`);
        await new Promise(resolve => setTimeout(resolve, replyDelayMs));

        // Step 4: Send response text directly to rawJid (msg.key.remoteJid)
        try {
          logger.whatsapp(`Sending AI reply to ${rawJid}...`);
          const sentResult = await sock.sendMessage(rawJid, { text: responseText }, { quoted: msg });
          logger.whatsapp(`✅ Replied to ${pushName} (${phone}) on JID ${rawJid}. Sent msg ID: ${sentResult?.key?.id}`);
        } catch (sendErr) {
          logger.warn(`Failed sending AI reply to ${rawJid}: ${sendErr.message}`);
        } finally {
          try {
            await sock.sendPresenceUpdate('paused', rawJid);
          } catch (pErr) {}
        }
      }

      // Auto sync lead to Google Sheets
      const lead = leadStore.getLead(phone);
      if (lead && googleSheetsService.isConfigured() && !lead.syncedToSheets) {
        googleSheetsService.appendLead(lead);
      }

    } catch (err) {
      logger.error(`Error handling incoming WhatsApp message: ${err.message}`);
    }
  }
}

module.exports = new MessageHandler();
