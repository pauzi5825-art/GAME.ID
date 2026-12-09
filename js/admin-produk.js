(function () {
  const sb = (window.GameIDApi && window.GameIDApi.supabase)
    || (window.GameIDApi && window.GameIDApi.client)
    || (window.supabase && typeof SUPABASE_URL !== 'undefined' && typeof SUPABASE_ANON_KEY !== 'undefined'
      ? window.supabase.createClient(SUPABASE_URL.trim(), SUPABASE_ANON_KEY.trim())
      : null);

  // 1. Pastikan tema selalu terang (bersihkan sisa preferensi gelap lama)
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
    if (!isoStr) return 'Tanpa batas waktu';
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return 'Tanpa batas waktu';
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
    }, 3500);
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

  // =========================================================
  // 3. BAGIAN BANNER & PROMO TEMATIK + WAKTU PROMO HABIS
  // =========================================================
  let bannersList = [];
  let bannerMode = 'upload';
  let selectedBannerFile = null;
  let existingBannerUrl = '';

  const bannerFileInput = document.getElementById('promo-banner-file');
  const bannerPromoUrlInput = document.getElementById('promo-banner-url-input');
  const bannerUploadLabel = document.getElementById('banner-upload-label');
  const bannerPreviewBox = document.getElementById('banner-preview-box');
  const bannerPreviewImg = document.getElementById('banner-preview-img');
  const clearBannerBtn = document.getElementById('clear-banner-btn');

  function setBannerPreview(src) {
    if (src) {
      bannerPreviewImg.src = src;
      bannerPreviewBox.classList.remove('hidden');
    } else {
      bannerPreviewImg.src = '';
      bannerPreviewBox.classList.add('hidden');
    }
  }

  function switchBannerMode(mode) {
    bannerMode = mode;
    document.querySelectorAll('[data-banner-mode]').forEach(function (tab) {
      tab.classList.toggle('active', tab.getAttribute('data-banner-mode') === mode);
    });
    document.getElementById('banner-upload-panel').classList.toggle('hidden', mode !== 'upload');
    document.getElementById('banner-url-panel').classList.toggle('hidden', mode !== 'url');
  }

  document.querySelectorAll('[data-banner-mode]').forEach(function (tab) {
    tab.addEventListener('click', function () {
      switchBannerMode(tab.getAttribute('data-banner-mode'));
    });
  });

  bannerFileInput.addEventListener('change', function () {
    const file = bannerFileInput.files && bannerFileInput.files[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      showStatus('error', 'error', 'Ukuran banner maksimal 5 MB.');
      bannerFileInput.value = '';
      return;
    }
    selectedBannerFile = file;
    bannerUploadLabel.textContent = file.name;
    const reader = new FileReader();
    reader.onload = function (ev) { setBannerPreview(ev.target.result); };
    reader.readAsDataURL(file);
  });

  bannerPromoUrlInput.addEventListener('input', function () {
    selectedBannerFile = null;
    existingBannerUrl = bannerPromoUrlInput.value.trim();
    setBannerPreview(existingBannerUrl);
  });

  clearBannerBtn.addEventListener('click', function () {
    selectedBannerFile = null;
    existingBannerUrl = '';
    bannerFileInput.value = '';
    bannerPromoUrlInput.value = '';
    bannerUploadLabel.textContent = 'Pilih banner promo (rasio 16:9, JPG/PNG/WEBP)';
    setBannerPreview('');
  });

  async function resolveBannerImageUrl(titleSlug) {
    if (bannerMode === 'url') return bannerPromoUrlInput.value.trim() || null;
    if (!selectedBannerFile) return existingBannerUrl || null;

    const ext = (selectedBannerFile.name.split('.').pop() || 'webp').toLowerCase();
    const filePath = 'promo-' + (titleSlug || 'banner') + '-' + Date.now() + '.' + ext;

    // Coba simpan ke bucket promo-banners, fallback ke game-posters, lalu Data URL
    for (const bucketName of ['promo-banners', 'game-posters']) {
      const { error: uploadErr } = await sb.storage
        .from(bucketName)
        .upload(filePath, selectedBannerFile, { upsert: true });

      if (!uploadErr) {
        const { data: pub } = sb.storage.from(bucketName).getPublicUrl(filePath);
        if (pub && pub.publicUrl) return pub.publicUrl;
      }
    }

    return await compressImageToDataUrl(selectedBannerFile, 960);
  }

  async function loadBanners() {
    const bannerEl = document.getElementById('banner-list');
    const countEl = document.getElementById('banners-count-label');

    const { data, error } = await sb
      .from('banners')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      bannerEl.innerHTML = `
        <div class="empty-state">
          <span class="material-symbols-outlined empty-icon" aria-hidden="true">warning</span>
          <p class="body-md">Tabel banners belum siap: ${error.message}</p>
        </div>
      `;
      return;
    }

    bannersList = data || [];
    countEl.textContent = bannersList.length + ' banner';

    if (bannersList.length === 0) {
      bannerEl.innerHTML = `
        <div class="empty-state">
          <span class="material-symbols-outlined empty-icon" aria-hidden="true">campaign</span>
          <p class="body-md">Belum ada banner promo tematik. Klik "Tambah Promo" untuk membuat spanduk promo.</p>
        </div>
      `;
      return;
    }

    const nowMs = Date.now();
    bannerEl.innerHTML = bannersList.map(function (b) {
      const imgUrl = b.image_url || b.banner_url || '';
      const themeLabel = b.theme_label || b.badge_text || 'Promo Tematik';
      const endIso = b.ends_at || b.expires_at || null;
      const isExpired = endIso ? new Date(endIso).getTime() <= nowMs : false;
      const isActive = b.is_active !== false;

      let expiryClass = 'always';
      let expiryText = 'Aktif Tanpa Batas Waktu';
      if (endIso) {
        expiryClass = isExpired ? 'expired' : '';
        expiryText = (isExpired ? 'Promo Habis: ' : 'Berakhir: ') + formatDateTimeWIB(endIso);
      }

      const coverHtml = imgUrl
        ? `<img src="${imgUrl}" alt="${b.title || 'Banner Promo'}">`
        : '<span class="material-symbols-outlined" style="font-size:36px;">campaign</span>';

      return `
        <article class="banner-item">
          <div class="banner-cover">
            ${coverHtml}
            <span class="theme-chip">${themeLabel}</span>
          </div>
          <div class="banner-body">
            <div class="banner-meta">
              <span class="item-title">${b.title || 'Promo GAME.ID'}</span>
              <span class="body-sm">${b.description || b.subtitle || 'Penawaran spesial top-up game.'}</span>
              <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:2px;">
                <span class="expiry-badge ${expiryClass} tabular-nums">${expiryText}</span>
                <span class="stock-badge ${isActive && !isExpired ? 'active' : 'inactive'}">
                  ${!isActive ? 'Nonaktif' : (isExpired ? 'Kedaluwarsa' : 'Tayang')}
                </span>
              </div>
            </div>
            <div class="item-actions">
              <button type="button" class="mini-btn" data-toggle-banner="${b.id}" title="Aktif / Nonaktifkan Promo">
                <span class="material-symbols-outlined icon-sm">${isActive ? 'visibility' : 'visibility_off'}</span>
              </button>
              <button type="button" class="mini-btn" data-edit-banner="${b.id}" title="Edit Banner Promo">
                <span class="material-symbols-outlined icon-sm">edit</span>
              </button>
              <button type="button" class="mini-btn danger" data-delete-banner="${b.id}" title="Hapus Banner Promo">
                <span class="material-symbols-outlined icon-sm">delete</span>
              </button>
            </div>
          </div>
        </article>
      `;
    }).join('');
  }

  const bannerModal = document.getElementById('banner-modal');
  const bannerForm = document.getElementById('banner-form');

  document.getElementById('open-banner-modal-btn').addEventListener('click', function () {
    document.getElementById('banner-modal-title').textContent = 'Tambah Banner & Promo Tematik';
    document.getElementById('edit-banner-id').value = '';
    bannerForm.reset();
    selectedBannerFile = null;
    existingBannerUrl = '';
    bannerUploadLabel.textContent = 'Pilih banner promo (rasio 16:9, JPG/PNG/WEBP)';
    setBannerPreview('');
    switchBannerMode('upload');
    document.getElementById('banner-active-checkbox').checked = true;
    bannerModal.classList.add('open');
  });

  document.getElementById('close-banner-modal').addEventListener('click', function () {
    bannerModal.classList.remove('open');
  });

  bannerForm.addEventListener('submit', async function (e) {
    e.preventDefault();
    const editId = document.getElementById('edit-banner-id').value;
    const titleVal = document.getElementById('banner-title-input').value.trim();
    const themeVal = document.getElementById('banner-theme-input').value.trim();
    const expiresRaw = document.getElementById('banner-expires-input').value;
    const descVal = document.getElementById('banner-desc-input').value.trim();
    const linkVal = document.getElementById('banner-link-input').value.trim();
    const isActive = document.getElementById('banner-active-checkbox').checked;

    const finalImageUrl = await resolveBannerImageUrl(makeSlug(titleVal));
    const endsAtIso = expiresRaw ? new Date(expiresRaw).toISOString() : null;

    const payload = {
      title: titleVal,
      theme_label: themeVal || 'Promo Spesial',
      description: descVal || null,
      image_url: finalImageUrl,
      target_url: linkVal || null,
      ends_at: endsAtIso,
      is_active: isActive
    };

    const res = editId
      ? await sb.from('banners').update(payload).eq('id', editId)
      : await sb.from('banners').insert([payload]);

    if (res.error) {
      showStatus('error', 'error', 'Gagal menyimpan banner promo: ' + res.error.message);
      return;
    }

    bannerModal.classList.remove('open');
    showStatus('success', 'check_circle', 'Banner & promo tematik berhasil disimpan.');
    await loadBanners();
  });

  document.getElementById('banner-list').addEventListener('click', async function (e) {
    const toggleBtn = e.target.closest('[data-toggle-banner]');
    const editBtn = e.target.closest('[data-edit-banner]');
    const delBtn = e.target.closest('[data-delete-banner]');

    if (toggleBtn) {
      const b = bannersList.find(item => String(item.id) === toggleBtn.getAttribute('data-toggle-banner'));
      if (!b) return;
      await sb.from('banners').update({ is_active: b.is_active === false }).eq('id', b.id);
      await loadBanners();
      return;
    }

    if (editBtn) {
      const b = bannersList.find(item => String(item.id) === editBtn.getAttribute('data-edit-banner'));
      if (!b) return;
      document.getElementById('banner-modal-title').textContent = 'Edit Banner & Promo Tematik';
      document.getElementById('edit-banner-id').value = b.id;
      document.getElementById('banner-title-input').value = b.title || '';
      document.getElementById('banner-theme-input').value = b.theme_label || b.badge_text || '';
      document.getElementById('banner-expires-input').value = toLocalInputDateTime(b.ends_at || b.expires_at);
      document.getElementById('banner-desc-input').value = b.description || b.subtitle || '';
      document.getElementById('banner-link-input').value = b.target_url || '';
      document.getElementById('banner-active-checkbox').checked = b.is_active !== false;

      selectedBannerFile = null;
      existingBannerUrl = b.image_url || b.banner_url || '';
      bannerPromoUrlInput.value = existingBannerUrl;
      bannerUploadLabel.textContent = 'Pilih banner promo (rasio 16:9, JPG/PNG/WEBP)';
      setBannerPreview(existingBannerUrl);
      switchBannerMode('upload');
      bannerModal.classList.add('open');
      return;
    }

    if (delBtn) {
      const id = delBtn.getAttribute('data-delete-banner');
      if (!confirm('Hapus banner promo ini?')) return;
      const { error } = await sb.from('banners').delete().eq('id', id);
      if (error) {
        showStatus('error', 'error', 'Gagal menghapus banner: ' + error.message);
        return;
      }
      showStatus('success', 'check_circle', 'Banner promo berhasil dihapus.');
      await loadBanners();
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

    const ext = (selectedPosterFile.name.split('.').pop() || 'png').toLowerCase();
    const filePath = (slug || 'game') + '-' + Date.now() + '.' + ext;

    const { error: uploadErr } = await sb.storage
      .from('game-posters')
      .upload(filePath, selectedPosterFile, { upsert: true });

    if (!uploadErr) {
      const { data: pub } = sb.storage.from('game-posters').getPublicUrl(filePath);
      if (pub && pub.publicUrl) return pub.publicUrl;
    }

    return await compressImageToDataUrl(selectedPosterFile, 480);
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
    await Promise.all([loadBanners(), loadGames()]);
  })();
})();
