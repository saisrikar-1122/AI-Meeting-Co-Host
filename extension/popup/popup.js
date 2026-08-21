/**
 * popup.js — Extension popup controller
 * Handles UI rendering, file uploads (directly to backend), and SW communication.
 * All chrome.storage reads happen fresh on each interaction (no globals).
 */

document.addEventListener('DOMContentLoaded', async () => {
  // ── 1. Check backend URL — redirect to setup if not configured ─────────────
  const { backendUrl, theme = 'theme-dark' } = await chrome.storage.local.get(['backendUrl', 'theme']);

  if (!backendUrl) {
    await chrome.tabs.create({ url: chrome.runtime.getURL('setup/setup.html') });
    window.close();
    return;
  }

  // ── 2. Apply theme ─────────────────────────────────────────────────────────
  document.body.className = theme;

  // ── 3. Grab DOM refs ───────────────────────────────────────────────────────
  const $ = (id) => document.getElementById(id);

  const themeToggle    = $('theme-toggle');
  const statusDot      = $('status-dot');
  const statusText     = $('status-text');
  const aiStatusEl     = $('ai-status');
  const questionsCount = $('questions-count');
  const pendingCount   = $('pending-count');
  const docsCount      = $('docs-count');
  const voiceLinesCount = $('voice-lines-count');
  const startBtn       = $('start-btn');
  const stopBtn        = $('stop-btn');
  const docList        = $('doc-list');
  const pendingList    = $('pending-list');
  const activityList   = $('activity-list');
  const uploadArea     = $('upload-area');
  const fileUpload     = $('file-upload');
  const clearDocsBtn   = $('clear-docs-btn');
  const settingsLink   = $('settings-link');
  const uploadProgress = $('upload-progress');

  // ── 4. Theme toggle ────────────────────────────────────────────────────────
  themeToggle.textContent = theme === 'theme-dark' ? '☀️' : '🌙';
  themeToggle.addEventListener('click', async () => {
    const isDark = document.body.classList.contains('theme-dark');
    const newTheme = isDark ? 'theme-light' : 'theme-dark';
    document.body.className = newTheme;
    themeToggle.textContent = isDark ? '🌙' : '☀️';
    await chrome.storage.local.set({ theme: newTheme });
  });

  // ── 5. Render state into UI ────────────────────────────────────────────────
  function renderState(state) {
    if (!state) return;

    // Status dot and controls
    if (state.isActive) {
      statusDot.className = 'dot active';
      statusText.textContent = 'Active · Monitoring Meeting';
      startBtn.style.display = 'none';
      stopBtn.style.display  = 'block';
    } else {
      statusDot.className = 'dot inactive';
      statusText.textContent = state.backendConnected ? 'Ready — Not in a meeting' : 'Backend Disconnected';
      startBtn.style.display = 'block';
      stopBtn.style.display  = 'none';
    }

    // Stats
    aiStatusEl.textContent     = capitalize(state.aiStatus ?? 'idle');
    aiStatusEl.className       = `stat-value ai-status-${state.aiStatus ?? 'idle'}`;
    questionsCount.textContent = state.questionsAnswered ?? 0;
    pendingCount.textContent   = (state.pendingQuestions ?? []).length;
    docsCount.textContent      = (state.documentsUploaded ?? []).length;
    if (voiceLinesCount) voiceLinesCount.textContent = state.voiceTranscriptLines ?? 0;

    // Document list
    const docs = state.documentsUploaded ?? [];
    docList.innerHTML = '';
    if (docs.length === 0) {
      docList.innerHTML = '<li class="empty">No documents uploaded</li>';
    } else {
      docs.forEach((doc, idx) => {
        const li = document.createElement('li');
        li.className = 'doc-item';

        const nameSpan = document.createElement('span');
        nameSpan.className = 'doc-name';
        nameSpan.textContent = `📄 ${doc.name}`;

        const meta = document.createElement('span');
        meta.className = 'doc-chars';
        meta.textContent = doc.charCount ? `${formatNumber(doc.charCount)} chars` : '';

        const delBtn = document.createElement('button');
        delBtn.className = 'doc-delete-btn';
        delBtn.title = 'Remove document';
        delBtn.textContent = '✕';
        delBtn.dataset.docId = doc.id;
        delBtn.addEventListener('click', async (e) => {
          e.stopPropagation();
          delBtn.disabled = true;
          await chrome.runtime.sendMessage({ type: 'REMOVE_DOCUMENT', payload: { id: doc.id } });
          await refreshStatus();
        });

        li.append(nameSpan, meta, delBtn);
        docList.appendChild(li);
      });
    }

    // Pending questions
    const pending = state.pendingQuestions ?? [];
    pendingList.innerHTML = '';
    if (pending.length === 0) {
      pendingList.innerHTML = '<li class="empty">No pending questions</li>';
    } else {
      pending.forEach((q) => {
        const li = document.createElement('li');
        li.className = 'pending-item';
        const asker = document.createElement('span');
        asker.className = 'pending-asker';
        asker.textContent = q.asker;
        const text  = document.createElement('span');
        text.className = 'pending-text';
        text.textContent = q.question;
        li.append(asker, text);
        pendingList.appendChild(li);
      });
    }

    // Recent activity (newest first, max 5)
    const activities = [...(state.recentActivity ?? [])].reverse().slice(0, 5);
    activityList.innerHTML = '';
    if (activities.length === 0) {
      activityList.innerHTML = '<li class="empty">No recent activity</li>';
    } else {
      activities.forEach((act) => {
        const li = document.createElement('li');
        li.className = 'activity-item';
        const time = document.createElement('span');
        time.className = 'activity-time';
        time.textContent = new Date(act.timestamp).toLocaleTimeString();
        const msg = document.createElement('span');
        msg.className = 'activity-msg';
        msg.textContent = act.text;
        li.append(time, msg);
        activityList.appendChild(li);
      });
    }
  }

  // ── 6. Fetch status from service worker ────────────────────────────────────
  async function refreshStatus() {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage({ type: 'GET_STATUS' }, (response) => {
        if (chrome.runtime.lastError) {
          console.warn('SW not reachable:', chrome.runtime.lastError.message);
          resolve(null);
          return;
        }
        renderState(response);
        resolve(response);
      });
    });
  }

  await refreshStatus();

  // ── 7. Live status updates from SW ────────────────────────────────────────
  chrome.runtime.onMessage.addListener((message) => {
    if (message.type === 'STATUS_UPDATE') {
      renderState(message.payload);
    }
  });

  // ── 8. Start / Stop ────────────────────────────────────────────────────────
  startBtn.addEventListener('click', () => {
    setButtonLoading(startBtn, 'Starting…');
    chrome.runtime.sendMessage({ type: 'ASSISTANT_START' }, (res) => {
      resetButton(startBtn, 'Start Assistant');
      if (res?.error) showToast(`Error: ${res.error}`, 'error');
      refreshStatus();
    });
  });

  stopBtn.addEventListener('click', () => {
    setButtonLoading(stopBtn, 'Stopping…');
    chrome.runtime.sendMessage({ type: 'ASSISTANT_STOP' }, () => {
      resetButton(stopBtn, 'Stop Assistant');
      refreshStatus();
    });
  });

  // ── 9. Document upload — uploads DIRECTLY to backend, then notifies SW ─────
  uploadArea.addEventListener('click', () => fileUpload.click());

  uploadArea.addEventListener('dragover', (e) => {
    e.preventDefault();
    uploadArea.classList.add('dragover');
  });
  uploadArea.addEventListener('dragleave', () => uploadArea.classList.remove('dragover'));
  uploadArea.addEventListener('drop', async (e) => {
    e.preventDefault();
    uploadArea.classList.remove('dragover');
    if (e.dataTransfer.files?.length) await handleFileUpload(e.dataTransfer.files);
  });

  fileUpload.addEventListener('change', async (e) => {
    if (e.target.files?.length) {
      await handleFileUpload(e.target.files);
      e.target.value = ''; // Reset input
    }
  });

  async function handleFileUpload(files) {
    const { backendUrl: url } = await chrome.storage.local.get('backendUrl');
    if (!url) { showToast('Backend URL not configured', 'error'); return; }

    setUploading(true);
    const uploaded = [];
    const errors   = [];

    for (const file of Array.from(files)) {
      const formData = new FormData();
      formData.append('file', file);

      try {
        const res = await fetch(`${url.replace(/\/$/, '')}/api/v1/documents/upload`, {
          method: 'POST',
          body: formData,
        });

        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.detail ?? `HTTP ${res.status}`);
        }

        const data = await res.json();
        uploaded.push({ name: file.name, id: data.document_id, charCount: data.char_count });
      } catch (err) {
        console.error('Upload failed for', file.name, err);
        errors.push(file.name);
      }
    }

    // Notify SW of each successful upload
    for (const doc of uploaded) {
      await chrome.runtime.sendMessage({ type: 'DOCUMENT_UPLOADED', payload: doc });
    }

    setUploading(false);

    if (errors.length) {
      showToast(`Failed to upload: ${errors.join(', ')}`, 'error');
    } else {
      showToast(`Uploaded ${uploaded.length} document(s) successfully.`, 'success');
    }

    await refreshStatus();
  }

  // ── 10. Clear documents ────────────────────────────────────────────────────
  clearDocsBtn.addEventListener('click', async () => {
    if (!confirm('Clear all uploaded documents from the AI knowledge base?')) return;
    clearDocsBtn.disabled = true;
    clearDocsBtn.textContent = 'Clearing…';
    await new Promise((resolve) => {
      chrome.runtime.sendMessage({ type: 'CLEAR_DOCUMENTS' }, () => resolve());
    });
    clearDocsBtn.disabled = false;
    clearDocsBtn.textContent = 'Clear All';
    await refreshStatus();
  });

  // ── 11. Settings ───────────────────────────────────────────────────────────
  settingsLink.addEventListener('click', (e) => {
    e.preventDefault();
    chrome.tabs.create({ url: chrome.runtime.getURL('settings/settings.html') });
  });

  // ── Helpers ────────────────────────────────────────────────────────────────

  function setButtonLoading(btn, label) {
    btn.disabled = true;
    btn.textContent = label;
  }

  function resetButton(btn, label) {
    btn.disabled = false;
    btn.textContent = label;
  }

  function setUploading(active) {
    if (uploadProgress) uploadProgress.style.display = active ? 'block' : 'none';
    uploadArea.classList.toggle('uploading', active);
  }

  function capitalize(str) {
    return str ? str.charAt(0).toUpperCase() + str.slice(1) : '';
  }

  function formatNumber(n) {
    return n?.toLocaleString() ?? '0';
  }

  function showToast(message, type = 'info') {
    const existing = document.querySelector('.toast');
    if (existing) existing.remove();

    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.textContent = message;
    document.body.appendChild(toast);

    requestAnimationFrame(() => {
      toast.classList.add('toast-visible');
      setTimeout(() => {
        toast.classList.remove('toast-visible');
        setTimeout(() => toast.remove(), 300);
      }, 3000);
    });
  }
});
