/**
 * Rate limiters for routes that are either expensive (AI API calls),
 * risky (forcing a WhatsApp reconnect), or writeable (credential updates).
 *
 * Requires: npm install express-rate-limit
 */

const rateLimit = require('express-rate-limit');

// Simulated chat hits your Gemini/OpenAI key on every call — cap it hard.
const simulateChatLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many simulate-chat requests. Please slow down.' }
});

// Forcing a WhatsApp reconnect/QR refresh should be rare. Repeated resets
// look suspicious to WhatsApp's anti-bot systems and increase ban risk.
const whatsappConnectLimiter = rateLimit({
  windowMs: 5 * 60 * 1000, // 5 minutes
  max: 3,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many WhatsApp connection attempts. Please wait before retrying.' }
});

// Writing to .env / credential updates — should almost never happen rapidly.
const configWriteLimiter = rateLimit({
  windowMs: 10 * 60 * 1000, // 10 minutes
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many configuration update attempts. Please wait before retrying.' }
});

// General-purpose light limiter for everything else under /api.
const generalApiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please slow down.' }
});

module.exports = {
  simulateChatLimiter,
  whatsappConnectLimiter,
  configWriteLimiter,
  generalApiLimiter
};
