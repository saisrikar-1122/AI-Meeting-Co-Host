document.addEventListener('DOMContentLoaded', async () => {
  const urlInput = document.getElementById('backend-url');
  const themeSelect = document.getElementById('theme-select');
  const testBtn = document.getElementById('test-btn');
  const saveBtn = document.getElementById('save-btn');
  const resetBtn = document.getElementById('reset-btn');
  const closeBtn = document.getElementById('close-btn');
  const statusMsg = document.getElementById('status-msg');

  // Load existing settings
  const { backendUrl, theme = 'theme-dark' } = await chrome.storage.local.get(['backendUrl', 'theme']);
  
  if (backendUrl) urlInput.value = backendUrl;
  themeSelect.value = theme;
  document.body.className = theme;

  themeSelect.addEventListener('change', () => {
    document.body.className = themeSelect.value;
  });

  testBtn.addEventListener('click', async () => {
    const url = normalizeBackendUrl(urlInput.value);
    if (!url) return;

    testBtn.disabled = true;
    statusMsg.textContent = 'Testing...';
    statusMsg.className = 'status-msg';

    try {
      await testBackendConnection(url);
      statusMsg.textContent = 'Connection successful';
      statusMsg.className = 'status-msg success';
    } catch (e) {
      statusMsg.textContent = `Connection failed: ${e.message}`;
      statusMsg.className = 'status-msg error';
    } finally {
      testBtn.disabled = false;
    }
  });

  saveBtn.addEventListener('click', async () => {
    const url = normalizeBackendUrl(urlInput.value);
    const selectedTheme = themeSelect.value;
    
    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving...';
    
    await chrome.storage.local.set({
      backendUrl: url,
      theme: selectedTheme
    });
    
    setTimeout(() => {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Save Settings';
    }, 500);
  });

  resetBtn.addEventListener('click', () => {
    if (confirm('Are you sure you want to clear all meeting data? This cannot be undone.')) {
      chrome.runtime.sendMessage({ type: 'RESET_MEETING' }, () => {
        alert('Data cleared successfully.');
      });
    }
  });

  closeBtn.addEventListener('click', () => {
    window.close();
  });

  function normalizeBackendUrl(rawUrl) {
    return rawUrl.trim().replace(/\/+$/, '');
  }

  async function testBackendConnection(baseUrl) {
    const paths = ['/health', '/api/v1/health'];
    const errors = [];

    for (const path of paths) {
      try {
        const response = await fetch(`${baseUrl}${path}`, {
          method: 'GET',
          cache: 'no-store',
        });

        if (response.ok) return true;

        errors.push(`${path}: HTTP ${response.status}`);
      } catch (error) {
        errors.push(`${path}: ${error.message}`);
      }
    }

    throw new Error(errors.join(', ') || 'No response from backend');
  }
});
