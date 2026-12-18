const VISITOR_ID_STORAGE_KEY = 'trustcheck_visitor_id';
const VISITOR_ID_PATTERN = /^[a-zA-Z0-9_-]{16,80}$/;

let fallbackMemoryVisitorId: string | null = null;

function createRandomVisitorId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function getVisitorId(): string {
  if (typeof window === 'undefined') {
    if (!fallbackMemoryVisitorId) {
      fallbackMemoryVisitorId = createRandomVisitorId();
    }
    return fallbackMemoryVisitorId;
  }

  try {
    const existing = window.localStorage.getItem(VISITOR_ID_STORAGE_KEY);
    if (existing && VISITOR_ID_PATTERN.test(existing)) {
      return existing;
    }
    const generated = createRandomVisitorId();
    window.localStorage.setItem(VISITOR_ID_STORAGE_KEY, generated);
    return generated;
  } catch {
    if (!fallbackMemoryVisitorId) {
      fallbackMemoryVisitorId = createRandomVisitorId();
    }
    return fallbackMemoryVisitorId;
  }
}

export function getVisitorHeaders(): Record<string, string> {
  return {
    'X-Visitor-Id': getVisitorId(),
  };
}
