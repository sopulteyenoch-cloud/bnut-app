/* BNUT client for deployment inside /bnut-api/ (all API paths stay same-origin). */
(() => {
  const CHAT_ENDPOINT = 'messages.php';

  const FALLBACK_SLIDES = [
    {
      tag: '🎄 Festive Season Wishes',
      title: 'Merry Christmas & Prosperous New Year, BNUT!',
      text: 'Warm festive greetings to every student, NSS officer, and alumni across Ghana.',
      image: 'uploads/bnut_20261204_215328_7042fb3df7c0.jpg'
    },
    {
      tag: '📢 Latest BNUT News',
      title: 'Chapter Assemblies & NSS Desk Updates',
      text: 'Check the Execs tab for leadership contacts and the Jobs tab for verified placements.',
      image: ''
    }
  ];

  const $ = (s) => document.querySelector(s);
  const esc = (v) => String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
  const endpoint = (name) => new URL(name, document.baseURI).href;
  const chapter = () => $('#campusFilterSelect')?.value || 'ALL';

  const USER_KEY = 'bnutUser';
  let currentPanel = 'homePanel';
  let slideIndex = 0;
  let slideTimer = null;
  let facingMode = 'user';
  let chatTimer = null;
  let postCamStream = null;
  let capturedPostBlob = null;
  let marketCache = [];
  let jobsCache = [];
  let currentAdmin = null;
  window.BNUT_HOME_SLIDES = FALLBACK_SLIDES.slice();

  function getUser() {
    try {
      const saved = JSON.parse(localStorage.getItem(USER_KEY) || 'null');
      if (saved?.full_name) return saved;
    } catch {}
    const legacyName = localStorage.getItem('bnutName');
    return legacyName ? { full_name: legacyName, phone: '', chapter: 'ALL', role: 'Member' } : null;
  }

  function setUser(user) {
    if (user) {
      localStorage.setItem(USER_KEY, JSON.stringify(user));
      localStorage.setItem('bnutName', user.full_name);
    }
    syncAccountUI();
  }

  function syncAccountUI() {
    const user = getUser();
    const topBtn = $('#topAuthBtn');
    const greeting = $('#homeGreeting');
    if (topBtn) topBtn.textContent = user ? `\uD83D\uDC64 ${user.full_name.split(' ')[0]}` : '\uD83D\uDC64 Sign In';
    if (greeting) greeting.textContent = user ? `Welcome, ${user.full_name}` : 'Welcome to BNUT';
  }

  function resolveMediaUrl(url) {
    if (!url) return '';
    try { return new URL(url, document.baseURI).href; } catch { return url; }
  }

  function sanitizeExternalUrl(raw) {
    const val = String(raw || '').trim();
    if (!val) return '';
    try {
      const parsed = new URL(val);
      return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : '';
    } catch { return ''; }
  }

  function formatGhanaPhoneForWA(rawPhone) {
    let digits = String(rawPhone || '').replace(/\D+/g, '');
    if (!digits) return '';
    if (digits.startsWith('0') && digits.length === 10) digits = `233${digits.slice(1)}`;
    else if (digits.length === 9) digits = `233${digits}`;
    return digits;
  }

  function buildWhatsAppLink(phone, text) {
    const waNumber = formatGhanaPhoneForWA(phone);
    if (!waNumber) return '';
    return `https://wa.me/${waNumber}?text=${encodeURIComponent(text)}`;
  }

  function renderHeroSlider() {
    const slides = Array.isArray(window.BNUT_HOME_SLIDES) && window.BNUT_HOME_SLIDES.length
      ? window.BNUT_HOME_SLIDES
      : FALLBACK_SLIDES;
    if (slideIndex >= slides.length) slideIndex = 0;
    const track = $('#heroTrack');
    const dots = $('#heroDots');
    if (!track || !dots) return;

    track.innerHTML = slides.map((s) => {
      const img = s.image ? `<img src="${esc(resolveMediaUrl(s.image))}" alt="${esc(s.title)}">` : '';
      return `
        <article class="hero-slide">
          ${img}
          <div class="hero-caption">
            <span class="hero-tag">${esc(s.tag || 'BNUT News')}</span>
            <h2>${esc(s.title || '')}</h2>
            <p>${esc(s.text || s.body || '')}</p>
          </div>
        </article>
      `;
    }).join('');

    dots.innerHTML = slides.map((_, i) =>
      `<button type="button" class="slider-dot ${i === slideIndex ? 'active' : ''}" data-slide="${i}" aria-label="Slide ${i + 1}"></button>`
    ).join('');
    track.style.transform = `translateX(-${slideIndex * 100}%)`;
  }
  window.renderHeroSlider = renderHeroSlider;

  function goToSlide(idx) {
    const slides = window.BNUT_HOME_SLIDES?.length ? window.BNUT_HOME_SLIDES : FALLBACK_SLIDES;
    slideIndex = (idx + slides.length) % slides.length;
    renderHeroSlider();
  }

  function startSlider() {
    clearInterval(slideTimer);
    renderHeroSlider();
    slideTimer = setInterval(() => goToSlide(slideIndex + 1), 5000);
  }

  async function api(name, options = {}) {
    const response = await fetch(endpoint(name), { credentials: 'same-origin', ...options });
    const text = await response.text();
    let data;
    try { data = JSON.parse(text); } catch {
      throw new Error(`Invalid JSON from ${name} (HTTP ${response.status})`);
    }
    if (!response.ok || data.ok === false) {
      throw new Error(data.error || `Request failed (${response.status})`);
    }
    return data;
  }

  function message(el, text) {
    if (el) el.innerHTML = `<p class="muted" style="padding:16px;text-align:center">${esc(text)}</p>`;
  }

  function openSheet(id) { document.getElementById(id)?.classList.add('open'); }
  function tell(text) { window.alert(text); }

  function stopPostCam() {
    postCamStream?.getTracks().forEach(t => t.stop());
    postCamStream = null;
    const vid = $('#postCamVideo');
    if (vid) { vid.srcObject = null; vid.classList.add('hidden'); }
    $('#btnSnapPostCam')?.classList.add('hidden');
    $('#btnClosePostCam')?.classList.add('hidden');
  }

  function hide(id) {
    if (id === 'postSheet') stopPostCam();
    document.getElementById(id)?.classList.remove('open');
  }

  async function loadSchoolsIntoSelectors() {
    try {
      const data = await api('schools.php');
      const schools = data.schools || [];
      if (!schools.length) return;
      const baseOpts = ['<option value="ALL">ALL — GH Everyone (All Schools)</option>'];
      for (const s of schools) {
        baseOpts.push(`<option value="${esc(s.code)}">${esc(s.code)} — ${esc(s.name)}</option>`);
      }
      const html = baseOpts.join('');
      for (const selId of ['campusFilterSelect', 'authChapter', 'execChapterSelect']) {
        const sel = $(`#${selId}`);
        if (!sel) continue;
        const prev = sel.value || 'ALL';
        sel.innerHTML = html;
        sel.value = prev;
      }
    } catch {}
  }

  async function renderExecutives() {
    const box = $('#execsList');
    if (!box) return;
    try {
      const data = await api(`executives.php?chapter=${encodeURIComponent(chapter())}`);
      const list = data.executives || [];
      if (!list.length) {
        message(box, 'No approved executives listed for this chapter yet.');
        return;
      }
      box.innerHTML = list.map((ex) => {
        const waPhone = ex.whatsapp || ex.phone;
        const wa = buildWhatsAppLink(waPhone, `Hello ${ex.full_name} (${ex.role_title}), reaching out via BNUT.`);
        return `
          <article class="exec-card">
            <strong>${esc(ex.full_name)}</strong>
            <span class="exec-role">${esc(ex.role_title)}</span>
            <span class="muted">Chapter: ${esc(ex.chapter)} · ${esc(ex.phone)}</span>
            ${ex.bio ? `<p class="muted" style="margin:2px 0 0;">${esc(ex.bio)}</p>` : ''}
            <div class="card-actions">
              ${wa ? `<a href="${esc(wa)}" target="_blank" rel="noopener" class="wa-btn">💬 WhatsApp</a>` : ''}
              <a href="tel:${esc(ex.phone)}" class="link-btn">📞 Call</a>
            </div>
          </article>
        `;
      }).join('');
    } catch (e) {
      message(box, e.message);
    }
  }
  window.renderExecutives = renderExecutives;

  function setAdminLoggedInUI(admin) {
    currentAdmin = admin || null;
    const loggedIn = Boolean(currentAdmin?.username);
    $('#superAdminAuthForm')?.classList.toggle('hidden', loggedIn);
    $('#superAdminSessionBar')?.classList.toggle('hidden', !loggedIn);
    $('#superAdminWorkspace')?.classList.toggle('hidden', !loggedIn);
    const label = $('#superAdminSessionLabel');
    if (label) {
      label.textContent = loggedIn ? `Signed in as ${currentAdmin.username} (${currentAdmin.role})` : 'Signed out';
    }
  }

  function renderAdminStats(counts = {}) {
    const grid = $('#adminStatsGrid');
    if (!grid) return;
    const cards = [
      ['Total Members', counts.members ?? 0],
      ['Pending Execs', counts.pending_executives ?? 0],
      ['Approved Execs', counts.approved_executives ?? 0],
      ['Posts', counts.posts ?? 0],
      ['Reels', counts.reels ?? 0],
      ['Market Items', counts.market_items ?? 0],
      ['Jobs / NSS', counts.job_listings ?? 0]
    ];
    grid.innerHTML = cards.map(([label, val]) => `
      <div class="post-card" style="margin-bottom:0;padding:10px;text-align:center;">
        <div style="font-size:1.3rem;font-weight:800;color:#38bdf8;">${esc(val)}</div>
        <div class="muted" style="font-size:0.78rem;">${esc(label)}</div>
      </div>
    `).join('');
  }

  function renderPendingExecutives(rows = []) {
    const box = $('#adminPendingExecsList');
    if (!box) return;
    if (!rows.length) {
      box.innerHTML = '<p class="muted" style="margin:0;">No pending executive applications.</p>';
      return;
    }
    box.innerHTML = rows.map((ex) => `
      <div class="post-card" style="margin-bottom:0;padding:12px;">
        <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;">
          <div>
            <strong>${esc(ex.full_name)}</strong>
            <div class="muted">${esc(ex.role_title)} · ${esc(ex.chapter || 'ALL')}</div>
            <div class="muted">${esc(ex.phone)}${ex.whatsapp ? ` · WA: ${esc(ex.whatsapp)}` : ''}</div>
          </div>
          <div style="display:flex;gap:6px;align-items:center;">
            <button type="button" class="btn btn-emerald" style="width:auto;min-height:38px;padding:0 12px;" data-admin-exec-action="approved" data-exec-id="${esc(ex.id)}">Approve</button>
            <button type="button" class="link-btn" style="min-height:38px;padding:0 12px;" data-admin-exec-action="suspended" data-exec-id="${esc(ex.id)}">Suspend</button>
          </div>
        </div>
        ${ex.bio ? `<p style="margin:8px 0 0;font-size:0.9rem;">${esc(ex.bio)}</p>` : ''}
      </div>
    `).join('');
  }

  function renderRecentMembers(rows = []) {
    const box = $('#adminRecentMembersList');
    if (!box) return;
    if (!rows.length) {
      box.innerHTML = '<p class="muted" style="margin:0;">No members registered yet.</p>';
      return;
    }
    box.innerHTML = rows.map((m) => `
      <div class="post-card" style="margin-bottom:0;padding:10px 12px;">
        <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;">
          <div>
            <strong>${esc(m.full_name)}</strong>
            <div class="muted" style="font-size:0.84rem;">${esc(m.chapter || 'ALL')}${m.phone ? ` · ${esc(m.phone)}` : ' · No phone'}</div>
          </div>
          <span class="muted" style="font-size:0.78rem;">${esc(m.last_seen || '')}</span>
        </div>
      </div>
    `).join('');
  }

  function resetAdminDashboardUI() {
    setAdminLoggedInUI(null);
    if ($('#superAdminPassInput')) $('#superAdminPassInput').value = '';
    if ($('#adminStatsGrid')) $('#adminStatsGrid').innerHTML = '';
    if ($('#adminPendingExecsList')) $('#adminPendingExecsList').innerHTML = '<p class="muted">Sign in to load pending executives.</p>';
    if ($('#adminRecentMembersList')) $('#adminRecentMembersList').innerHTML = '<p class="muted">Sign in to load members.</p>';
  }

  async function checkAdminSession() {
    try {
      const data = await api('admin_auth.php');
      if (data.authenticated && data.admin) { setAdminLoggedInUI(data.admin); return true; }
    } catch {}
    setAdminLoggedInUI(null);
    return false;
  }

  async function loadSuperAdminDashboard() {
    const data = await api('admin.php');
    if (data.admin) setAdminLoggedInUI(data.admin);
    renderAdminStats(data.counts);
    renderPendingExecutives(data.pending_executives);
    renderRecentMembers(data.recent_members || []);
    if (Array.isArray(data.slides) && data.slides.length) {
      window.BNUT_HOME_SLIDES = data.slides
        .filter(s => Number(s.active ?? 1) === 1)
        .map(s => ({ tag: s.tag, title: s.title, text: s.body, image: s.image_url }));
      renderHeroSlider();
    }
  }

  function openAuthSheet() {
    const user = getUser();
    if ($('#authName')) $('#authName').value = user?.full_name || '';
    if ($('#authPhone')) $('#authPhone').value = user?.phone || '';
    if ($('#authChapter')) $('#authChapter').value = user?.chapter || 'ALL';
    openSheet('authSheet');
  }

  function resetPostMediaPreview() {
    capturedPostBlob = null;
    if ($('#postMediaFile')) $('#postMediaFile').value = '';
    if ($('#postMediaUrl')) $('#postMediaUrl').value = '';
    const prev = $('#postMediaPreview');
    if (prev) { prev.src = ''; prev.classList.add('hidden'); }
  }

  function openPostSheet(kind = 'post') {
    const isReel = kind === 'reel';
    resetPostMediaPreview();
    stopPostCam();
    if ($('#postKind')) $('#postKind').value = kind;
    if ($('#postSheetTitle')) $('#postSheetTitle').textContent = isReel ? 'Create Reel' : 'Create Post';
    if ($('#postText')) $('#postText').placeholder = isReel ? 'Add a caption for your reel...' : "What's on your mind? Share with BNUT...";
    $('#postMediaUrl')?.classList.toggle('hidden', !isReel);
    openSheet('postSheet');
  }

  function renderMediaTag(url, alt = 'BNUT media') {
    const resolved = resolveMediaUrl(url);
    if (!resolved) return '';
    if (/\.(mp4|webm|mov|m4v|3gp)(\?|$)/i.test(resolved)) {
      return `<video controls playsinline preload="metadata" style="width:100%;max-height:70vh;border-radius:14px;margin:10px 0"><source src="${esc(resolved)}"></video>`;
    }
    return `<img src="${esc(resolved)}" alt="${esc(alt)}" loading="lazy" style="width:100%;max-height:70vh;object-fit:contain;border-radius:14px;margin:10px 0">`;
  }

  async function loadReels() {
    const box = $('#reelsFeedList');
    if (!box) return;
    try {
      const data = await api(`reels.php?chapter=${encodeURIComponent(chapter())}`);
      const reels = data.reels || [];
      box.innerHTML = reels.length
        ? reels.map(r => `
            <article class="post-card">
              <strong>${esc(r.author_name || 'BNUT Member')}</strong>
              <p class="muted">${esc(r.chapter || 'ALL')}</p>
              ${renderMediaTag(r.media_url || '', 'BNUT reel')}
              <p>${esc(r.caption || '')}</p>
            </article>
          `).join('')
        : '<p class="muted" style="padding:16px;text-align:center">No reels yet.</p>';
    } catch (e) { message(box, e.message); }
  }

  function openMarketItem(index) {
    const item = marketCache[index];
    if (!item) return;
    const imgUrl = resolveMediaUrl(item.image_url || '');
    const mvImg = $('#mvImg');
    if (mvImg) { mvImg.src = imgUrl; mvImg.classList.toggle('hidden', !imgUrl); }
    if ($('#mvTitle')) $('#mvTitle').textContent = item.title || 'Item Details';
    if ($('#mvPrice')) $('#mvPrice').textContent = `GH\u20B5 ${Number(item.price_ghs || 0).toFixed(2)}`;
    if ($('#mvChapter')) $('#mvChapter').textContent = item.chapter || 'ALL';
    if ($('#mvSeller')) $('#mvSeller').textContent = `Seller: ${item.seller_name || 'BNUT Member'}${item.phone ? ` · ${item.phone}` : ''}`;
    if ($('#mvDesc')) $('#mvDesc').textContent = item.description || 'No extra description provided.';
    const waUrl = buildWhatsAppLink(item.phone, `Hello ${item.seller_name || 'Seller'}, I saw "${item.title}" on BNUT Marketplace.`);
    const mvWa = $('#mvWhatsApp');
    if (mvWa) { mvWa.href = waUrl || '#'; mvWa.classList.toggle('hidden', !waUrl); }
    const extUrl = sanitizeExternalUrl(item.link_url || '');
    const mvLink = $('#mvLink');
    if (mvLink) { mvLink.href = extUrl || '#'; mvLink.classList.toggle('hidden', !extUrl); }
    const mvCall = $('#mvCall');
    if (mvCall) { mvCall.href = item.phone ? `tel:${item.phone}` : '#'; mvCall.classList.toggle('hidden', !item.phone); }
    openSheet('marketViewSheet');
  }

  async function loadMarket() {
    const box = $('#marketGridList');
    if (!box) return;
    try {
      const data = await api(`market.php?chapter=${encodeURIComponent(chapter())}`);
      marketCache = data.items || [];
      if (!marketCache.length) { message(box, 'No items listed yet.'); return; }
      box.innerHTML = marketCache.map((item, idx) => {
        const imgUrl = resolveMediaUrl(item.image_url || '');
        const waUrl = buildWhatsAppLink(item.phone, `Hello ${item.seller_name || 'Seller'}, I saw "${item.title}" on BNUT Marketplace.`);
        return `
          <article class="market-item-card" data-market-idx="${idx}">
            <div class="market-thumb">
              ${imgUrl ? `<img src="${esc(imgUrl)}" alt="${esc(item.title)}" loading="lazy">` : '\uD83D\uDECD\uFE0F'}
              <span class="market-price-badge">GH\u20B5 ${Number(item.price_ghs || 0).toFixed(2)}</span>
              <span class="market-chapter-badge">${esc(item.chapter || 'ALL')}</span>
            </div>
            <div class="market-info">
              <div class="market-title">${esc(item.title)}</div>
              <p class="muted" style="font-size:0.82rem">${esc(item.seller_name || 'BNUT Member')}</p>
              ${waUrl ? `<a href="${esc(waUrl)}" target="_blank" rel="noopener" class="wa-btn" data-stop-card="1">\uD83D\uDCAC WhatsApp</a>` : ''}
            </div>
          </article>
        `;
      }).join('');
    } catch (e) { message(box, e.message); }
  }

  function openJobItem(index) {
    const j = jobsCache[index];
    if (!j) return;
    if ($('#jvTitle')) $('#jvTitle').textContent = j.title || 'Job / NSS Details';
    if ($('#jvBadges')) {
      $('#jvBadges').innerHTML = `
        <span class="job-badge">${esc(j.category || 'NSS / Internship')}</span>
        <span class="job-badge">${esc(j.location_info || 'Ghana')}</span>
        <span class="job-badge">${esc(j.chapter || 'ALL')}</span>
      `;
    }
    if ($('#jvPoster')) $('#jvPoster').textContent = `Posted by ${j.posted_by || 'BNUT Member'}${j.phone ? ` · ${j.phone}` : ''}`;
    if ($('#jvDetails')) $('#jvDetails').textContent = j.details || '';
    const waUrl = buildWhatsAppLink(j.phone, `Hello ${j.posted_by || 'Recruiter'}, I saw "${j.title}" on BNUT Jobs/NSS.`);
    const jvWa = $('#jvWhatsApp');
    if (jvWa) { jvWa.href = waUrl || '#'; jvWa.classList.toggle('hidden', !waUrl); }
    const extUrl = sanitizeExternalUrl(j.apply_url || '');
    const jvLink = $('#jvLink');
    if (jvLink) { jvLink.href = extUrl || '#'; jvLink.classList.toggle('hidden', !extUrl); }
    const jvCall = $('#jvCall');
    if (jvCall) { jvCall.href = j.phone ? `tel:${j.phone}` : '#'; jvCall.classList.toggle('hidden', !j.phone); }
    openSheet('jobViewSheet');
  }

  async function loadJobs() {
    const box = $('#jobsFeedList');
    if (!box) return;
    try {
      const data = await api(`jobs.php?chapter=${encodeURIComponent(chapter())}`);
      jobsCache = data.jobs || [];
      if (!jobsCache.length) { message(box, 'No NSS or job listings yet.'); return; }
      box.innerHTML = jobsCache.map((j, idx) => {
        const waUrl = buildWhatsAppLink(j.phone, `Hello ${j.posted_by || 'Recruiter'}, I saw "${j.title}" on BNUT Jobs/NSS.`);
        const extUrl = sanitizeExternalUrl(j.apply_url || '');
        return `
          <article class="job-card" data-job-idx="${idx}">
            <strong>${esc(j.title)}</strong>
            <div class="job-badges">
              <span class="job-badge">${esc(j.category || 'NSS / Internship')}</span>
              <span class="job-badge">${esc(j.location_info || 'Ghana')}</span>
              <span class="job-badge">${esc(j.chapter || 'ALL')}</span>
            </div>
            <p style="white-space:pre-wrap;margin-top:6px">${esc(j.details)}</p>
            <div class="card-actions">
              ${waUrl ? `<a href="${esc(waUrl)}" target="_blank" rel="noopener" class="wa-btn" data-stop-card="1">\uD83D\uDCAC WhatsApp</a>` : ''}
              ${extUrl ? `<a href="${esc(extUrl)}" target="_blank" rel="noopener" class="link-btn" data-stop-card="1">\uD83D\uDD17 Apply Link</a>` : ''}
              <button type="button" class="link-btn" data-job-idx="${idx}">View Details</button>
            </div>
          </article>
        `;
      }).join('');
    } catch (e) { message(box, e.message); }
  }

  async function loadChats() {
    const box = $('#chatScrollBox');
    const groupKey = $('#chatRoomSelect')?.value || 'official_union';
    if (!box) return;
    try {
      const data = await api(`${CHAT_ENDPOINT}?group_key=${encodeURIComponent(groupKey)}`);
      const msgs = data.messages || [];
      box.innerHTML = msgs.length
        ? msgs.map(m => `
            <div class="post-card" style="margin-bottom:0;padding:10px 12px">
              <strong>${esc(m.sender_name || 'BNUT Member')}</strong>
              <span class="muted"> · ${esc(m.chapter || 'ALL')}</span>
              <p style="margin-top:4px;white-space:pre-wrap">${esc(m.message_text)}</p>
            </div>
          `).join('')
        : '<p class="muted" style="padding:12px;text-align:center">No messages in this room yet.</p>';
      box.scrollTop = box.scrollHeight;
    } catch (e) { message(box, e.message); }
  }

  function startChatPolling() {
    clearInterval(chatTimer);
    loadChats();
    chatTimer = setInterval(() => { if (currentPanel === 'chatPanel') loadChats(); }, 5000);
  }

  async function loadLiveConfig() {
    try {
      const data = await api('live_config.php');
      const input = $('#liveRoomUrlInput');
      if (input && data.live_room_url && !input.dataset.dirty) input.value = data.live_room_url;
    } catch {}
  }

  function showPanel(id) {
    currentPanel = id;
    document.querySelectorAll('.panel').forEach(p => p.classList.toggle('active', p.id === id));
    document.querySelectorAll('[data-panel]').forEach(b => b.classList.toggle('active', b.dataset.panel === id));
    if (id === 'execsPanel') renderExecutives();
    if (id === 'reelsPanel') loadReels();
    if (id === 'marketPanel') loadMarket();
    if (id === 'jobsPanel') loadJobs();
    if (id === 'chatPanel') startChatPolling();
    if (id === 'livePanel') loadLiveConfig();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function uploadMedia(fileOrBlob, filename = 'capture.jpg') {
    const form = new FormData();
    form.append('media', fileOrBlob, filename);
    const uploaded = await api('upload.php', { method: 'POST', body: form });
    return uploaded.url || uploaded.path || '';
  }

  function setMarketPreview(file) {
    const preview = $('#marketPhotoPreview');
    if (!preview) return;
    if (!file) { preview.style.display = 'none'; preview.src = ''; return; }
    preview.src = URL.createObjectURL(file);
    preview.style.display = 'block';
  }

  function setSlidePreview(file) {
    const preview = $('#slideImagePreview');
    const clearBtn = $('#btnSlideClearPhoto');
    if (!preview) return;
    if (!file) {
      preview.src = '';
      preview.classList.add('hidden');
      clearBtn?.classList.add('hidden');
      return;
    }
    preview.src = URL.createObjectURL(file);
    preview.classList.remove('hidden');
    clearBtn?.classList.remove('hidden');
  }

  $('#heroPrev')?.addEventListener('click', () => goToSlide(slideIndex - 1));
  $('#heroNext')?.addEventListener('click', () => goToSlide(slideIndex + 1));
  $('#heroDots')?.addEventListener('click', (e) => {
    const dot = e.target instanceof Element ? e.target.closest('[data-slide]') : null;
    if (dot) goToSlide(Number(dot.dataset.slide));
  });

  $('#btnSlideUploadPhoto')?.addEventListener('click', () => $('#slideImageFile')?.click());
  $('#btnSlideClearPhoto')?.addEventListener('click', () => {
    if ($('#slideImageFile')) $('#slideImageFile').value = '';
    setSlidePreview(null);
  });
  $('#slideImageFile')?.addEventListener('change', () => {
    setSlidePreview($('#slideImageFile')?.files?.[0] || null);
  });

  $('#btnMarketUploadPhoto')?.addEventListener('click', () => $('#marketPhotoInput')?.click());
  $('#btnMarketCamPhoto')?.addEventListener('click', () => $('#marketCameraInput')?.click());
  $('#marketPhotoInput')?.addEventListener('change', () => {
    const file = $('#marketPhotoInput')?.files?.[0] || null;
    if (file && $('#marketCameraInput')) $('#marketCameraInput').value = '';
    setMarketPreview(file);
  });
  $('#marketCameraInput')?.addEventListener('change', () => {
    const file = $('#marketCameraInput')?.files?.[0] || null;
    if (file && $('#marketPhotoInput')) $('#marketPhotoInput').value = '';
    setMarketPreview(file);
  });

  $('#btnOpenPostCam')?.addEventListener('click', async () => {
    try {
      stopPostCam();
      postCamStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      const vid = $('#postCamVideo');
      if (vid) { vid.srcObject = postCamStream; vid.classList.remove('hidden'); }
      $('#btnSnapPostCam')?.classList.remove('hidden');
      $('#btnClosePostCam')?.classList.remove('hidden');
    } catch { tell('Could not open camera. Use Upload Photo or Video instead.'); }
  });

  $('#btnSnapPostCam')?.addEventListener('click', () => {
    const vid = $('#postCamVideo');
    if (!vid?.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = vid.videoWidth; canvas.height = vid.videoHeight;
    canvas.getContext('2d').drawImage(vid, 0, 0);
    canvas.toBlob((blob) => {
      if (!blob) return;
      capturedPostBlob = blob;
      const prev = $('#postMediaPreview');
      if (prev) { prev.src = URL.createObjectURL(blob); prev.classList.remove('hidden'); }
      stopPostCam();
    }, 'image/jpeg', 0.88);
  });
  $('#btnClosePostCam')?.addEventListener('click', stopPostCam);
  $('#liveRoomUrlInput')?.addEventListener('input', (e) => { e.currentTarget.dataset.dirty = '1'; });

  document.addEventListener('submit', async (e) => {
    const form = e.target;
    if (!(form instanceof HTMLFormElement)) return;
    e.preventDefault();
    try {
      if (form.id === 'superAdminAuthForm') {
        const username = ($('#superAdminUserInput')?.value || '').trim();
        const password = $('#superAdminPassInput')?.value || '';
        const authData = await api('admin_auth.php', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'login', username, password })
        });
        if ($('#superAdminPassInput')) $('#superAdminPassInput').value = '';
        setAdminLoggedInUI(authData.admin);
        await loadSuperAdminDashboard();
      } else if (form.id === 'adminSchoolForm') {
        await api('schools.php', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            code: ($('#schoolCodeInput')?.value || '').trim().toUpperCase(),
            name: ($('#schoolNameInput')?.value || '').trim(),
            category: ($('#schoolCategoryInput')?.value || 'University').trim(),
            region: ($('#schoolRegionInput')?.value || 'Ghana').trim()
          })
        });
        form.reset();
        if ($('#schoolCategoryInput')) $('#schoolCategoryInput').value = 'University';
        if ($('#schoolRegionInput')) $('#schoolRegionInput').value = 'Ghana';
        await loadSchoolsIntoSelectors();
        tell('School saved.');
      } else if (form.id === 'adminSlideForm') {
        const slideFile = $('#slideImageFile')?.files?.[0];
        let imageUrl = ($('#slideImageInput')?.value || '').trim();
        if (slideFile) {
          imageUrl = await uploadMedia(slideFile, slideFile.name);
        }
        await api('admin.php', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'add_slide',
            tag: ($('#slideTagInput')?.value || '🎄 Festive Wishes').trim(),
            title: ($('#slideTitleInput')?.value || '').trim(),
            image_url: imageUrl,
            body: ($('#slideBodyInput')?.value || '').trim(),
            sort_order: Number($('#slideOrderInput')?.value || 0)
          })
        });
        form.reset();
        setSlidePreview(null);
        if ($('#slideTagInput')) $('#slideTagInput').value = '🎄 Festive Wishes';
        if ($('#slideOrderInput')) $('#slideOrderInput').value = '0';
        await loadSuperAdminDashboard();
        tell('Home slide published.');
      } else if (form.id === 'execApplyForm') {
        await api('executives.php', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            full_name: ($('#execNameInput')?.value || '').trim(),
            role_title: ($('#execRoleInput')?.value || '').trim(),
            chapter: ($('#execChapterSelect')?.value || 'ALL').trim().toUpperCase(),
            phone: ($('#execPhoneInput')?.value || '').trim(),
            whatsapp: ($('#execWaInput')?.value || '').trim(),
            email: ($('#execEmailInput')?.value || '').trim(),
            bio: ($('#execBioInput')?.value || '').trim()
          })
        });
        form.reset();
        hide('execApplySheet');
        tell('Application submitted. A Super Admin will review and approve your profile.');
      } else if (form.id === 'authForm') {
        const selectedChapter = $('#authChapter')?.value.trim() || 'ALL';
        const data = await api('auth.php', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            full_name: $('#authName')?.value.trim() || '',
            phone: $('#authPhone')?.value.trim() || '',
            chapter: selectedChapter
          })
        });
        setUser(data.user || { full_name: $('#authName')?.value.trim() || 'BNUT Member', phone: $('#authPhone')?.value.trim() || '', chapter: selectedChapter, role: 'Member' });
        if ($('#campusFilterSelect')) $('#campusFilterSelect').value = selectedChapter;
        hide('authSheet');
      } else if (form.id === 'postForm') {
        const kind = $('#postKind')?.value || 'post';
        const text = $('#postText')?.value.trim() || '';
        const file = $('#postMediaFile')?.files?.[0];
        let mediaUrl = $('#postMediaUrl')?.value?.trim() || '';
        if (capturedPostBlob) mediaUrl = await uploadMedia(capturedPostBlob, `post_${Date.now()}.jpg`);
        else if (file) mediaUrl = await uploadMedia(file, file.name);
        await api(kind === 'reel' ? 'reels.php' : 'posts.php', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(kind === 'reel'
            ? { author_name: getUser()?.full_name || 'BNUT Member', chapter: chapter(), caption: text || 'BNUT Reel', media_url: mediaUrl }
            : { author_name: getUser()?.full_name || 'BNUT Member', chapter: chapter(), content: text, media_url: mediaUrl })
        });
        form.reset();
        resetPostMediaPreview();
        hide('postSheet');
        showPanel(kind === 'reel' ? 'reelsPanel' : 'homePanel');
      } else if (form.id === 'marketForm') {
        const user = getUser();
        const photoFile = $('#marketPhotoInput')?.files?.[0] || $('#marketCameraInput')?.files?.[0];
        let imageUrl = $('#marketPhotoUrl')?.value?.trim() || '';
        if (photoFile) imageUrl = await uploadMedia(photoFile, photoFile.name);
        await api('market.php', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            seller_name: user?.full_name || 'BNUT Member',
            phone: $('#marketPhone')?.value.trim() || user?.phone || '',
            link_url: sanitizeExternalUrl($('#marketLinkUrl')?.value || ''),
            chapter: chapter(),
            title: $('#marketTitle')?.value.trim() || '',
            price_ghs: Number($('#marketPrice')?.value || 0),
            description: $('#marketDesc')?.value.trim() || '',
            image_url: imageUrl
          })
        });
        form.reset();
        setMarketPreview(null);
        hide('marketSheet');
        showPanel('marketPanel');
      } else if (form.id === 'jobForm') {
        const user = getUser();
        await api('jobs.php', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            posted_by: user?.full_name || 'BNUT Member',
            chapter: chapter(),
            title: $('#jobTitle')?.value.trim() || '',
            category: $('#jobCategory')?.value.trim() || 'NSS / Internship',
            location_info: $('#jobLocation')?.value.trim() || 'Ghana',
            phone: $('#jobPhone')?.value.trim() || user?.phone || '',
            apply_url: sanitizeExternalUrl($('#jobApplyUrl')?.value || ''),
            details: $('#jobDetails')?.value.trim() || ''
          })
        });
        form.reset();
        hide('jobSheet');
        showPanel('jobsPanel');
      }
    } catch (err) { tell(err.message); }
  });

  document.addEventListener('click', async (e) => {
    const target = e.target instanceof Element ? e.target : null;
    if (!target || target.closest('[data-stop-card]')) return;

    const execBtn = target.closest('[data-admin-exec-action]');
    if (execBtn) {
      try {
        await api('admin.php', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'set_exec_status', id: Number(execBtn.dataset.execId || 0), status: execBtn.dataset.adminExecAction })
        });
        await loadSuperAdminDashboard();
        await renderExecutives();
      } catch (err) { tell(err.message); }
      return;
    }

    if (target.id === 'superAdminLogoutBtn') {
      try {
        await api('admin_auth.php', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'logout' })
        });
      } catch {}
      resetAdminDashboardUI();
      return;
    }
    if (target.id === 'refreshAdminBtn') {
      try { await loadSuperAdminDashboard(); } catch (err) { tell(err.message); }
      return;
    }

    const jobCard = target.closest('[data-job-idx]');
    if (jobCard) { openJobItem(Number(jobCard.dataset.jobIdx)); return; }
    const marketCard = target.closest('[data-market-idx]');
    if (marketCard) { openMarketItem(Number(marketCard.dataset.marketIdx)); return; }
    const nav = target.closest('[data-panel]');
    if (nav) { showPanel(nav.dataset.panel); return; }
    const close = target.closest('[data-close]');
    if (close) { hide(close.dataset.close); return; }

    const b = target.closest('[data-action]');
    if (!b) return;
    const a = b.dataset.action;

    if (a === 'open-super-admin') {
      openSheet('superAdminSheet');
      if (await checkAdminSession()) {
        try { await loadSuperAdminDashboard(); } catch (err) { tell(err.message); }
      }
      return;
    }
    if (a === 'open-exec-apply') { await loadSchoolsIntoSelectors(); openSheet('execApplySheet'); return; }
    if (a === 'open-create') { openSheet('createMenuSheet'); return; }
    if (a === 'install') { openSheet('installSheet'); return; }
    if (a === 'open-login') { openAuthSheet(); return; }
    if (a === 'menu-reel' || a === 'open-reel') { hide('createMenuSheet'); openPostSheet('reel'); return; }
    if (a === 'menu-post' || a === 'open-post') { hide('createMenuSheet'); openPostSheet('post'); return; }
    if (a === 'menu-sell' || a === 'open-sell') { hide('createMenuSheet'); openSheet('marketSheet'); return; }
    if (a === 'menu-job' || a === 'open-job') { hide('createMenuSheet'); openSheet('jobSheet'); return; }

    if (a === 'live-start') {
      facingMode = 'user';
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facingMode } }, audio: true });
        const v = $('#liveCamEl');
        if (v) v.srcObject = stream;
        $('#livePlaceholderBox')?.classList.add('hidden');
      } catch { tell('Camera permission is required over HTTPS.'); }
      return;
    }
    if (a === 'live-stop') {
      const v = $('#liveCamEl');
      v?.srcObject?.getTracks().forEach(t => t.stop());
      if (v) v.srcObject = null;
      $('#livePlaceholderBox')?.classList.remove('hidden');
      return;
    }
    if (a === 'live-flip') {
      facingMode = facingMode === 'user' ? 'environment' : 'user';
      const v = $('#liveCamEl');
      v?.srcObject?.getTracks().forEach(t => t.stop());
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facingMode } }, audio: true });
        if (v) v.srcObject = stream;
      } catch {}
      return;
    }
    if (a === 'live-mute') {
      const v = $('#liveCamEl');
      v?.srcObject?.getAudioTracks().forEach(t => { t.enabled = !t.enabled; });
      return;
    }
    if (a === 'live-mode-meeting' || a === 'live-mode-personal') {
      const label = $('#hudModeLabel');
      if (label) label.textContent = a === 'live-mode-meeting' ? 'LIVE • MEETINGS LIVE' : 'LIVE • PERSONAL';
      return;
    }
    if (a === 'live-announce') {
      const title = $('#liveTitleInput')?.value.trim() || 'BNUT LIVE';
      try {
        await api('posts.php', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ author_name: getUser()?.full_name || 'BNUT Member', chapter: chapter(), content: `LIVE NOW: ${title}`, media_url: '' })
        });
        tell('Live announcement posted.');
      } catch (err) { tell(err.message); }
      return;
    }
    if (a === 'live-room-join') {
      const raw = ($('#liveRoomUrlInput')?.value || '').trim();
      const box = $('#liveRoomBox');
      if (!raw || !box) return;
      if (/tiktok\.com/i.test(raw)) {
        box.innerHTML = `<div style="padding:24px;text-align:center;"><a href="${esc(raw)}" target="_blank" rel="noopener" class="btn btn-tt" style="width:auto;padding:0 22px;text-decoration:none;">Open TikTok Live</a></div>`;
        return;
      }
      const src = sanitizeExternalUrl(raw);
      if (!src) return;
      box.innerHTML = `<iframe src="${esc(src)}" style="width:100%;height:100%;border:0;" allow="camera; microphone; fullscreen; autoplay; encrypted-media" allowfullscreen></iframe>`;
      return;
    }
    if (a === 'live-room-external') {
      const raw = sanitizeExternalUrl($('#liveRoomUrlInput')?.value || '');
      if (raw) window.open(raw, '_blank', 'noopener');
      return;
    }
    if (a === 'live-room-leave') {
      const box = $('#liveRoomBox');
      if (box) box.innerHTML = '';
      return;
    }
    if (a === 'save-live-url') {
      try {
        const res = await api('live_config.php', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ live_room_url: ($('#liveRoomUrlInput')?.value || '').trim(), admin_key: ($('#adminKeyInput')?.value || '').trim() })
        });
        if ($('#liveRoomUrlInput')) delete $('#liveRoomUrlInput').dataset.dirty;
        tell(res.live_room_url ? 'Default live URL saved.' : 'Default live URL cleared.');
      } catch (err) { tell(err.message); }
      return;
    }
    if (a === 'send-chat') {
      const input = $('#chatInput');
      const text = input?.value.trim() || '';
      if (!text) return;
      try {
        await api(CHAT_ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            group_key: $('#chatRoomSelect')?.value || 'official_union',
            sender_name: getUser()?.full_name || 'BNUT Member',
            chapter: chapter(),
            message_text: text
          })
        });
        input.value = '';
        await loadChats();
      } catch (err) { tell(err.message); }
    }
  });

  $('#campusFilterSelect')?.addEventListener('change', () => {
    if (currentPanel === 'execsPanel') renderExecutives();
    if (currentPanel === 'reelsPanel') loadReels();
    if (currentPanel === 'marketPanel') loadMarket();
    if (currentPanel === 'jobsPanel') loadJobs();
  });
  $('#chatRoomSelect')?.addEventListener('change', loadChats);

  async function boot() {
    syncAccountUI();
    startSlider();
    await loadSchoolsIntoSelectors();
    loadLiveConfig();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();