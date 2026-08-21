/**
 * api_client.js — HTTP client for the AI Meeting Co-Host backend.
 * Used by: background/service_worker.js (as module import),
 *          setup/setup.js and settings/settings.js (as module import).
 *
 * Features:
 *  - Configurable base URL from chrome.storage.local
 *  - JSON and multipart/form-data support
 *  - Exponential back-off retry on 5xx / network errors
 *  - Request timeout via AbortController
 *  - Descriptive ApiError with statusCode
 */

'use strict';

/**
 * Structured API error with HTTP status code.
 */
class ApiError extends Error {
  /**
   * @param {number} statusCode
   * @param {any}    body  — parsed JSON response body (if available)
   */
  constructor(statusCode, body) {
    const detail = body?.detail ?? body?.error ?? JSON.stringify(body);
    super(`HTTP ${statusCode}: ${detail}`);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.body = body;
  }
}

/**
 * Lightweight async HTTP client.
 */
class ApiClient {
  /**
   * @param {string} baseUrl — backend root URL, e.g. "https://api.myserver.com"
   * @param {object} [options]
   * @param {number} [options.timeoutMs=30000]   — per-request timeout in ms
   * @param {number} [options.maxRetries=3]       — max attempts for 5xx / network errors
   */
  constructor(baseUrl, { timeoutMs = 30_000, maxRetries = 3 } = {}) {
    this.baseUrl    = baseUrl.replace(/\/+$/, '');
    this.timeoutMs  = timeoutMs;
    this.maxRetries = maxRetries;
  }

  // ── Public helpers ─────────────────────────────────────────────────────────

  async get(path, options = {}) {
    return this._request('GET', path, { ...options });
  }

  async post(path, body = {}, options = {}) {
    return this._request('POST', path, { ...options, body });
  }

  async delete(path, options = {}) {
    return this._request('DELETE', path, { ...options });
  }

  /**
   * Multipart file upload.
   * @param {string}   path
   * @param {FormData} formData
   */
  async uploadFile(path, formData) {
    return this._request('POST', path, { body: formData, isUpload: true });
  }

  // ── Core request ───────────────────────────────────────────────────────────

  async _request(method, path, options = {}) {
    const url = `${this.baseUrl}${path.startsWith('/') ? path : `/${path}`}`;

    const fetchInit = { method, headers: {} };

    if (options.body !== undefined) {
      if (options.isUpload) {
        // FormData — let fetch set Content-Type with boundary automatically
        fetchInit.body = options.body;
      } else {
        fetchInit.headers['Content-Type'] = 'application/json';
        fetchInit.body = JSON.stringify(options.body);
      }
    }

    let attempt = 0;
    let delay   = 1_000; // 1s initial back-off

    while (attempt < this.maxRetries) {
      attempt++;

      const controller = new AbortController();
      const timerId    = setTimeout(() => controller.abort(), this.timeoutMs);
      fetchInit.signal = controller.signal;

      try {
        const response = await fetch(url, fetchInit);
        clearTimeout(timerId);

        if (!response.ok) {
          const body = await response.json().catch(() => ({}));
          const err  = new ApiError(response.status, body);

          // Do not retry client errors
          if (response.status < 500) throw err;

          // 5xx — retry if attempts remain
          if (attempt >= this.maxRetries) throw err;
          await _sleep(delay);
          delay *= 2;
          continue;
        }

        // Parse JSON (or return empty object if no body)
        return await response.json().catch(() => ({}));

      } catch (err) {
        clearTimeout(timerId);

        if (err instanceof ApiError) throw err; // already handled

        // Network error / timeout — retry
        if (attempt >= this.maxRetries) throw err;
        await _sleep(delay);
        delay *= 2;
      }
    }
  }
}

// ── Shared singleton with URL-change detection ─────────────────────────────

let _instance    = null;
let _instanceUrl = null;

/**
 * Returns a shared ApiClient instance for the configured backend URL.
 * Reads backendUrl from chrome.storage.local each time to detect URL changes.
 *
 * @throws {Error} if backendUrl is not configured
 * @returns {Promise<ApiClient>}
 */
async function getApiClient() {
  const { backendUrl } = await chrome.storage.local.get('backendUrl');
  if (!backendUrl) throw new Error('Backend URL is not configured. Please complete setup.');

  // Normalize: strip trailing slash, then always append /api/v1
  // This way callers write /health, /questions/ask etc. — no double-prefix possible
  const normalizedBase = backendUrl.replace(/\/+$/, '') + '/api/v1';

  if (!_instance || _instanceUrl !== normalizedBase) {
    _instance    = new ApiClient(normalizedBase);
    _instanceUrl = normalizedBase;
  }

  return _instance;
}

// ── Utility ────────────────────────────────────────────────────────────────

function _sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export { ApiClient, ApiError, getApiClient };
