(function () {
  const sb = (window.GameIDApi && window.GameIDApi.supabase)
    || (window.GameIDApi && window.GameIDApi.client)
    || (window.supabase && typeof SUPABASE_URL !== 'undefined' && typeof SUPABASE_ANON_KEY !== 'undefined'
      ? window.supabase.createClient(SUPABASE_URL.trim(), SUPABASE_ANON_KEY.trim())
      : null);

  // 1. Pastikan tema selalu terang
  document.documentElement.removeAttribute('data-theme');
  try {
    localStorage.removeItem('gameid_theme');
  } catch (e) {}

  // 2. Helper UI & Proteksi Admin
  function formatRupiah(num) {
    return 'Rp ' + Number(num || 0).toLocaleString('id-ID');
  }

  function makeSlug(text) {
    return String(text || '')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  function formatDateTimeWIB(isoStr) {
    if (!isoStr) return 'Belum diatur';
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return 'Belum diatur';
    return d.toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    }) + ' WIB';
  }

  function toLocalInputDateTime(isoStr) {
    if (!isoStr) return '';
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return '';
    const pad = n => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
      + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  function showStatus(type, icon, msg) {
    const banner = document.getElementById('status-banner');
    const statusIcon = document.getElementById('status-icon');
    const statusText = document.getElementById('status-text');
    if (!banner) return;
    banner.className = 'status-banner show ' + type;
    statusIcon.textContent = icon;
    statusText.textContent = msg;
    setTimeout(function () {
      banner.classList.remove('show');
    }, 4000);
  }

  async function guardAdmin() {
    if (!sb) {
      window.location.href = 'login.html';
      return null;
    }
    const { data, error } = await sb.auth.getUser();
    if (error || !data || !data.user) {
      window.location.href = 'login.html';
      return null;
    }
    let isAdmin = data.user.user_metadata && data.user.user_metadata.role === 'admin';
    if (!isAdmin) {
      const { data: prof } = await sb.from('profiles').select('role').eq('id', data.user.id).single();
      isAdmin = prof && prof.role === 'admin';
    }
    if (!isAdmin) {
      await sb.auth.signOut();
      window.location.href = 'login.html';
      return null;
    }
    return data.user;
  }

  const logoutBtn = document.getElementById('btn-logout');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', async function () {
      if (sb) await sb.auth.signOut();
      window.location.href = 'login.html';
    });
  }

  function compressImageToDataUrl(file, maxSide) {
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onload = function (e) {
        const img = new Image();
        img.onload = function () {
          let w = img.width, h = img.height;
          if (w > maxSide || h > maxSide) {
            if (w > h) { h = Math.round((h * maxSide) / w); w = maxSide; }
            else { w = Math.round((w * maxSide) / h); h = maxSide; }
          }
          const canvas = document.createElement('canvas');
          canvas.width = w; canvas.height = h;
          canvas.getContext('2d').drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/webp', 0.84));
        };
        img.onerror = reject;
        img.src = e.target.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  async function uploadImageToStorage(file, prefix, maxSide) {
    const ext = (file.name.split('.').pop() || 'webp').toLowerCase();
    const filePath = prefix + '-' + Date.now() + '.' + ext;

    for (const bucketName of ['promo-banners', 'banners', 'game-posters']) {
      const { error: uploadErr } = await sb.storage
        .from(bucketName)
        .upload(filePath, file, { upsert: true });

      if (!uploadErr) {
        const { data: pub } = sb.storage.from(bucketName).getPublicUrl(filePath);
        if (pub && pub.publicUrl) return pub.publicUrl;
      }
    }
    return await compressImageToDataUrl(file, maxSide || 960);
  }

  // =========================================================
  // 3. DETEKSI TABEL PROMO DI SUPABASE & PEMISAHAN DATA
  // =========================================================
  let promoTableName = 'banners';
  let heroBannersList = [];
  let thematicPromosList = [];

  async function fetchPromoRecords() {
    for (const candidate of ['banners', 'promos', 'promo_banners']) {
      const { data, error } = await sb
        .from(candidate)
        .select('*')
        .order('created_at', { ascending: false });

      if (!error) {
        promoTableName = candidate;
        return { rows: data || [], error: null };
      }
    }
    const fallback = await sb.from('banners').select('*');
    return { rows: fallback.data || [], error: fallback.error };
  }

  function isThematicRecord(row) {
    const sec = String(row.section || row.type || row.promo_type || '').toLowerCase();
    if (sec === 'thematic' || sec === 'tematik' || sec === 'countdown') return true;
    if (sec === 'hero' || sec === 'main' || sec === 'utama') return false;
    // Jika kolom section belum ada di DB, bedakan otomatis dari adanya waktu promo habis (ends_at / expires_at)
    return Boolean(row.ends_at || row.expires_at || row.end_date);
  }

  async function loadAllPromos() {
    const { rows, error } = await fetchPromoRecords();
    if (error) {
      heroBannersList = [];
      thematicPromosList = [];
      renderHeroBanners();
      renderThematicPromos();
      return;
    }

    heroBannersList = rows.filter(r => !isThematicRecord(r));
    thematicPromosList = rows.filter(r => isThematicRecord(r));

    renderHeroBanners();
    renderThematicPromos();
  }

  // =========================================================
  // BAGIAN A: BANNER PROMO UTAMA (HERO SLIDER ATAS)
  // =========================================================
  function renderHeroBanners() {
    const container = document.getElementById('hero-banner-list');
    if (heroBannersList.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <span class="material-symbols-outlined empty-icon" aria-hidden="true">panorama</span>
          <p class="body-md">Belum ada banner promo utama. Klik "Tambah Banner" untuk mengunggah spanduk beranda.</p>
        </div>
      `;
      return;
    }

    container.innerHTML = heroBannersList.map(function (b) {
      const imgUrl = b.image_url || b.banner_url || '';
      const badgeText = b.badge_text || b.theme_label || 'Promo Top Up';
      const ctaText = b.cta_text || 'Top Up Sekarang';
      const isActive = b.is_active !== false;

      const coverHtml = imgUrl
        ? `<img src="${imgUrl}" alt="${b.title || 'Banner Utama'}">`
        : `<span class="banner-empty-tag"><span class="material-symbols-outlined icon-sm">image</span> Banner Kosong</span>`;

      return `
        <article class="banner-item">
          <div class="banner-cover">
            ${coverHtml}
            <span class="theme-chip">${badgeText}</span>
          </div>
          <div class="banner-body">
            <div class="banner-meta">
              <span class="item-title">${b.title || 'Banner Promo Utama'}</span>
              <span class="body-sm">Tombol: <strong>${ctaText}</strong> • ${b.target_url || 'Semua Game'}</span>
            </div>
            <div class="banner-footer-actions">
              <span class="stock-badge ${isActive ? 'active' : 'inactive'}">${isActive ? 'Tayang' : 'Nonaktif'}</span>
              <div class="item-actions">
                <button type="button" class="btn-edit-banner-theme" data-edit-hero="${b.id}">
                  <span class="material-symbols-outlined icon-sm">edit</span>
                  <span>Edit Banner</span>
                </button>
                <button type="button" class="mini-btn" data-toggle-promo="${b.id}" title="Aktif / Nonaktifkan">
                  <span class="material-symbols-outlined icon-sm">${isActive ? 'visibility' : 'visibility_off'}</span>
                </button>
                <button type="button" class="mini-btn danger" data-delete-promo="${b.id}" title="Hapus Banner">
                  <span class="material-symbols-outlined icon-sm">delete</span>
                </button>
              </div>
            </div>
          </div>
        </article>
      `;
    }).join('');
  }

  // Modal & Upload Handler untuk Banner Utama
  let heroMode = 'upload';
  let selectedHeroFile = null;
  let existingHeroUrl = '';

  const heroModal = document.getElementById('hero-modal');
  const heroForm = document.getElementById('hero-form');
  const heroFileInput = document.getElementById('hero-banner-file');
  const heroUrlInput = document.getElementById('hero-banner-url-input');
  const heroUploadLabel = document.getElementById('hero-upload-label');
  const heroPreviewBox = document.getElementById('hero-preview-box');
  const heroPreviewImg = document.getElementById('hero-preview-img');

  function setHeroPreview(src) {
    if (src) {
      heroPreviewImg.src = src;
      heroPreviewBox.classList.remove('hidden');
    } else {
      heroPreviewImg.src = '';
      heroPreviewBox.classList.add('hidden');
    }
  }

  function switchHeroMode(mode) {
    heroMode = mode;
    document.querySelectorAll('[data-hero-mode]').forEach(tab => {
      tab.classList.toggle('active', tab.getAttribute('data-hero-mode') === mode);
    });
    document.getElementById('hero-upload-panel').classList.toggle('hidden', mode !== 'upload');
    document.getElementById('hero-url-panel').classList.toggle('hidden', mode !== 'url');
  }

  document.querySelectorAll('[data-hero-mode]').forEach(tab => {
    tab.addEventListener('click', () => switchHeroMode(tab.getAttribute('data-hero-mode')));
  });

  heroFileInput.addEventListener('change', function () {
    const file = heroFileInput.files && heroFileInput.files[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      showStatus('error', 'error', 'Ukuran banner maksimal 5 MB.');
      heroFileInput.value = '';
      return;
    }
    selectedHeroFile = file;
    heroUploadLabel.textContent = file.name;
    const reader = new FileReader();
    reader.onload = ev => setHeroPreview(ev.target.result);
    reader.readAsDataURL(file);
  });

  heroUrlInput.addEventListener('input', function () {
    selectedHeroFile = null;
    existingHeroUrl = heroUrlInput.value.trim();
    setHeroPreview(existingHeroUrl);
  });

  document.getElementById('clear-hero-btn').addEventListener('click', function () {
    selectedHeroFile = null;
    existingHeroUrl = '';
    heroFileInput.value = '';
    heroUrlInput.value = '';
    heroUploadLabel.textContent = 'Klik untuk upload gambar banner (JPG / PNG / WEBP)';
    setHeroPreview('');
  });

  function openHeroModal(item) {
    heroForm.reset();
    selectedHeroFile = null;
    heroUploadLabel.textContent = 'Klik untuk upload gambar banner (JPG / PNG / WEBP)';
    switchHeroMode('upload');

    if (item) {
      document.getElementById('hero-modal-title').textContent = 'Edit Banner Promo Utama';
      document.getElementById('edit-hero-id').value = item.id;
      document.getElementById('hero-badge-input').value = item.badge_text || item.theme_label || '';
      document.getElementById('hero-cta-input').value = item.cta_text || '';
      document.getElementById('hero-title-input').value = item.title || '';
      document.getElementById('hero-link-input').value = item.target_url || '';
      document.getElementById('hero-active-checkbox').checked = item.is_active !== false;
      existingHeroUrl = item.image_url || item.banner_url || '';
      heroUrlInput.value = existingHeroUrl;
      setHeroPreview(existingHeroUrl);
    } else {
      document.getElementById('hero-modal-title').textContent = 'Tambah Banner Promo Utama';
      document.getElementById('edit-hero-id').value = '';
      document.getElementById('hero-active-checkbox').checked = true;
      existingHeroUrl = '';
      setHeroPreview('');
    }
    heroModal.classList.add('open');
  }

  document.getElementById('open-hero-modal-btn').addEventListener('click', () => openHeroModal(null));
  document.getElementById('inline-add-hero-btn').addEventListener('click', () => openHeroModal(null));
  document.getElementById('close-hero-modal').addEventListener('click', () => heroModal.classList.remove('open'));

  heroForm.addEventListener('submit', async function (e) {
    e.preventDefault();
    const editId = document.getElementById('edit-hero-id').value;
    const titleVal = document.getElementById('hero-title-input').value.trim();
    const badgeVal = document.getElementById('hero-badge-input').value.trim() || 'Promo Top Up';
    const ctaVal = document.getElementById('hero-cta-input').value.trim() || 'Top Up Sekarang';
    const linkVal = document.getElementById('hero-link-input').value.trim();
    const isActive = document.getElementById('hero-active-checkbox').checked;

    let finalImg = existingHeroUrl || null;
    if (heroMode === 'url') {
      finalImg = heroUrlInput.value.trim() || null;
    } else if (selectedHeroFile) {
      finalImg = await uploadImageToStorage(selectedHeroFile, 'hero-' + makeSlug(titleVal), 960);
    }

    const payload = {
      section: 'hero',
      title: titleVal,
      theme_label: badgeVal,
      cta_text: ctaVal,
      image_url: finalImg,
      target_url: linkVal || null,
      ends_at: null,
      is_active: isActive
    };

    const ok = await savePromoRecord(editId, payload, {
      title: titleVal,
      badge_text: badgeVal,
      banner_url: finalImg,
      target_url: linkVal || null,
      is_active: isActive
    });

    if (ok) {
      heroModal.classList.remove('open');
      showStatus('success', 'check_circle', 'Banner promo utama berhasil disimpan.');
      await loadAllPromos();
    }
  });

  // =========================================================
  // BAGIAN B: PROMO TEMATIK & WAKTU PROMO HABIS (COUNTDOWN)
  // =========================================================
  function renderThematicPromos() {
    const container = document.getElementById('thematic-list');
    if (thematicPromosList.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <span class="material-symbols-outlined empty-icon" aria-hidden="true">timer</span>
          <p class="body-md">Belum ada event promo tematik. Klik "Atur Promo Tematik" untuk membuat banner &amp; countdown waktu habis.</p>
        </div>
      `;
      return;
    }

    const nowMs = Date.now();
    container.innerHTML = thematicPromosList.map(function (t) {
      const imgUrl = t.image_url || t.banner_url || '';
      const badgeText = t.theme_label || t.badge_text || 'Promo Tematik';
      const endIso = t.ends_at || t.expires_at || t.end_date || null;
      const isExpired = endIso ? new Date(endIso).getTime() <= nowMs : false;
      const isActive = t.is_active !== false;

      const coverHtml = imgUrl
        ? `<img src="${imgUrl}" alt="${t.title || 'Promo Tematik'}">`
        : `<span class="banner-empty-tag"><span class="material-symbols-outlined icon-sm">wallpaper</span> Latar Biru Default Tema</span>`;

      const expiryText = endIso
        ? (isExpired ? 'Promo Habis: ' : 'Berakhir: ') + formatDateTimeWIB(endIso)
        : 'Waktu habis belum diatur';

      return `
        <article class="banner-item">
          <div class="banner-cover">
            ${coverHtml}
            <span class="theme-chip">${badgeText}</span>
            <span class="countdown-pill-overlay tabular-nums">${isExpired ? '00:00:00 (Habis)' : formatDateTimeWIB(endIso)}</span>
          </div>
          <div class="banner-body">
            <div class="banner-meta">
              <span class="item-title">${t.title || 'Promo Tematik'}</span>
              <span class="body-sm">${t.description || t.subtitle || 'Blok promo tematik dengan hitung mundur di halaman depan.'}</span>
              <span class="expiry-badge ${isExpired ? 'expired' : ''} tabular-nums">${expiryText}</span>
            </div>
            <div class="banner-footer-actions">
              <span class="stock-badge ${isActive && !isExpired ? 'active' : 'inactive'}">
                ${!isActive ? 'Nonaktif' : (isExpired ? 'Waktu Habis' : 'Aktif Berjalan')}
              </span>
              <div class="item-actions">
                <button type="button" class="btn-edit-banner-theme" data-edit-thematic="${t.id}">
                  <span class="material-symbols-outlined icon-sm">edit</span>
                  <span>Edit Promo</span>
                </button>
                <button type="button" class="mini-btn" data-toggle-promo="${t.id}" title="Aktif / Nonaktifkan">
                  <span class="material-symbols-outlined icon-sm">${isActive ? 'visibility' : 'visibility_off'}</span>
                </button>
                <button type="button" class="mini-btn danger" data-delete-promo="${t.id}" title="Hapus Promo Tematik">
                  <span class="material-symbols-outlined icon-sm">delete</span>
                </button>
              </div>
            </div>
          </div>
        </article>
      `;
    }).join('');
  }

  let thematicMode = 'upload';
  let selectedThematicFile = null;
  let existingThematicUrl = '';

  const thematicModal = document.getElementById('thematic-modal');
  const thematicForm = document.getElementById('thematic-form');
  const thematicFileInput = document.getElementById('thematic-banner-file');
  const thematicUrlInput = document.getElementById('thematic-banner-url-input');
  const thematicUploadLabel = document.getElementById('thematic-upload-label');
  const thematicPreviewBox = document.getElementById('thematic-preview-box');
  const thematicPreviewImg = document.getElementById('thematic-preview-img');

  function setThematicPreview(src) {
    if (src) {
      thematicPreviewImg.src = src;
      thematicPreviewBox.classList.remove('hidden');
    } else {
      thematicPreviewImg.src = '';
      thematicPreviewBox.classList.add('hidden');
    }
  }

  function switchThematicMode(mode) {
    thematicMode = mode;
    document.querySelectorAll('[data-thematic-mode]').forEach(tab => {
      tab.classList.toggle('active', tab.getAttribute('data-thematic-mode') === mode);
    });
    document.getElementById('thematic-upload-panel').classList.toggle('hidden', mode !== 'upload');
    document.getElementById('thematic-url-panel').classList.toggle('hidden', mode !== 'url');
  }

  document.querySelectorAll('[data-thematic-mode]').forEach(tab => {
    tab.addEventListener('click', () => switchThematicMode(tab.getAttribute('data-thematic-mode')));
  });

  document.querySelectorAll('[data-theme-val]').forEach(chip => {
    chip.addEventListener('click', () => {
      document.getElementById('thematic-badge-input').value = chip.getAttribute('data-theme-val');
    });
  });

  document.querySelectorAll('[data-duration-hours]').forEach(chip => {
    chip.addEventListener('click', () => {
      const hrs = Number(chip.getAttribute('data-duration-hours'));
      const target = new Date(Date.now() + hrs * 3600 * 1000);
      document.getElementById('thematic-expires-input').value = toLocalInputDateTime(target.toISOString());
    });
  });

  thematicFileInput.addEventListener('change', function () {
    const file = thematicFileInput.files && thematicFileInput.files[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      showStatus('error', 'error', 'Ukuran gambar maksimal 5 MB.');
      thematicFileInput.value = '';
      return;
    }
    selectedThematicFile = file;
    thematicUploadLabel.textContent = file.name;
    const reader = new FileReader();
    reader.onload = ev => setThematicPreview(ev.target.result);
    reader.readAsDataURL(file);
  });

  thematicUrlInput.addEventListener('input', function () {
    selectedThematicFile = null;
    existingThematicUrl = thematicUrlInput.value.trim();
    setThematicPreview(existingThematicUrl);
  });

  document.getElementById('clear-thematic-btn').addEventListener('click', function () {
    selectedThematicFile = null;
    existingThematicUrl = '';
    thematicFileInput.value = '';
    thematicUrlInput.value = '';
    thematicUploadLabel.textContent = 'Upload gambar latar promo tematik (Opsional)';
    setThematicPreview('');
  });

  function openThematicModal(item) {
    thematicForm.reset();
    selectedThematicFile = null;
    thematicUploadLabel.textContent = 'Upload gambar latar promo tematik (Opsional)';
    switchThematicMode('upload');

    if (item) {
      document.getElementById('thematic-modal-title').textContent = 'Edit Promo Tematik & Waktu Habis';
      document.getElementById('edit-thematic-id').value = item.id;
      document.getElementById('thematic-title-input').value = item.title || '';
      document.getElementById('thematic-badge-input').value = item.theme_label || item.badge_text || 'Promo Tematik';
      document.getElementById('thematic-expires-input').value = toLocalInputDateTime(item.ends_at || item.expires_at || item.end_date);
      document.getElementById('thematic-desc-input').value = item.description || item.subtitle || '';
      document.getElementById('thematic-active-checkbox').checked = item.is_active !== false;
      existingThematicUrl = item.image_url || item.banner_url || '';
      thematicUrlInput.value = existingThematicUrl;
      setThematicPreview(existingThematicUrl);
    } else {
      document.getElementById('thematic-modal-title').textContent = 'Atur Promo Tematik & Waktu Habis';
      document.getElementById('edit-thematic-id').value = '';
      document.getElementById('thematic-badge-input').value = 'Promo Tematik';
      // Default 24 jam dari sekarang agar siap pakai
      const defaultEnd = new Date(Date.now() + 24 * 3600 * 1000);
      document.getElementById('thematic-expires-input').value = toLocalInputDateTime(defaultEnd.toISOString());
      document.getElementById('thematic-active-checkbox').checked = true;
      existingThematicUrl = '';
      setThematicPreview('');
    }
    thematicModal.classList.add('open');
  }

  document.getElementById('open-thematic-modal-btn').addEventListener('click', () => openThematicModal(null));
  document.getElementById('inline-add-thematic-btn').addEventListener('click', () => openThematicModal(null));
  document.getElementById('close-thematic-modal').addEventListener('click', () => thematicModal.classList.remove('open'));

  thematicForm.addEventListener('submit', async function (e) {
    e.preventDefault();
    const editId = document.getElementById('edit-thematic-id').value;
    const titleVal = document.getElementById('thematic-title-input').value.trim();
    const badgeVal = document.getElementById('thematic-badge-input').value.trim() || 'Promo Tematik';
    const expiresRaw = document.getElementById('thematic-expires-input').value;
    const descVal = document.getElementById('thematic-desc-input').value.trim();
    const isActive = document.getElementById('thematic-active-checkbox').checked;

    let finalImg = existingThematicUrl || null;
    if (thematicMode === 'url') {
      finalImg = thematicUrlInput.value.trim() || null;
    } else if (selectedThematicFile) {
      finalImg = await uploadImageToStorage(selectedThematicFile, 'thematic-' + makeSlug(titleVal), 960);
    }

    const endsAtIso = expiresRaw ? new Date(expiresRaw).toISOString() : null;

    const payload = {
      section: 'thematic',
      title: titleVal,
      theme_label: badgeVal,
      description: descVal || null,
      image_url: finalImg,
      ends_at: endsAtIso,
      is_active: isActive
    };

    const ok = await savePromoRecord(editId, payload, {
      title: titleVal,
      badge_text: badgeVal,
      subtitle: descVal || null,
      banner_url: finalImg,
      expires_at: endsAtIso,
      is_active: isActive
    });

    if (ok) {
      thematicModal.classList.remove('open');
      showStatus('success', 'check_circle', 'Promo tematik & batas waktu berhasil disimpan.');
      await loadAllPromos();
    }
  });

  // Helper simpan ke Supabase dengan fallback nama kolom alternatif
  async function savePromoRecord(editId, primaryPayload, altPayload) {
    let res = editId
      ? await sb.from(promoTableName).update(primaryPayload).eq('id', editId)
      : await sb.from(promoTableName).insert([primaryPayload]);

    if (res.error && /column .* does not exist/i.test(res.error.message)) {
      res = editId
        ? await sb.from(promoTableName).update(altPayload).eq('id', editId)
        : await sb.from(promoTableName).insert([altPayload]);
    }

    if (res.error) {
      showStatus('error', 'error', 'Gagal menyimpan ke Supabase: ' + res.error.message);
      return false;
    }
    return true;
  }

  // Event delegation untuk aksi kartu Banner Utama & Promo Tematik
  document.querySelector('.main-content').addEventListener('click', async function (e) {
    const editHeroBtn = e.target.closest('[data-edit-hero]');
    if (editHeroBtn) {
      const item = heroBannersList.find(x => String(x.id) === editHeroBtn.getAttribute('data-edit-hero'));
      if (item) openHeroModal(item);
      return;
    }

    const editThematicBtn = e.target.closest('[data-edit-thematic]');
    if (editThematicBtn) {
      const item = thematicPromosList.find(x => String(x.id) === editThematicBtn.getAttribute('data-edit-thematic'));
      if (item) openThematicModal(item);
      return;
    }

    const toggleBtn = e.target.closest('[data-toggle-promo]');
    if (toggleBtn) {
      const id = toggleBtn.getAttribute('data-toggle-promo');
      const allItems = [...heroBannersList, ...thematicPromosList];
      const item = allItems.find(x => String(x.id) === id);
      if (!item) return;
      await sb.from(promoTableName).update({ is_active: item.is_active === false }).eq('id', item.id);
      await loadAllPromos();
      return;
    }

    const delBtn = e.target.closest('[data-delete-promo]');
    if (delBtn) {
      const id = delBtn.getAttribute('data-delete-promo');
      if (!confirm('Hapus banner / promo ini secara permanen?')) return;
      const { error } = await sb.from(promoTableName).delete().eq('id', id);
      if (error) {
        showStatus('error', 'error', 'Gagal menghapus: ' + error.message);
        return;
      }
      showStatus('success', 'check_circle', 'Banner / promo berhasil dihapus.');
      await loadAllPromos();
    }
  });

  // =========================================================
  // 4. BAGIAN POSTER & LAYANAN GAME
  // =========================================================
  let posterMode = 'upload';
  let selectedPosterFile = null;
  let existingPosterUrl = '';

  const bannerFileInput2 = document.getElementById('game-banner-file');
  const bannerUrlInput = document.getElementById('game-banner-input');
  const uploadFileLabel = document.getElementById('upload-file-label');
  const previewBox = document.getElementById('poster-preview-box');
  const previewImg = document.getElementById('poster-preview-img');
  const clearPosterBtn = document.getElementById('clear-poster-btn');

  function setPosterPreview(src) {
    if (src) {
      previewImg.src = src;
      previewBox.classList.remove('hidden');
    } else {
      previewImg.src = '';
      previewBox.classList.add('hidden');
    }
  }

  function switchPosterMode(mode) {
    posterMode = mode;
    document.querySelectorAll('[data-poster-mode]').forEach(function (tab) {
      tab.classList.toggle('active', tab.getAttribute('data-poster-mode') === mode);
    });
    document.getElementById('poster-upload-panel').classList.toggle('hidden', mode !== 'upload');
    document.getElementById('poster-url-panel').classList.toggle('hidden', mode !== 'url');
  }

  document.querySelectorAll('[data-poster-mode]').forEach(function (tab) {
    tab.addEventListener('click', function () {
      switchPosterMode(tab.getAttribute('data-poster-mode'));
    });
  });

  bannerFileInput2.addEventListener('change', function () {
    const file = bannerFileInput2.files && bannerFileInput2.files[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      showStatus('error', 'error', 'Ukuran gambar maksimal 5 MB.');
      bannerFileInput2.value = '';
      return;
    }
    selectedPosterFile = file;
    uploadFileLabel.textContent = file.name;
    const reader = new FileReader();
    reader.onload = function (ev) { setPosterPreview(ev.target.result); };
    reader.readAsDataURL(file);
  });

  bannerUrlInput.addEventListener('input', function () {
    selectedPosterFile = null;
    existingPosterUrl = bannerUrlInput.value.trim();
    setPosterPreview(existingPosterUrl);
  });

  clearPosterBtn.addEventListener('click', function () {
    selectedPosterFile = null;
    existingPosterUrl = '';
    bannerFileInput2.value = '';
    bannerUrlInput.value = '';
    uploadFileLabel.textContent = 'Pilih gambar dari perangkat (JPG/PNG/WEBP)';
    setPosterPreview('');
  });

  async function resolvePosterUrl(slug) {
    if (posterMode === 'url') return bannerUrlInput.value.trim() || null;
    if (!selectedPosterFile) return existingPosterUrl || null;
    return await uploadImageToStorage(selectedPosterFile, slug || 'game', 480);
  }

  let gamesList = [];
  let selectedGameId = null;
  let productsList = [];

  async function loadGames() {
    const { data, error } = await sb.from('games').select('*').order('name', { ascending: true });
    if (error) {
      showStatus('error', 'error', 'Gagal memuat daftar game: ' + error.message);
      return;
    }
    gamesList = data || [];
    document.getElementById('games-count-label').textContent = gamesList.length + ' game';

    if (gamesList.length > 0 && !gamesList.some(g => g.id === selectedGameId)) {
      selectedGameId = gamesList[0].id;
    } else if (gamesList.length === 0) {
      selectedGameId = null;
    }

    renderGames();
    await loadProductsForSelectedGame();
  }

  function renderGames() {
    const listEl = document.getElementById('game-list');
    const addProdBtn = document.getElementById('open-product-modal-btn');

    if (gamesList.length === 0) {
      listEl.innerHTML = `
        <div class="empty-state">
          <span class="material-symbols-outlined empty-icon" aria-hidden="true">sports_esports</span>
          <p class="body-md">Belum ada layanan game. Klik "Tambah Game" di atas untuk memulai.</p>
        </div>
      `;
      addProdBtn.disabled = true;
      document.getElementById('selected-game-subtitle').textContent = 'Tambahkan game terlebih dahulu';
      return;
    }

    addProdBtn.disabled = false;
    listEl.innerHTML = gamesList.map(function (g) {
      const isSelected = g.id === selectedGameId;
      const thumbHtml = g.banner_url
        ? `<img src="${g.banner_url}" alt="${g.name}">`
        : '<span class="material-symbols-outlined">sports_esports</span>';

      return `
        <div class="game-item ${isSelected ? 'selected' : ''}" data-select-game="${g.id}">
          <div class="game-item-left">
            <div class="game-thumb">${thumbHtml}</div>
            <div class="game-text">
              <span class="item-title">${g.name}</span>
              <span class="body-sm">/${g.slug || '-'} • ${g.requires_zone === false ? 'Tanpa Zone' : 'ID + Zone'}</span>
            </div>
          </div>
          <div class="item-actions">
            <button type="button" class="mini-btn" data-edit-game="${g.id}" title="Edit Game" aria-label="Edit ${g.name}">
              <span class="material-symbols-outlined icon-sm">edit</span>
            </button>
            <button type="button" class="mini-btn danger" data-delete-game="${g.id}" title="Hapus Game" aria-label="Hapus ${g.name}">
              <span class="material-symbols-outlined icon-sm">delete</span>
            </button>
          </div>
        </div>
      `;
    }).join('');
  }

  async function loadProductsForSelectedGame() {
    const prodEl = document.getElementById('product-list');
    const subEl = document.getElementById('selected-game-subtitle');

    if (!selectedGameId) {
      prodEl.innerHTML = `
        <div class="empty-state">
          <span class="material-symbols-outlined empty-icon" aria-hidden="true">inventory_2</span>
          <p class="body-md">Belum ada game dipilih.</p>
        </div>
      `;
      return;
    }

    const activeGame = gamesList.find(g => g.id === selectedGameId);
    subEl.textContent = 'Game terpilih: ' + (activeGame ? activeGame.name : '-');

    const { data, error } = await sb
      .from('products')
      .select('*')
      .eq('game_id', selectedGameId)
      .order('price', { ascending: true });

    if (error) {
      showStatus('error', 'error', 'Gagal memuat nominal: ' + error.message);
      return;
    }

    productsList = data || [];
    if (productsList.length === 0) {
      prodEl.innerHTML = `
        <div class="empty-state">
          <span class="material-symbols-outlined empty-icon" aria-hidden="true">sell</span>
          <p class="body-md">Belum ada nominal harga untuk game ini. Klik "+ Nominal" untuk menambah.</p>
        </div>
      `;
      return;
    }

    prodEl.innerHTML = productsList.map(function (p) {
      const active = p.is_active !== false;
      return `
        <div class="product-item">
          <div class="product-meta">
            <span class="item-title">${p.name}</span>
            <span class="product-price tabular-nums">${formatRupiah(p.price)}</span>
            <span class="stock-badge ${active ? 'active' : 'inactive'}">${active ? 'Tersedia' : 'Kosong / Nonaktif'}</span>
          </div>
          <div class="item-actions">
            <button type="button" class="mini-btn" data-toggle-prod="${p.id}" title="Ubah Status Stok">
              <span class="material-symbols-outlined icon-sm">${active ? 'visibility' : 'visibility_off'}</span>
            </button>
            <button type="button" class="mini-btn" data-edit-prod="${p.id}" title="Edit Nominal">
              <span class="material-symbols-outlined icon-sm">edit</span>
            </button>
            <button type="button" class="mini-btn danger" data-delete-prod="${p.id}" title="Hapus Nominal">
              <span class="material-symbols-outlined icon-sm">delete</span>
            </button>
          </div>
        </div>
      `;
    }).join('');
  }

  // Modal & Form Simpan Game
  const gameModal = document.getElementById('game-modal');
  const gameForm = document.getElementById('game-form');

  document.getElementById('open-game-modal-btn').addEventListener('click', function () {
    document.getElementById('game-modal-title').textContent = 'Tambah Layanan Game';
    document.getElementById('edit-game-id').value = '';
    gameForm.reset();
    selectedPosterFile = null;
    existingPosterUrl = '';
    uploadFileLabel.textContent = 'Pilih gambar dari perangkat (JPG/PNG/WEBP)';
    setPosterPreview('');
    switchPosterMode('upload');
    document.getElementById('game-zone-checkbox').checked = true;
    gameModal.classList.add('open');
  });

  document.getElementById('close-game-modal').addEventListener('click', function () {
    gameModal.classList.remove('open');
  });

  gameForm.addEventListener('submit', async function (e) {
    e.preventDefault();
    const editId = document.getElementById('edit-game-id').value;
    const nameVal = document.getElementById('game-name-input').value.trim();
    const slugVal = makeSlug(document.getElementById('game-slug-input').value.trim() || nameVal);
    const descVal = document.getElementById('game-desc-input').value.trim();
    const requiresZone = document.getElementById('game-zone-checkbox').checked;

    const finalBannerUrl = await resolvePosterUrl(slugVal);
    const payload = {
      name: nameVal,
      slug: slugVal,
      banner_url: finalBannerUrl,
      description: descVal || 'Pengiriman diproses setelah pembayaran terverifikasi.',
      requires_zone: requiresZone
    };

    const res = editId
      ? await sb.from('games').update(payload).eq('id', editId)
      : await sb.from('games').insert([payload]);

    if (res.error) {
      showStatus('error', 'error', 'Gagal menyimpan game: ' + res.error.message);
      return;
    }

    gameModal.classList.remove('open');
    showStatus('success', 'check_circle', 'Data layanan game berhasil disimpan.');
    await loadGames();
  });

  document.getElementById('game-list').addEventListener('click', async function (e) {
    const editBtn = e.target.closest('[data-edit-game]');
    const delBtn = e.target.closest('[data-delete-game]');
    const card = e.target.closest('[data-select-game]');

    if (editBtn) {
      e.stopPropagation();
      const g = gamesList.find(item => String(item.id) === editBtn.getAttribute('data-edit-game'));
      if (!g) return;
      document.getElementById('game-modal-title').textContent = 'Edit Layanan Game';
      document.getElementById('edit-game-id').value = g.id;
      document.getElementById('game-name-input').value = g.name || '';
      document.getElementById('game-slug-input').value = g.slug || '';
      document.getElementById('game-banner-input').value = g.banner_url || '';
      document.getElementById('game-desc-input').value = g.description || '';
      document.getElementById('game-zone-checkbox').checked = g.requires_zone !== false;

      selectedPosterFile = null;
      existingPosterUrl = g.banner_url || '';
      uploadFileLabel.textContent = 'Pilih gambar dari perangkat (JPG/PNG/WEBP)';
      setPosterPreview(existingPosterUrl);
      switchPosterMode('upload');
      gameModal.classList.add('open');
      return;
    }

    if (delBtn) {
      e.stopPropagation();
      const id = delBtn.getAttribute('data-delete-game');
      if (!confirm('Hapus game ini beserta seluruh nominal harganya?')) return;
      await sb.from('products').delete().eq('game_id', id);
      const { error } = await sb.from('games').delete().eq('id', id);
      if (error) {
        showStatus('error', 'error', 'Gagal menghapus game: ' + error.message);
        return;
      }
      showStatus('success', 'check_circle', 'Game berhasil dihapus.');
      await loadGames();
      return;
    }

    if (card) {
      selectedGameId = Number(card.getAttribute('data-select-game')) || card.getAttribute('data-select-game');
      renderGames();
      await loadProductsForSelectedGame();
    }
  });

  // =========================================================
  // 5. MODAL & FORM SIMPAN NOMINAL PRODUK
  // =========================================================
  const productModal = document.getElementById('product-modal');
  const productForm = document.getElementById('product-form');

  document.getElementById('open-product-modal-btn').addEventListener('click', function () {
    if (!selectedGameId) return;
    document.getElementById('product-modal-title').textContent = 'Tambah Nominal Item';
    document.getElementById('edit-product-id').value = '';
    productForm.reset();
    document.getElementById('product-active-checkbox').checked = true;
    productModal.classList.add('open');
  });

  document.getElementById('close-product-modal').addEventListener('click', function () {
    productModal.classList.remove('open');
  });

  productForm.addEventListener('submit', async function (e) {
    e.preventDefault();
    if (!selectedGameId) return;

    const editId = document.getElementById('edit-product-id').value;
    const payload = {
      game_id: selectedGameId,
      name: document.getElementById('product-name-input').value.trim(),
      price: Number(document.getElementById('product-price-input').value),
      is_active: document.getElementById('product-active-checkbox').checked
    };

    const res = editId
      ? await sb.from('products').update(payload).eq('id', editId)
      : await sb.from('products').insert([payload]);

    if (res.error) {
      showStatus('error', 'error', 'Gagal menyimpan nominal: ' + res.error.message);
      return;
    }

    productModal.classList.remove('open');
    showStatus('success', 'check_circle', 'Nominal item berhasil disimpan.');
    await loadProductsForSelectedGame();
  });

  document.getElementById('product-list').addEventListener('click', async function (e) {
    const toggleBtn = e.target.closest('[data-toggle-prod]');
    const editBtn = e.target.closest('[data-edit-prod]');
    const delBtn = e.target.closest('[data-delete-prod]');

    if (toggleBtn) {
      const p = productsList.find(item => String(item.id) === toggleBtn.getAttribute('data-toggle-prod'));
      if (!p) return;
      await sb.from('products').update({ is_active: p.is_active === false }).eq('id', p.id);
      await loadProductsForSelectedGame();
      return;
    }

    if (editBtn) {
      const p = productsList.find(item => String(item.id) === editBtn.getAttribute('data-edit-prod'));
      if (!p) return;
      document.getElementById('product-modal-title').textContent = 'Edit Nominal Item';
      document.getElementById('edit-product-id').value = p.id;
      document.getElementById('product-name-input').value = p.name || '';
      document.getElementById('product-price-input').value = p.price || 0;
      document.getElementById('product-active-checkbox').checked = p.is_active !== false;
      productModal.classList.add('open');
      return;
    }

    if (delBtn) {
      const id = delBtn.getAttribute('data-delete-prod');
      if (!confirm('Hapus nominal item ini?')) return;
      const { error } = await sb.from('products').delete().eq('id', id);
      if (error) {
        showStatus('error', 'error', 'Gagal menghapus nominal: ' + error.message);
        return;
      }
      showStatus('success', 'check_circle', 'Nominal berhasil dihapus.');
      await loadProductsForSelectedGame();
    }
  });

  // Inisialisasi
  (async function init() {
    const adminUser = await guardAdmin();
    if (!adminUser) return;
    await Promise.all([loadAllPromos(), loadGames()]);
  })();
})();
