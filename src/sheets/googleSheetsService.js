const { google } = require('googleapis');
const config = require('../../config');
const logger = require('../utils/logger');
const leadStore = require('../store/leadStore');

class GoogleSheetsService {
  constructor() {
    this.spreadsheetId = process.env.GOOGLE_SHEET_ID || config.googleSheets.spreadsheetId;
    this.sheetName = process.env.GOOGLE_SHEET_NAME || config.googleSheets.sheetName;
    this.clientEmail = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL || null;
    this.privateKey = process.env.GOOGLE_PRIVATE_KEY ? process.env.GOOGLE_PRIVATE_KEY.replace(/\\n/g, '\n') : null;
    this.sheetsApi = null;
    
    this.init();
  }

  init() {
    if (this.clientEmail && this.privateKey && this.spreadsheetId) {
      try {
        const auth = new google.auth.JWT(
          this.clientEmail,
          null,
          this.privateKey,
          ['https://www.googleapis.com/auth/spreadsheets']
        );
        this.sheetsApi = google.sheets({ version: 'v4', auth });
        logger.success('Google Sheets API authenticated successfully.');
      } catch (err) {
        logger.warn(`Google Sheets Authentication Warning: ${err.message}. Running in offline/mock mode.`);
      }
    } else {
      logger.info('Google Sheets API credentials not set in .env. Operating in offline lead-store mode (Sync available once credentials configured).');
    }
  }

  isConfigured() {
    return !!(this.sheetsApi && this.spreadsheetId);
  }

  async ensureHeaders() {
    if (!this.isConfigured()) return false;

    try {
      const response = await this.sheetsApi.spreadsheets.values.get({
        spreadsheetId: this.spreadsheetId,
        range: `${this.sheetName}!A1:Z1`,
      });

      const rows = response.data.values;
      if (!rows || rows.length === 0) {
        await this.sheetsApi.spreadsheets.values.update({
          spreadsheetId: this.spreadsheetId,
          range: `${this.sheetName}!A1`,
          valueInputOption: 'USER_ENTERED',
          requestBody: {
            values: [config.googleSheets.headers]
          }
        });
        logger.success('Initial table headers created in Google Sheet.');
      }
      return true;
    } catch (err) {
      logger.error(`Error ensuring Google Sheets headers: ${err.message}`);
      return false;
    }
  }

  async appendLead(lead) {
    if (!this.isConfigured()) {
      logger.info(`[Offline Mode] Lead ${lead.name || lead.phone} saved to local database.`);
      return { success: true, mode: 'local' };
    }

    try {
      await this.ensureHeaders();

      const rowValues = [
        lead.id || `GRV-${Math.floor(1000 + Math.random() * 9000)}`,
        new Date().toLocaleString(),
        lead.name || 'Grovyx Client',
        lead.phone || 'N/A',
        lead.service || 'Web & Digital Services',
        lead.budget || 'TBD',
        lead.timeline || 'Flexible',
        lead.status || 'New',
        lead.summary || 'Inquiry via WhatsApp',
        lead.score || 'Qualified',
        lead.lastInteraction || new Date().toLocaleString()
      ];

      await this.sheetsApi.spreadsheets.values.append({
        spreadsheetId: this.spreadsheetId,
        range: `${this.sheetName}!A:K`,
        valueInputOption: 'USER_ENTERED',
        requestBody: {
          values: [rowValues]
        }
      });

      leadStore.saveOrUpdateLead({ phone: lead.phone, syncedToSheets: true });
      logger.success(`Lead ${lead.name} synced to Google Sheets successfully.`);
      return { success: true, mode: 'google_sheets' };
    } catch (err) {
      logger.error(`Google Sheets sync error for ${lead.phone}: ${err.message}`);
      return { success: false, error: err.message };
    }
  }

  async syncAllLeads() {
    const leads = leadStore.getAllLeads();
    if (!this.isConfigured()) {
      return {
        success: false,
        message: 'Google Sheets is not configured yet. Please enter your GOOGLE_SHEET_ID and Service Account credentials in settings or .env file.',
        syncedCount: 0,
        totalLeads: leads.length
      };
    }

    let syncedCount = 0;
    for (const lead of leads) {
      const result = await this.appendLead(lead);
      if (result.success) syncedCount++;
    }

    return {
      success: true,
      message: `Successfully synced ${syncedCount} leads to Google Sheets!`,
      syncedCount,
      totalLeads: leads.length
    };
  }
}

module.exports = new GoogleSheetsService();
