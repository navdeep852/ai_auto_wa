class GrovyxApp {
  constructor() {
    this.currentTab = 'overview';
    this.leads = [];
    this.init();
  }

  init() {
    this.setupTabs();
    this.loadStatus();
    this.loadLeads();
    this.setupSSEStream();

    // Poll status every 5 seconds to keep QR code and status badges live
    setInterval(() => this.loadStatus(), 5000);
    setInterval(() => this.loadLeads(), 10000);
  }

  setupTabs() {
    document.querySelectorAll('.tab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const tabId = btn.getAttribute('data-tab');
        this.switchTab(tabId);
      });
    });
  }

  switchTab(tabId) {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));

    const btn = document.querySelector(`.tab-btn[data-tab="${tabId}"]`);
    const content = document.getElementById(`tab-${tabId}`);

    if (btn && content) {
      btn.classList.add('active');
      content.classList.add('active');
      this.currentTab = tabId;
    }
  }

  async loadStatus() {
    try {
      const res = await fetch('/api/status', {
        headers: { 'x-api-key': window.GROVYX_API_KEY }
      });
      const data = await res.json();

      // Update WhatsApp Badge & QR
      const waDot = document.getElementById('waStatusDot');
      const waText = document.getElementById('waStatusText');
      const qrBox = document.getElementById('qrBox');

      if (data.whatsapp.state === 'connected') {
        waDot.className = 'status-dot online';
        waText.textContent = 'WhatsApp: Active & Connected';
        qrBox.innerHTML = `
          <div style="height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; color: var(--accent-emerald);">
            <div style="font-size: 3rem; margin-bottom: 0.5rem;">✅</div>
            <div style="font-weight: 600;">WhatsApp Connected!</div>
          </div>`;
      } else if (data.whatsapp.qrCodeDataUrl) {
        waDot.className = 'status-dot connecting';
        waText.textContent = 'WhatsApp: Ready for QR Scan';
        qrBox.innerHTML = `<img src="${data.whatsapp.qrCodeDataUrl}" alt="WhatsApp QR Code">`;
      } else {
        waDot.className = 'status-dot connecting';
        waText.textContent = `WhatsApp: ${data.whatsapp.state || 'Connecting'}...`;
        qrBox.innerHTML = `
          <div style="height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; padding: 1rem; color: var(--text-secondary);">
            <div style="font-size: 1.5rem; margin-bottom: 0.5rem; animation: spin 2s linear infinite;">⏳</div>
            <div style="font-weight: 600; font-size: 0.85rem; margin-bottom: 0.4rem;">Connecting to WhatsApp...</div>
            <div style="font-size: 0.75rem; color: var(--text-muted); margin-bottom: 0.75rem;">Generating QR Code</div>
            <button class="btn btn-secondary" style="font-size: 0.75rem; padding: 0.35rem 0.7rem;" onclick="window.app.reconnectWhatsApp(true)">
              🔄 Reset & Refresh QR
            </button>
          </div>`;
      }

      // Update Google Sheets Badge
      const sheetsDot = document.getElementById('sheetsStatusDot');
      const sheetsText = document.getElementById('sheetsStatusText');

      if (data.googleSheets.configured) {
        sheetsDot.className = 'status-dot online';
        sheetsText.textContent = `Google Sheets: Connected (${data.googleSheets.sheetName})`;
      } else {
        sheetsDot.className = 'status-dot';
        sheetsText.textContent = 'Google Sheets: Local Mode';
      }

      // Update Stats
      if (data.stats) {
        document.getElementById('statTotalLeads').textContent = data.stats.totalLeads || 0;
        document.getElementById('statWebLeads').textContent = data.stats.webDevLeads || 0;
        document.getElementById('statAppLeads').textContent = data.stats.appDevLeads || 0;
        document.getElementById('statAiLeads').textContent = data.stats.aiAutomationLeads || 0;
        document.getElementById('statHotLeads').textContent = data.stats.hotLeads || 0;
      }

    } catch (err) {
      console.error('Error fetching system status:', err);
    }
  }

  async loadLeads() {
    try {
      const res = await fetch('/api/leads', {
        headers: { 'x-api-key': window.GROVYX_API_KEY }
      });
      const data = await res.json();
      this.leads = data.leads || [];

      this.renderOverviewTable(this.leads);
      this.renderCrmTable(this.leads);
    } catch (err) {
      console.error('Error loading lead database:', err);
    }
  }

  renderOverviewTable(leads) {
    const tbody = document.getElementById('overviewLeadsTable');
    if (!tbody) return;

    if (leads.length === 0) {
      tbody.innerHTML = `<tr><td colspan="7" style="text-align: center; color: var(--text-dim);">No leads recorded yet.</td></tr>`;
      return;
    }

    tbody.innerHTML = leads.slice(0, 5).map(lead => `
      <tr>
        <td><strong>${lead.id}</strong></td>
        <td>
          <div style="font-weight: 600;">${lead.name || 'Client'}</div>
          <div style="font-size: 0.75rem; color: var(--text-muted);">${lead.phone}</div>
        </td>
        <td>${lead.service || 'Web / Digital'}</td>
        <td>
          <div>${lead.budget || 'TBD'}</div>
          <div style="font-size: 0.75rem; color: var(--text-muted);">${lead.timeline || 'Flexible'}</div>
        </td>
        <td>${this.getStatusTag(lead.status)}</td>
        <td style="max-width: 200px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">
          ${lead.summary || 'Inquiry via WhatsApp'}
        </td>
        <td>
          <button class="btn btn-secondary" style="padding: 0.3rem 0.6rem; font-size: 0.75rem;" onclick="window.app.syncToSheets()">
            Sync Sheet
          </button>
        </td>
      </tr>
    `).join('');
  }

  renderCrmTable(leads) {
    const tbody = document.getElementById('crmLeadsTable');
    if (!tbody) return;

    if (leads.length === 0) {
      tbody.innerHTML = `<tr><td colspan="7" style="text-align: center; color: var(--text-dim);">No leads recorded yet.</td></tr>`;
      return;
    }

    tbody.innerHTML = leads.map(lead => `
      <tr>
        <td><strong>${lead.id}</strong></td>
        <td>
          <div style="font-weight: 600;">${lead.name || 'Client'}</div>
          <div style="font-size: 0.8rem; color: var(--text-muted);">${lead.phone}</div>
        </td>
        <td>${lead.service || 'Web / Digital'}</td>
        <td>${lead.budget || 'TBD'} (${lead.timeline || 'Flexible'})</td>
        <td>
          ${this.getStatusTag(lead.status)}
          <div style="font-size: 0.75rem; color: var(--text-muted); margin-top: 0.2rem;">${lead.score || 'Qualified'}</div>
        </td>
        <td>
          ${lead.syncedToSheets 
            ? '<span style="color: var(--accent-emerald); font-weight: 600;">✅ Synced</span>' 
            : '<span style="color: var(--accent-amber); font-weight: 600;">⏳ Pending Sync</span>'}
        </td>
        <td>
          <button class="btn btn-primary" style="padding: 0.35rem 0.75rem; font-size: 0.8rem;" onclick="window.app.syncToSheets()">
            Sync Row
          </button>
        </td>
      </tr>
    `).join('');
  }

  getStatusTag(status) {
    const st = (status || 'new').toLowerCase();
    if (st === 'hot') return `<span class="tag tag-hot">🔥 Hot Lead</span>`;
    if (st === 'qualified') return `<span class="tag tag-qualified">✅ Qualified</span>`;
    return `<span class="tag tag-progress">⏳ In Progress</span>`;
  }

  async syncToSheets() {
    try {
      const res = await fetch('/api/sheets/sync', {
        method: 'POST',
        headers: { 'x-api-key': window.GROVYX_API_KEY }
      });
      const data = await res.json();
      alert(data.message);
      this.loadStatus();
      this.loadLeads();
    } catch (err) {
      alert(`Sync failed: ${err.message}`);
    }
  }

  async reconnectWhatsApp(forceReset = false) {
    try {
      await fetch('/api/whatsapp/connect', {
        method: 'POST',
        headers: {
          'x-api-key': window.GROVYX_API_KEY,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ forceReset })
      });
      this.loadStatus();
    } catch (err) {
      alert(`Connection failed: ${err.message}`);
    }
  }

  async saveSettings(e) {
    e.preventDefault();
    const sheetId = document.getElementById('cfgSheetId').value.trim();
    const sheetName = document.getElementById('cfgSheetName').value.trim();
    const serviceEmail = document.getElementById('cfgServiceEmail').value.trim();
    const privateKey = document.getElementById('cfgPrivateKey').value.trim();

    try {
      const res = await fetch('/api/sheets/config', {
        method: 'POST',
        headers: {
          'x-api-key': window.GROVYX_API_KEY,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ sheetId, sheetName, serviceEmail, privateKey })
      });
      const data = await res.json();
      alert(data.message);
      this.loadStatus();
    } catch (err) {
      alert(`Saving settings failed: ${err.message}`);
    }
  }

  sendSimMessage() {
    if (window.chatSimulator) {
      window.chatSimulator.sendMessage();
    }
  }

  setupSSEStream() {
    const terminal = document.getElementById('terminalLogs');
    if (!terminal) return;

    try {
      const evtSource = new EventSource(`/api/logs/stream?apiKey=${encodeURIComponent(window.GROVYX_API_KEY)}`);
      evtSource.onmessage = (e) => {
        const log = JSON.parse(e.data);
        const line = document.createElement('div');
        line.className = `log-line log-${log.type || 'info'}`;
        const timeStr = new Date(log.timestamp).toLocaleTimeString();
        line.innerHTML = `<span class="log-time">[${timeStr}]</span> [${log.type.toUpperCase()}] ${log.message}`;
        terminal.appendChild(line);
        terminal.scrollTop = terminal.scrollHeight;
      };
    } catch (err) {
      console.warn('SSE EventSource error:', err);
    }
  }
}

window.app = new GrovyxApp();
