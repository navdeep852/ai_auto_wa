const config = require('../../config');
const kbData = require('../data/knowledgeBase.json');
const logger = require('../utils/logger');

class ConversationStateMachine {
  constructor() {
    this.states = new Map(); // phone -> { state: "START" | "AWAITING_SELECTION" | "LOCKED", selectedService: string|null, awaitingContactDetails: boolean, contactRequested: boolean, contactProvided: boolean, lastUpdated: number }
  }

  /**
   * Get current state object for a phone number
   */
  getState(phone) {
    if (!this.states.has(phone)) {
      this.states.set(phone, {
        state: 'START',
        selectedService: null,
        awaitingContactDetails: false,
        contactRequested: false,
        contactProvided: false,
        lastUpdated: Date.now()
      });
    }
    return this.states.get(phone);
  }

  /**
   * Update conversation state
   */
  updateState(phone, newState, selectedService = undefined, awaitingContactDetails = undefined) {
    const current = this.getState(phone);
    current.state = newState;
    if (selectedService !== undefined) {
      current.selectedService = selectedService;
    }
    if (awaitingContactDetails !== undefined) {
      current.awaitingContactDetails = awaitingContactDetails;
    }
    current.lastUpdated = Date.now();
    this.states.set(phone, current);
    logger.info(`[State Machine] User ${phone} transitioned to state: ${newState} [Service: ${current.selectedService} | ContactRequested: ${current.contactRequested} | ContactProvided: ${current.contactProvided}]`);
    return current;
  }

  /**
   * Reset user state (useful for tests)
   */
  resetState(phone) {
    this.states.delete(phone);
  }

  /**
   * Detect language style: 'hinglish' vs 'english'
   */
  detectLanguage(text) {
    if (!text) return 'english';
    const lower = text.toLowerCase();
    
    const hinglishKeywords = [
      'namaste', 'mujhe', 'mera', 'meri', 'kya', 'hai', 'hain', 'kaise', 'hoga', 'chahiye',
      'aur', 'ko', 'se', 'bhi', 'kar', 'karo', 'karni', 'batao', 'jaankari', 'kitna',
      'kitne', 'kitni', 'paisa', 'paise', 'rate', 'daam', 'dhanyawad', 'shukriya', 'kuch', 'koi',
      'theek', 'thik'
    ];

    const isHinglish = hinglishKeywords.some(w => new RegExp(`\\b${w}\\b`, 'i').test(lower));
    return isHinglish ? 'hinglish' : 'english';
  }

  /**
   * Match incoming text against service mappings in knowledgeBase.json
   */
  matchService(text) {
    if (!text) return null;
    const clean = text.toLowerCase().trim();

    // Direct single digit check (1 to 5)
    if (/^[1-5]$/.test(clean)) {
      return kbData.serviceMappings[clean] || null;
    }

    // Keyword match across all service mappings
    for (const key of Object.keys(kbData.serviceMappings)) {
      const mapping = kbData.serviceMappings[key];
      for (const kw of mapping.keywords) {
        const regex = new RegExp(`\\b${kw.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&')}\\b`, 'i');
        if (regex.test(clean)) {
          return mapping;
        }
      }
    }

    return null;
  }

  /**
   * Check if text is a low-content simple acknowledgement (e.g. "ok", "okay", "sure", "got it", "theek hai")
   */
  isAcknowledgement(text) {
    if (!text) return false;
    const clean = text.toLowerCase().trim().replace(/[^a-z0-9\s]/gi, '');
    const ackPhrases = [
      'ok', 'okay', 'ok thanks', 'ok thank you', 'alright', 'sure', 'got it',
      'theek hai', 'thik hai', 'achha', 'acha', 'k', 'kk', 'okay sure', 'ok fine',
      'thanks', 'thank you', 'dhanyawad', 'shukriya'
    ];
    return ackPhrases.includes(clean);
  }

  /**
   * Check if text is explicitly a services inquiry (asking for list/services again)
   */
  isServicesQuery(text) {
    if (!text) return false;
    const lower = text.toLowerCase().trim();
    return /\b(service|services|service list|list services|all services|what do you offer|what services|kya services|kya karte ho|services kya hain)\b/i.test(lower);
  }

  /**
   * Check if text is an explicit website link request
   */
  isWebsiteRequest(text) {
    if (!text) return false;
    const lower = text.toLowerCase().trim();
    return /\b(website|site link|url|online link|web link|site)\b/i.test(lower);
  }

