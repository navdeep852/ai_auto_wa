const stateMachine = require('./conversationStateMachine');
const leadStore = require('../store/leadStore');
const logger = require('../utils/logger');

class LeadAgent {
  constructor() {
    this.stateMachine = stateMachine;
  }

  /**
   * Extract client name if introduced in chat
   */
  extractNameFromIntroduction(text) {
    if (!text) return null;
    const clean = text.trim();
    
    const patterns = [
      /(?:hello|hi|hey|namaste)?\s*(?:myself|my name is|i am|iam|this is)\s+([a-zA-Z]{2,20})/i,
      /(?:hello|hi|hey|namaste)\s+([a-zA-Z]{2,20})\s+here/i,
      /^myself\s+([a-zA-Z]{2,20})/i
    ];

    for (const pattern of patterns) {
      const match = clean.match(pattern);
      if (match && match[1]) {
        const name = match[1].charAt(0).toUpperCase() + match[1].slice(1).toLowerCase();
        const ignoreWords = ['here', 'there', 'looking', 'trying', 'building', 'wanting', 'user', 'client', 'admin', 'website', 'developer'];
        if (!ignoreWords.includes(name.toLowerCase())) {
          return name;
        }
      }
    }
    return null;
  }

  /**
   * Main entry point for processing incoming messages (WhatsApp & Web Simulator)
   */
  async processIncomingMessage(senderPhone, messageText, pushName = 'Client') {
    const session = leadStore.getSession(senderPhone);
    const existingLead = leadStore.getLead(senderPhone);
    const cleanText = messageText.trim();
    
    const introName = this.extractNameFromIntroduction(cleanText);
    if (introName) {
      session.name = introName;
      leadStore.saveOrUpdateLead({
        phone: senderPhone,
        name: introName
      });
    }

    const clientName = introName || (existingLead && existingLead.name && existingLead.name !== 'Client' && existingLead.name !== 'Grovyx Client')
      ? (introName || existingLead.name)
      : (pushName && pushName !== 'Client' ? pushName : (session.name || 'there'));

    session.history.push({ role: 'user', content: cleanText });

    // Execute Deterministic State Machine
    const responseText = this.stateMachine.processMessage(senderPhone, cleanText);

    // Save lead update if a service was selected or contact was captured
    const stateObj = this.stateMachine.getState(senderPhone);
    
    if (stateObj.selectedService) {
      leadStore.saveOrUpdateLead({
        phone: senderPhone,
        name: clientName,
        service: stateObj.selectedService,
        status: 'In Progress'
      });
    }

    if (stateObj.capturedContact) {
      const capturedName = stateObj.capturedContact.name || clientName;
      const callbackNum = stateObj.capturedContact.callbackNumber;

      leadStore.saveOrUpdateLead({
        phone: senderPhone,
        name: capturedName,
        callbackPhone: callbackNum,
        status: 'Hot',
        summary: `Captured Contact Info: Name=${capturedName}, CallbackNumber=${callbackNum || 'N/A'}`
      });
      stateObj.capturedContact = null; // reset flag
    }

    session.history.push({ role: 'assistant', content: responseText });
    logger.info(`[LeadAgent Response to ${clientName} (${senderPhone})]: "${responseText.replace(/\n/g, ' ')}"`);

    return responseText;
  }
}

module.exports = new LeadAgent();
