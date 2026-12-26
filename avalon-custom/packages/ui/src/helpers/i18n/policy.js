const languages = ['zh-CN'];

function normalizeLanguage(value) {
  if (typeof value !== 'string') return undefined;
  const normalized = value.toLowerCase().replace(/_/g, '-');
  if (normalized === 'zh-cn' || normalized === 'zh' || normalized === 'zh-hans') return 'zh-CN';
  return undefined;
}

// Old settings, browser preferences and legacy links all use this one UI locale.
function preferredLanguage() {
  return 'zh-CN';
}

function pageLanguage() {
  return 'zh-CN';
}

function parseStoredObject(raw) {
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

module.exports = { languages, normalizeLanguage, preferredLanguage, pageLanguage, parseStoredObject };
