const path = require('path');
require('dotenv').config();

module.exports = {
  agency: {
    name: 'Grovyx',
    fullName: 'Grovyx Digital Solutions',
    tagline: 'Your Business, build for growth online.',
    website: 'https://grovyx.vercel.app/',
    email: 'contact@grovyx.com',
    phone: process.env.AGENCY_CONTACT_NUMBER || process.env.ADMIN_WHATSAPP || '+91 9196030565',
    whatsappAdminNumber: process.env.ADMIN_WHATSAPP || '+91 9196030565'
  },
  googleSheets: {
    spreadsheetId: process.env.GOOGLE_SHEET_ID || '',
    sheetName: process.env.GOOGLE_SHEET_NAME || 'Grovyx Leads',
    headers: [
      'ID',
      'Timestamp',
      'Lead Name',
      'Phone Number',
      'Primary Service Needed',
      'Estimated Budget',
      'Desired Timeline',
      'Lead Status',
      'Project Summary / Key Requirements',
      'Lead Score',
      'Last Interaction'
    ]
  },
  server: {
    port: process.env.PORT || 3000
  },
  delays: {
    readDelayMs: parseInt(process.env.READ_DELAY_MS, 10) || 6000,
    replyDelayMs: parseInt(process.env.REPLY_DELAY_MS, 10) || 8000
  }
};
