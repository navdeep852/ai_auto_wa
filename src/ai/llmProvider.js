const { GoogleGenerativeAI } = require('@google/generative-ai');
const logger = require('../utils/logger');

/**
 * LLM Provider Abstraction Layer
 * Supports NVIDIA NIM (Primary), Google Gemini (Fallback), and extensible to OpenAI / Groq.
 * Includes in-memory request counter and provider usage statistics.
 */
class LLMProvider {
  constructor() {
    this.nvidiaEndpoint = 'https://integrate.api.nvidia.com/v1/chat/completions';
    
    // In-memory usage statistics
    this.stats = {
      totalRequests: 0,
      nvidiaRequests: 0,
      geminiRequests: 0,
      ruleFallbackRequests: 0,
      startedAt: new Date().toISOString()
    };
  }

  /**
   * Helper function for delayed retry
   */
  sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /**
   * Main unified entry point for LLM completions
   * @param {Array<{role: string, content: string}>} messages - Prior user & assistant messages
   * @param {string} systemPrompt - System instruction & knowledge base injection
   * @param {Object} options - Override settings (temperature, maxTokens, provider, model)
   * @returns {Promise<{replyText: string, provider: string, modelUsed: string}>}
   */
  async getAssistantReply(messages = [], systemPrompt = '', options = {}) {
    this.stats.totalRequests++;
    const provider = (options.provider || process.env.LLM_PROVIDER || 'nvidia').toLowerCase();

    // Try primary chosen provider: NVIDIA NIM
    if (provider === 'nvidia' && process.env.NVIDIA_API_KEY) {
      try {
        const res = await this.callNvidiaNim(messages, systemPrompt, options);
        if (res && res.replyText) {
          this.stats.nvidiaRequests++;
          logger.info(`[LLM Usage] Provider: NVIDIA NIM | Model: ${res.modelUsed} | Total: ${this.stats.totalRequests} (NVIDIA: ${this.stats.nvidiaRequests}, Gemini: ${this.stats.geminiRequests})`);
          return res;
        }
      } catch (err) {
        logger.warn(`NVIDIA NIM API call failed (${err.message}). Falling back to Gemini...`);
      }
    }

    // Fallback or explicit choice: Google Gemini API
    if (process.env.GEMINI_API_KEY) {
      try {
        const res = await this.callGemini(messages, systemPrompt, options);
        if (res && res.replyText) {
          this.stats.geminiRequests++;
          logger.info(`[LLM Usage] Provider: Gemini (Fallback) | Model: ${res.modelUsed} | Total: ${this.stats.totalRequests} (NVIDIA: ${this.stats.nvidiaRequests}, Gemini: ${this.stats.geminiRequests})`);
          return res;
        }
      } catch (err) {
        logger.warn(`Gemini API call failed: ${err.message}`);
      }
    }

    // Track rule fallback count
    this.stats.ruleFallbackRequests++;
    if (provider === 'nvidia' && !process.env.NVIDIA_API_KEY) {
      logger.warn('NVIDIA_API_KEY is not configured in .env.');
    }

    throw new Error('No active LLM provider available or all API calls failed.');
  }

  /**
   * Call NVIDIA NIM OpenAI-compatible chat completion endpoint
   */
  async callNvidiaNim(messages, systemPrompt, options = {}) {
    const apiKey = process.env.NVIDIA_API_KEY;
    if (!apiKey) {
      throw new Error('NVIDIA_API_KEY is missing');
    }

    const model = options.model || process.env.NVIDIA_MODEL || 'nvidia/llama-3.1-nemotron-70b-instruct';
    const temperature = options.temperature ?? 0.7;
    const maxTokens = options.maxTokens ?? 500;

    const formattedMessages = [
      { role: 'system', content: systemPrompt },
      ...messages.map(m => ({
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: m.content
      }))
    ];

    const bodyPayload = {
      model,
      messages: formattedMessages,
      temperature,
      max_tokens: maxTokens
    };

    let attempts = 0;
    const maxRetries = 3;
    let delayMs = 1000;

    while (attempts < maxRetries) {
      attempts++;
      try {
        const response = await fetch(this.nvidiaEndpoint, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${apiKey}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(bodyPayload)
        });

        if (response.status === 429) {
          logger.warn(`NVIDIA NIM Rate Limited (429). Retry attempt ${attempts}/${maxRetries} in ${delayMs}ms...`);
          await this.sleep(delayMs);
          delayMs *= 2;
          continue;
        }

        if (!response.ok) {
          const errText = await response.text();
          throw new Error(`HTTP ${response.status}: ${errText}`);
        }

        const data = await response.json();
        const replyText = data?.choices?.[0]?.message?.content;
        
        if (!replyText) {
          throw new Error('Empty reply received from NVIDIA NIM API');
        }

        return {
          replyText,
          provider: 'nvidia',
          modelUsed: model
        };
      } catch (err) {
        if (attempts >= maxRetries) {
          throw err;
        }
        logger.warn(`NVIDIA NIM API transient error (${err.message}). Retrying in ${delayMs}ms...`);
        await this.sleep(delayMs);
        delayMs *= 2;
      }
    }

    throw new Error('NVIDIA NIM API failed after retries');
  }

  /**
   * Call Google Gemini API (Fallback)
   */
  async callGemini(messages, systemPrompt, options = {}) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error('GEMINI_API_KEY is missing');
    }

    const genAI = new GoogleGenerativeAI(apiKey);
    const modelName = options.model || process.env.GEMINI_MODEL || 'gemini-1.5-flash';
    const model = genAI.getGenerativeAIModel({ model: modelName });

    let historyText = messages.map(m => `${m.role === 'user' ? 'Client' : 'Assistant'}: ${m.content}`).join('\n');
    const fullPrompt = `${systemPrompt}\n\nCONVERSATION HISTORY:\n${historyText}\n\nPlease generate the next assistant response.`;

    const result = await model.generateContent(fullPrompt);
    const response = await result.response;
    const replyText = response.text();

    return {
      replyText,
      provider: 'gemini',
      modelUsed: modelName
    };
  }

  /**
   * Return LLM status and usage statistics
   */
  getStatus() {
    return {
      activeProvider: process.env.LLM_PROVIDER || 'nvidia',
      nvidiaConfigured: !!process.env.NVIDIA_API_KEY,
      nvidiaModel: process.env.NVIDIA_MODEL || 'nvidia/llama-3.1-nemotron-70b-instruct',
      geminiConfigured: !!process.env.GEMINI_API_KEY,
      geminiModel: process.env.GEMINI_MODEL || 'gemini-1.5-flash',
      usageStats: { ...this.stats }
    };
  }
}

module.exports = new LLMProvider();
