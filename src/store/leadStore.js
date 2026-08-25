const fs = require('fs');
const path = require('path');
const logger = require('../utils/logger');

class LeadStore {
  constructor() {
    this.dataDir = path.join(__dirname, '../../data');
    this.filePath = path.join(this.dataDir, 'leads.json');
    this.leads = new Map();
    this.sessions = new Map(); // WhatsApp phone -> conversation context state
    this.init();
  }

  init() {
    try {
      if (!fs.existsSync(this.dataDir)) {
        fs.mkdirSync(this.dataDir, { recursive: true });
      }

      if (fs.existsSync(this.filePath)) {
        const fileContent = fs.readFileSync(this.filePath, 'utf8');
        const rawLeads = JSON.parse(fileContent || '[]');
        rawLeads.forEach(lead => this.leads.set(lead.phone, lead));
        logger.info(`Loaded ${this.leads.size} existing leads from local store.`);
      } else {
        // Seed default demo leads for Grovyx Agency Dashboard preview
        const seedLeads = [
          {
            id: 'GRV-1001',
            timestamp: new Date(Date.now() - 3600000 * 2).toISOString(),
            name: 'Alex Turner',
            phone: '+1 (555) 019-2834',
            service: 'Web Development & Web Apps',
            budget: '$2,500 - $5,000',
            timeline: '3 Weeks',
            status: 'Hot',
            summary: 'E-commerce platform build with Next.js & Payment Gateway integration.',
            score: 'Hot (95/100)',
            lastInteraction: new Date(Date.now() - 3600000 * 2).toISOString(),
            syncedToSheets: false,
            history: [
              { role: 'user', content: 'Hi, I need a modern web development team for my brand.' },
              { role: 'assistant', content: 'Hello Alex! Welcome to Grovyx. We specialize in high-performance Web Apps...' }
            ]
          },
          {
            id: 'GRV-1002',
            timestamp: new Date(Date.now() - 3600000 * 5).toISOString(),
            name: 'Sarah Chen',
            phone: '+1 (555) 438-9912',
            service: 'Mobile App Development (iOS & Android)',
            budget: '$5,000+',
            timeline: '6 Weeks',
            status: 'Qualified',
            summary: 'Cross-platform React Native healthcare client app with real-time sync.',
            score: 'Qualified (85/100)',
            lastInteraction: new Date(Date.now() - 3600000 * 5).toISOString(),
            syncedToSheets: false,
            history: []
          },
          {
            id: 'GRV-1003',
            timestamp: new Date(Date.now() - 3600000 * 12).toISOString(),
            name: 'Marcus Vance',
            phone: '+1 (555) 782-1102',
            service: 'AI Agents & Business Automation',
            budget: '$1,000 - $2,500',
            timeline: '2 Weeks',
            status: 'New',
            summary: 'Customer support AI agent & CRM sync via WhatsApp.',
            score: 'Warm (70/100)',
            lastInteraction: new Date(Date.now() - 3600000 * 12).toISOString(),
            syncedToSheets: false,
            history: []
          }
        ];

        seedLeads.forEach(lead => this.leads.set(lead.phone, lead));
        this.saveToFile();
        logger.info(`Initialized local lead store with demo lead records.`);
      }
    } catch (err) {
      logger.error(`Error initializing LeadStore: ${err.message}`);
    }
  }

  saveToFile() {
    try {
      const array = Array.from(this.leads.values());
      fs.writeFileSync(this.filePath, JSON.stringify(array, null, 2), 'utf8');
    } catch (err) {
      logger.error(`Failed to persist leads to file: ${err.message}`);
    }
  }

  getLead(phone) {
    return this.leads.get(phone);
  }

  getAllLeads() {
    return Array.from(this.leads.values()).sort((a, b) => new Date(b.lastInteraction) - new Date(a.lastInteraction));
  }

  saveOrUpdateLead(leadData) {
    const phone = leadData.phone;
    if (!phone) {
      logger.warn('saveOrUpdateLead called without valid phone identifier, skipping save.');
      return null;
    }
    const existing = this.leads.get(phone) || {};
    
    const id = existing.id || `GRV-${Math.floor(1000 + Math.random() * 9000)}`;
    const timestamp = existing.timestamp || new Date().toISOString();
    
    const updated = {
      ...existing,
      ...leadData,
      id,
      phone,
      timestamp,
      lastInteraction: new Date().toISOString(),
      syncedToSheets: leadData.syncedToSheets !== undefined ? leadData.syncedToSheets : (existing.syncedToSheets || false)
    };

    this.leads.set(phone, updated);
    this.saveToFile();
    logger.lead(`Updated lead record for ${updated.name || phone} [${updated.status || 'New'}]`);
    return updated;
  }

  getSession(phone) {
    if (!this.sessions.has(phone)) {
      this.sessions.set(phone, {
        phone: phone,
        step: 'greeting', // 'greeting', 'service_selection', 'budget', 'timeline', 'requirements', 'contact', 'qualified'
        name: null,
        service: null,
        budget: null,
        timeline: null,
        requirements: null,
        history: []
      });
    }
    const session = this.sessions.get(phone);
    if (!session.phone) session.phone = phone;
    return session;
  }

  updateSession(phone, updates) {
    const current = this.getSession(phone);
    const updated = { ...current, ...updates };
    this.sessions.set(phone, updated);
    return updated;
  }

  getLastBotReplies(session, limit = 3) {
    if (!session || !session.history) return [];
    return session.history
      .filter(msg => msg.role === 'assistant' && msg.content)
      .map(msg => msg.content)
      .slice(-limit);
  }

  resetSession(phone) {
    this.sessions.delete(phone);
  }

  getStats() {
    const leadsArr = Array.from(this.leads.values());
    const total = leadsArr.length;
    const webDev = leadsArr.filter(l => (l.service || '').toLowerCase().includes('web')).length;
    const appDev = leadsArr.filter(l => (l.service || '').toLowerCase().includes('app') || (l.service || '').toLowerCase().includes('mobile')).length;
    const aiAutomation = leadsArr.filter(l => (l.service || '').toLowerCase().includes('ai') || (l.service || '').toLowerCase().includes('automation')).length;
    const hotLeads = leadsArr.filter(l => (l.status || '').toLowerCase() === 'hot').length;
    const qualifiedLeads = leadsArr.filter(l => ['qualified', 'hot'].includes((l.status || '').toLowerCase())).length;

    return {
      totalLeads: total,
      webDevLeads: webDev,
      appDevLeads: appDev,
      aiAutomationLeads: aiAutomation,
      hotLeads,
      qualifiedLeads,
      syncedCount: leadsArr.filter(l => l.syncedToSheets).length
    };
  }
}

module.exports = new LeadStore();
