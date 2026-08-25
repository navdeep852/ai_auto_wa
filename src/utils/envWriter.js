/**
 * Safe .env updater.
 *
 * The original implementation spliced raw user input directly into the
 * .env file with a regex. Because it never rejected newline characters,
 * a value like:
 *
 *   sheetId = "abc123\nADMIN_WHATSAPP=+19995550000"
 *
 * would inject a brand-new, attacker-controlled env line. This version:
 *   1. Only allows updates to an explicit whitelist of known keys.
 *   2. Rejects any value containing newlines, carriage returns, or NUL
 *      bytes before it ever touches the file.
 *   3. Parses the file into a key/value map instead of doing in-place
 *      regex surgery, then re-serializes it — so malformed existing
 *      content can't be exploited either.
 */

const fs = require('fs');

// Only these keys may ever be written by the config API. Anything else
// (e.g. API_KEY, PORT) must be edited by hand on the server.
const ALLOWED_KEYS = new Set([
  'GOOGLE_SHEET_ID',
  'GOOGLE_SHEET_NAME',
  'GOOGLE_SERVICE_ACCOUNT_EMAIL',
  'GOOGLE_PRIVATE_KEY'
]);

class InvalidEnvValueError extends Error {}

function assertSafeValue(key, value) {
  if (typeof value !== 'string') {
    throw new InvalidEnvValueError(`${key} must be a string.`);
  }
  if (/[\r\n\0]/.test(value)) {
    throw new InvalidEnvValueError(`${key} must not contain newlines or null bytes.`);
  }
  if (value.length > 8192) {
    throw new InvalidEnvValueError(`${key} is too long.`);
  }
}

function parseEnvFile(content) {
  const lines = content.split('\n');
  const map = new Map();
  const order = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex === -1) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    const value = trimmed.slice(eqIndex + 1);
    map.set(key, value);
    order.push(key);
  }

  return { map, order };
}

function serializeEnvFile(map, order) {
  const seen = new Set();
  const lines = [];

  for (const key of order) {
    if (map.has(key) && !seen.has(key)) {
      lines.push(`${key}=${map.get(key)}`);
      seen.add(key);
    }
  }

  for (const [key, value] of map.entries()) {
    if (!seen.has(key)) {
      lines.push(`${key}=${value}`);
      seen.add(key);
    }
  }

  return lines.join('\n') + '\n';
}

/**
 * Update a set of whitelisted keys in the given .env file.
 * @param {string} envPath - absolute path to the .env file
 * @param {Object<string,string>} updates - key/value pairs to set
 * @returns {{updated: string[]}} the keys that were actually written
 */
function updateEnvFile(envPath, updates) {
  const updatedKeys = [];
  const existingContent = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8') : '';
  const { map, order } = parseEnvFile(existingContent);

  for (const [key, rawValue] of Object.entries(updates)) {
    if (rawValue === undefined || rawValue === null || rawValue === '') continue;

    if (!ALLOWED_KEYS.has(key)) {
      throw new InvalidEnvValueError(`${key} is not an editable setting.`);
    }

    // Preserve prior behavior of escaping literal newlines in private keys
    // (e.g. a pasted PEM key) as \n, but only AFTER validating there are no
    // raw newline bytes sneaking in some other way.
    const value = key === 'GOOGLE_PRIVATE_KEY' ? rawValue.replace(/\n/g, '\\n') : rawValue;

    assertSafeValue(key, value);

    if (!order.includes(key)) order.push(key);
    map.set(key, value);
    updatedKeys.push(key);
  }

  if (updatedKeys.length === 0) {
    return { updated: [] };
  }

  const newContent = serializeEnvFile(map, order);
  fs.writeFileSync(envPath, newContent, { encoding: 'utf8', mode: 0o600 });

  return { updated: updatedKeys };
}

module.exports = { updateEnvFile, InvalidEnvValueError, ALLOWED_KEYS };
