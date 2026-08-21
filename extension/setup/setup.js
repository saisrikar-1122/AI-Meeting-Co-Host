document.addEventListener('DOMContentLoaded', () => {
  const step1 = document.getElementById('step-1');
  const step2 = document.getElementById('step-2');
  const step3 = document.getElementById('step-3');
  
  const btnNext1 = document.getElementById('btn-next-1');
  const btnBack2 = document.getElementById('btn-back-2');
  const btnTest = document.getElementById('btn-test');
  const btnFinish = document.getElementById('btn-finish');
  
  const urlInput = document.getElementById('backend-url');
  const statusMsg = document.getElementById('connection-status');
  const indicators = document.querySelectorAll('.indicator');

  function showStep(stepNum) {
    step1.classList.remove('active');
    step2.classList.remove('active');
    step3.classList.remove('active');
    
    indicators.forEach((ind, i) => {
      ind.classList.toggle('active', i === stepNum - 1);
    });

    if (stepNum === 1) step1.classList.add('active');
    if (stepNum === 2) step2.classList.add('active');
    if (stepNum === 3) step3.classList.add('active');
  }

  btnNext1.addEventListener('click', () => showStep(2));
  btnBack2.addEventListener('click', () => showStep(1));

  btnTest.addEventListener('click', async () => {
    const url = normalizeBackendUrl(urlInput.value);
    if (!url) {
      statusMsg.textContent = 'Please enter a URL';
      statusMsg.className = 'status-msg error';
      return;
    }

    try {
      new URL(url);
    } catch {
      statusMsg.textContent = 'Invalid URL format';
      statusMsg.className = 'status-msg error';
      return;
    }

    btnTest.disabled = true;
    btnTest.textContent = 'Testing...';
    statusMsg.textContent = '';

    try {
      await testBackendConnection(url);
      
      statusMsg.textContent = 'Connection successful!';
      statusMsg.className = 'status-msg success';
      
      await chrome.storage.local.set({ backendUrl: url, setupComplete: true });
      
      setTimeout(() => {
        showStep(3);
      }, 1000);
    } catch (err) {
      statusMsg.textContent = `Connection failed: ${err.message}`;
      statusMsg.className = 'status-msg error';
    } finally {
      btnTest.disabled = false;
      btnTest.textContent = 'Test Connection';
    }
  });

  btnFinish.addEventListener('click', () => {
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
