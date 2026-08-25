const config = require('../../config');
const kbData = require('../data/knowledgeBase.json');

const KnowledgeBase = {
  agencyInfo: kbData.agency || config.agency,
  data: kbData,
  services: kbData.services,

  /**
   * Option A: Returns full Knowledge Base string formatted for System Prompt Injection
   */
  getSystemPromptKnowledge() {
    const servicesText = Object.values(kbData.services).map(s => `
- **${s.name}**:
  ${s.highlights.map(h => `* ${h}`).join('\n  ')}
`).join('');

    return `
========================================
GROVYX DIGITAL SOLUTIONS KNOWLEDGE BASE
========================================
Agency Name: ${kbData.agency.fullName} (${kbData.agency.name})
Tagline: "${kbData.agency.tagline}"
Website: ${kbData.agency.website}

SERVICES & HIGHLIGHTS:
${servicesText}

MANDATORY CONVERSATION FLOW RULES:
1. GENERAL SERVICES INQUIRY: When the client asks about services generally ("what services do you offer", "tell me about your services"), list the 5 service category names briefly (just names, one line each).
2. SPECIFIC SERVICE INQUIRY: When the client asks about or picks ONE specific service (e.g. "web development", "AI automation"), give 2-3 key highlight bullet points for that service ONLY, and end with: "Our team member will call you soon to discuss this further."
3. FOLLOW-UP / PRICING / ANY FURTHER QUESTIONS: If the client asks anything more after a specific service has been detailed (pricing, timeline, discounts, features, or any follow-up), reply with: "I appreciate your interest and understand your query, but this is something we can discuss better on a call."
4. NEVER mention, offer, or link to Calendly under any condition.
5. WEBSITE LINK: ONLY share https://grovyx.vercel.app/ if the client explicitly asks for a website link or online source.
========================================`;
  },

  /**
   * General services summary text
   */
  getGeneralServicesText() {
    return `Grovyx offers 5 main service categories:
1. Web Development & Web Apps
2. Mobile & Web Apps
3. AI & WhatsApp Automation
4. Business Analytics & Dashboards
5. Custom Software & Retainers`;
  },

  /**
   * Get specific service detail highlights
   */
  getServiceDetail(serviceKey) {
    const s = kbData.services[serviceKey];
    if (!s) return null;

    const highlightsText = s.highlights.map(h => `- ${h}`).join('\n');
    return `Here are the key highlights of our ${s.name} service:
${highlightsText}

Our team member will call you soon to discuss this further.`;
  },

  getFollowupCallResponse() {
    return kbData.guardrails.followupCallScript;
  }
};

module.exports = KnowledgeBase;
