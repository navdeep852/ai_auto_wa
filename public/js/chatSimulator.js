class ChatSimulator {
  constructor() {
    this.container = document.getElementById('simMessages');
    this.input = document.getElementById('simInput');
    this.simPhone = '+1 (555) 987-6543';
    this.simName = 'Alex (Simulator)';
  }

  appendMessage(content, type = 'incoming') {
    if (!this.container) return;
    
    const bubble = document.createElement('div');
    bubble.className = `msg-bubble msg-${type}`;
    
    // Parse markdown-style formatting (*bold*, _italic_)
    let formatted = content
      .replace(/\*(.*?)\*/g, '<strong>$1</strong>')
      .replace(/_(.*?)_/g, '<em>$1</em>')
      .replace(/\n/g, '<br>');

    bubble.innerHTML = formatted;
    this.container.appendChild(bubble);
    this.container.scrollTop = this.container.scrollHeight;
  }

  async sendMessage() {
    const text = this.input.value.trim();
    if (!text) return;

    this.appendMessage(text, 'outgoing');
    this.input.value = '';

    try {
      const res = await fetch('/api/simulate-chat', {
        method: 'POST',
        headers: {
          'x-api-key': window.GROVYX_API_KEY,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          phone: this.simPhone,
          name: this.simName,
          message: text
        })
      });

      const data = await res.json();
      if (data.reply) {
        this.appendMessage(data.reply, 'incoming');
      }

      if (data.leadState) {
        this.updateExtractionPanel(data.leadState);
      }

      // Refresh overall dashboard leads table
      if (window.app) {
        window.app.loadLeads();
      }

    } catch (err) {
      this.appendMessage(`⚠️ Error communicating with Grovyx bot: ${err.message}`, 'incoming');
    }
  }

  updateExtractionPanel(lead) {
    const nameEl = document.getElementById('simExtractedName');
    const serviceEl = document.getElementById('simExtractedService');
    const budgetEl = document.getElementById('simExtractedBudget');
    const scoreEl = document.getElementById('simExtractedScore');

    if (nameEl) nameEl.value = lead.name || this.simName;
    if (serviceEl) serviceEl.value = lead.service || 'Identifying...';
    if (budgetEl) budgetEl.value = lead.budget || 'Gathering...';
    if (scoreEl) scoreEl.value = `${lead.status || 'In Progress'} (${lead.score || '80/100'})`;
  }
}

window.chatSimulator = new ChatSimulator();