  /**
   * Extract phone number and/or name from contact submission
   */
  extractContactInfo(text) {
    if (!text) return null;
    const phoneRegex = /(?:\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}|\b\d{10}\b/;
    const matchPhone = text.match(phoneRegex);

    const hasNameIntro = /(?:i'm|im|my name is|this is|myself)\s+([a-zA-Z]{2,20})/i.test(text);

    if (!matchPhone && !hasNameIntro) {
      return null;
    }

    const callbackNumber = matchPhone ? matchPhone[0].trim() : null;

    let nameText = text;
    if (matchPhone) {
      nameText = nameText.replace(matchPhone[0], '');
    }

    nameText = nameText
      .replace(/(?:i'm|im|my name is|this is|myself|iam|here|hi|hello|hey|namaste)/gi, '')
      .replace(/[,.:;!?-]/g, '')
      .trim();

    let name = null;
    if (nameText.length >= 2 && nameText.length <= 25 && /^[a-zA-Z\s]+$/.test(nameText)) {
      name = nameText.split(/\s+/)[0];
      name = name.charAt(0).toUpperCase() + name.slice(1).toLowerCase();
    }

    return { name, callbackNumber };
  }

  /**
   * Get WhatsApp Business number dynamically
   */
  getWhatsAppNumber() {
    return process.env.AGENCY_CONTACT_NUMBER || process.env.ADMIN_WHATSAPP || config.agency.phone || '+91 9196030565';
  }

  /**
   * Main State Machine Processor
   */
  processMessage(phone, messageText) {
    const userSession = this.getState(phone);
    const lang = this.detectLanguage(messageText);
    const cleanText = messageText.trim();

    logger.info(`[State Machine Input] Phone: ${phone} | Current State: ${userSession.state} | Msg: "${cleanText}" | Lang: ${lang}`);

    // Universal Rule: Explicit Website Link Request
    if (this.isWebsiteRequest(cleanText)) {
      const siteMsg = lang === 'hinglish'
        ? `Aap humari website yahan visit kar sakte hain: ${kbData.guardrails.websiteLink}`
        : `You can visit our website here: ${kbData.guardrails.websiteLink}`;
      return siteMsg;
    }

    // STATE: START (default state for new user / greeting / first turn)
    if (userSession.state === 'START') {
      const directMatch = this.matchService(cleanText);
      if (directMatch) {
        this.updateState(phone, 'LOCKED', directMatch.id, false);
        const highlightsText = directMatch.highlights.map(h => `- ${h}`).join('\n');

        if (lang === 'hinglish') {
          return `Humari ${directMatch.name} ke key highlights yeh hain:
${highlightsText}

Aage ki discussion ke liye hamari team member aapko jald hi call karegi.`;
        } else {
          return `Here are the key highlights of our ${directMatch.name}:
${highlightsText}

Our team member will call you soon to discuss this further.`;
        }
      }

      this.updateState(phone, 'AWAITING_SELECTION', undefined, false);

      if (lang === 'hinglish') {
        return `Namaste! Grovyx yeh main services offer karta hai:
1. Web Development & Web Apps
2. Mobile & Web App Development
3. AI & WhatsApp Automation
4. Business Insights & Analytics
5. Custom Software & Retainers

Aap aage jaankari ke liye number (1-5) reply karein.`;
      } else {
        return `Hi! We offer these services:
1. Web Development & Web Apps
2. Mobile & Web App Development
3. AI & WhatsApp Automation
4. Business Insights & Analytics
5. Custom Software & Retainers

Reply with a number (1-5) to know more.`;
      }
    }

    // STATE: AWAITING_SELECTION
    if (userSession.state === 'AWAITING_SELECTION') {
      const serviceMatch = this.matchService(cleanText);

      if (serviceMatch) {
        this.updateState(phone, 'LOCKED', serviceMatch.id, false);

        const highlightsText = serviceMatch.highlights.map(h => `- ${h}`).join('\n');

        if (lang === 'hinglish') {
          return `Humari ${serviceMatch.name} ke key highlights yeh hain:
${highlightsText}

Aage ki discussion ke liye hamari team member aapko jald hi call karegi.`;
        } else {
          return `Here are the key highlights of our ${serviceMatch.name}:
${highlightsText}

Our team member will call you soon to discuss this further.`;
        }
      } else {
        // No service matched — re-send list with prompt
        if (lang === 'hinglish') {
          return `Hi! Grovyx yeh main services offer karta hai:
1. Web Development & Web Apps
2. Mobile & Web App Development
3. AI & WhatsApp Automation
4. Business Insights & Analytics
5. Custom Software & Retainers

Kripya ek number (1-5) chunein, ya service ka naam type karein jisme aap interest rakhte hain.`;
        } else {
          return `Hi! We offer these services:
1. Web Development & Web Apps
2. Mobile & Web App Development
3. AI & WhatsApp Automation
4. Business Insights & Analytics
5. Custom Software & Retainers

Please choose a number 1-5, or type the service name you're interested in.`;
        }
      }
    }

    // STATE: LOCKED
    if (userSession.state === 'LOCKED') {
      const isAck = this.isAcknowledgement(cleanText);
      const contactInfo = this.extractContactInfo(cleanText);

      // Case 1: User provides name and/or phone number
      if (contactInfo && (contactInfo.callbackNumber || contactInfo.name)) {
        userSession.awaitingContactDetails = false;
        userSession.contactRequested = true;
        userSession.contactProvided = true;
        userSession.capturedContact = contactInfo;
        this.states.set(phone, userSession);

        logger.lead(`[Contact Info Captured] Phone: ${phone} | Name: ${contactInfo.name || 'Not Provided'} | Callback Number: ${contactInfo.callbackNumber || 'Not Provided'}`);

        const ackName = contactInfo.name || '';
        if (lang === 'hinglish') {
          return `Shukriya${ackName ? ' ' + ackName : ''}! Hamari team aapko jald hi call karegi.`;
        } else {
          return `Thanks${ackName ? ' ' + ackName : ''}! Our team will call you soon.`;
        }
      }

      // Case 2: Simple acknowledgement ("ok", "sure", "got it")
      if (isAck) {
        if (userSession.contactProvided) {
          if (lang === 'hinglish') {
            return `Great, shukriya!`;
          } else {
            return `Great, thank you!`;
          }
        }

        if (userSession.contactRequested) {
          if (lang === 'hinglish') {
            return `Sure! Jab bhi aap ready hon, apna naam aur number share kar dein taaki hamari team reach out kar sake.`;
          } else {
            return `Sure! Whenever you're ready, please share your name and number so our team can reach out.`;
          }
        }
      }

      // Case 3: Exception — User asks about services again
      if (this.isServicesQuery(cleanText)) {
        this.updateState(phone, 'AWAITING_SELECTION', undefined, false);
        const waNum = this.getWhatsAppNumber();

        if (lang === 'hinglish') {
          return `Humari services list:
1. Web Development & Web Apps
2. Mobile & Web App Development
3. AI & WhatsApp Automation
4. Business Insights & Analytics
5. Custom Software & Retainers

Agar aap abhi bhi unsure hain, toh direct contact kar sakte hain:
📞 ${waNum}
🌐 ${kbData.guardrails.websiteLink}`;
        } else {
          return `Hi! We offer these services:
1. Web Development & Web Apps
2. Mobile & Web App Development
3. AI & WhatsApp Automation
4. Business Insights & Analytics
5. Custom Software & Retainers

If you're still not sure, feel free to contact us directly:
📞 ${waNum}
🌐 ${kbData.guardrails.websiteLink}`;
        }
      }

      // Case 4: Standard LOCKED state response asking for contact info (First time or non-ack question)
      userSession.contactRequested = true;
      userSession.awaitingContactDetails = true;
      this.states.set(phone, userSession);
      const waNum = this.getWhatsAppNumber();

      if (lang === 'hinglish') {
        return `Aapki query ke liye dhanyawad — I appreciate your interest, lekin is baare mein hamari team call par better discuss karegi.

📞 ${waNum}
🌐 ${kbData.guardrails.websiteLink}

Kripya apna naam aur phone number share karein taaki hamari team aapko jald hi call kar sake.`;
      } else {
        return `Thanks for sharing your query — I appreciate your interest, but this is something we can discuss better on a call.

📞 ${waNum}
🌐 ${kbData.guardrails.websiteLink}

Could you please share your name and a good number to call you on? Our team will reach out shortly.`;
      }
    }

    return "Thanks for contacting Grovyx Digital Solutions!";
  }
}

module.exports = new ConversationStateMachine();
