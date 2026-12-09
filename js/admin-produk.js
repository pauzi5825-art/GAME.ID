(function () {
  const sb = (window.GameIDApi && (window.GameIDApi.client || window.GameIDApi.supabase))
    || (window.supabase && typeof SUPABASE_URL !== 'undefined' && typeof SUPABASE_ANON_KEY !== 'undefined'
      ? window.supabase.createClient(SUPABASE_URL.trim(), SUPABASE_ANON_KEY.trim())
      : null);

  // 1. Pengaturan Tema (Terang / Gelap)
  const root = document.documentElement;
  const themeToggle = document.getElementById('theme-toggle');
  const themeIcon = document.getElementById('theme-icon');

  function applyTheme(theme) {
    if (theme === 'dark') {
      root.setAttribute('data-theme', 'dark');
      if (themeIcon) themeIcon.textContent = 'light_mode';
    } else {
      root.removeAttribute('data-theme');
      if (themeIcon) themeIcon.textContent = 'dark_mode';
    }
  }

  try {
    if (localStorage.getItem('gameid_theme') === 'dark') applyTheme('dark');
  } catch (e) {}

  if (themeToggle) {
    themeToggle.addEventListener('click', function () {
      const next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      applyTheme(next);
      try {
        localStorage.setItem('gameid_theme', next);
      } catch (e) {}
    });
  }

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

  // Pengaturan Unggah Gambar & Preview Poster
  let posterMode = 'upload';
  let selectedPosterFile = null;
  let existingPosterUrl = '';

  const bannerFileInput = document.getElementById('game-banner-file');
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

  bannerFileInput.addEventListener('change', function () {
    const file = bannerFileInput.files && bannerFileInput.files[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      showStatus('error', 'error', 'Ukuran gambar maksimal 5 MB.');
      bannerFileInput.value = '';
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
    bannerFileInput.value = '';
    bannerUrlInput.value = '';
    uploadFileLabel.textContent = 'Pilih gambar dari perangkat (JPG/PNG/WEBP)';
    setPosterPreview('');
  });

  function compressImageToDataUrl(file, maxSide) {
    const limit = maxSide || 480;
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onload = function (e) {
        const img = new Image();
        img.onload = function () {
          let w = img.width, h = img.height;
          if (w > limit || h > limit) {
            if (w > h) { h = Math.round((h * limit) / w); w = limit; }
            else { w = Math.round((w * limit) / h); h = limit; }
          }
          const canvas = document.createElement('canvas');
          canvas.width = w; canvas.height = h;
          canvas.getContext('2d').drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/webp', 0.82));
        };
        img.onerror = reject;
        img.src = e.target.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  async function uploadOrCompressImage(fileObj, prefix, maxSide) {
    const ext = (fileObj.name.split('.').pop() || 'png').toLowerCase();
    const filePath = prefix + '-' + Date.now() + '.' + ext;

    const { error: uploadErr } = await sb.storage
      .from('game-posters')
      .upload(filePath, fileObj, { upsert: true });

    if (!uploadErr) {
      const { data: pub } = sb.storage.from('game-posters').getPublicUrl(filePath);
      if (pub && pub.publicUrl) return pub.publicUrl;
    }

    return await compressImageToDataUrl(fileObj, maxSide || 600);
  }

  async function resolvePosterUrl(slug) {
    if (posterMode === 'url') return bannerUrlInput.value.trim() || null;
    if (!selectedPosterFile) return existingPosterUrl || null;
    return await uploadOrCompressImage(selectedPosterFile, slug || 'game', 480);
  }
  
  // 3. State Data Game & Nominal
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

  // 4. Modal & Form Simpan Game
  const gameModal = document.getElementById('game-modal');
  const gameForm = document.getElementById('game-form');

  document.getElementById('open-game-modal-btn').addEventListener('click', function () {
    document.getElementById('game-modal-title').textContent = 'Tambah Layanan Game';
    document.getElementById('edit-game-id').value = '';
    gameForm.reset();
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

  // 5. Modal & Form Simpan Nominal Produk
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

  // =========================================================================
  // 6. KELOLA BANNER UTAMA BERANDA
  // =========================================================================
  let bannersList = [];
  let selectedHeroFile = null;

  const bannerModal = document.getElementById('banner-modal');
  const bannerForm = document.getElementById('banner-form');
  const heroFileInput = document.getElementById('hero-banner-file');
  const heroUploadLabel = document.getElementById('hero-upload-label');

  if (heroFileInput) {
    heroFileInput.addEventListener('change', function () {
      const file = heroFileInput.files && heroFileInput.files[0];
      if (!file) return;
      if (file.size > 5 * 1024 * 1024) {
        showStatus('error', 'error', 'Ukuran gambar banner maksimal 5 MB.');
        heroFileInput.value = '';
        return;
      }
      selectedHeroFile = file;
      if (heroUploadLabel) heroUploadLabel.textContent = file.name;
    });
  }

  async function resolveHeroBannerUrl(existingUrl) {
    if (!selectedHeroFile) {
      return document.getElementById('hero-image-url-input').value.trim() || existingUrl || null;
    }
    return await uploadOrCompressImage(selectedHeroFile, 'hero-banner', 960);
  }

  async function loadBanners() {
    const listEl = document.getElementById('banner-list');
    if (!listEl) return;

    const { data, error } = await sb
      .from('banners')
      .select('*')
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: false });

    if (error) {
      listEl.innerHTML = `<div class="empty-state"><p class="body-sm">Tabel banners belum siap: ${error.message}</p></div>`;
      return;
    }

    bannersList = data || [];
    if (bannersList.length === 0) {
      listEl.innerHTML = `
        <div class="empty-state">
          <span class="material-symbols-outlined empty-icon" aria-hidden="true">view_carousel</span>
          <p class="body-md">Belum ada banner khusus. Klik "+ Banner" untuk menambahkan.</p>
        </div>
      `;
      return;
    }

    listEl.innerHTML = bannersList.map(function (b) {
      const thumbHtml = b.image_url
        ? `<img src="${b.image_url}" alt="${b.title}">`
        : '<span class="material-symbols-outlined">image</span>';
      return `
        <div class="game-item" style="cursor:default;">
          <div class="game-item-left">
            <div class="game-thumb" style="width:68px;">${thumbHtml}</div>
            <div class="game-text">
              <span class="item-title">${b.title}</span>
              <span class="body-sm">${b.badge_text || 'Promo'} • ${b.is_active !== false ? 'Aktif' : 'Nonaktif'}</span>
            </div>
          </div>
          <div class="item-actions">
            <button type="button" class="mini-btn" data-edit-banner="${b.id}" title="Edit Banner">
              <span class="material-symbols-outlined icon-sm">edit</span>
            </button>
            <button type="button" class="mini-btn danger" data-delete-banner="${b.id}" title="Hapus Banner">
              <span class="material-symbols-outlined icon-sm">delete</span>
            </button>
          </div>
        </div>
      `;
    }).join('');
  }

  const openBannerModalBtn = document.getElementById('open-banner-modal-btn');
  if (openBannerModalBtn) {
    openBannerModalBtn.addEventListener('click', function () {
      document.getElementById('banner-modal-title').textContent = 'Tambah Banner Beranda';
      document.getElementById('edit-banner-id').value = '';
      selectedHeroFile = null;
      if (heroUploadLabel) heroUploadLabel.textContent = 'Pilih gambar banner dari perangkat';
      bannerForm.reset();
      document.getElementById('hero-badge-input').value = 'Promo Top Up';
      document.getElementById('hero-btn-text-input').value = 'Top Up Sekarang';
      document.getElementById('hero-link-input').value = '#katalog-topup';
      document.getElementById('hero-active-checkbox').checked = true;
      bannerModal.classList.add('open');
    });
  }

  const closeBannerModalBtn = document.getElementById('close-banner-modal');
  if (closeBannerModalBtn) {
    closeBannerModalBtn.addEventListener('click', function () {
      bannerModal.classList.remove('open');
    });
  }

  if (bannerForm) {
    bannerForm.addEventListener('submit', async function (e) {
      e.preventDefault();
      const saveBtn = document.getElementById('save-banner-btn');
      const editId = document.getElementById('edit-banner-id').value;
      const existingObj = bannersList.find(item => String(item.id) === String(editId));

      saveBtn.disabled = true;
      saveBtn.textContent = 'Menyimpan...';

      const imageUrl = await resolveHeroBannerUrl(existingObj ? existingObj.image_url : '');
      const payload = {
        badge_text: document.getElementById('hero-badge-input').value.trim() || 'Promo Top Up',
        title: document.getElementById('hero-title-input').value.trim(),
        button_text: document.getElementById('hero-btn-text-input').value.trim() || 'Top Up Sekarang',
        target_url: document.getElementById('hero-link-input').value.trim() || '#katalog-topup',
        image_url: imageUrl,
        is_active: document.getElementById('hero-active-checkbox').checked
      };

      const res = editId
        ? await sb.from('banners').update(payload).eq('id', editId)
        : await sb.from('banners').insert([payload]);

      saveBtn.disabled = false;
      saveBtn.textContent = 'Simpan Banner';

      if (res.error) {
        showStatus('error', 'error', 'Gagal menyimpan banner: ' + res.error.message);
        return;
      }

      bannerModal.classList.remove('open');
      showStatus('success', 'check_circle', 'Banner beranda berhasil disimpan ke Supabase.');
      await loadBanners();
    });
  }

  const bannerListEl = document.getElementById('banner-list');
  if (bannerListEl) {
    bannerListEl.addEventListener('click', async function (e) {
      const editBtn = e.target.closest('[data-edit-banner]');
      const delBtn = e.target.closest('[data-delete-banner]');

      if (editBtn) {
        const b = bannersList.find(item => String(item.id) === editBtn.getAttribute('data-edit-banner'));
        if (!b) return;
        document.getElementById('banner-modal-title').textContent = 'Edit Banner Beranda';
        document.getElementById('edit-banner-id').value = b.id;
        selectedHeroFile = null;
        if (heroUploadLabel) heroUploadLabel.textContent = 'Pilih gambar baru (kosongkan jika tetap)';
        document.getElementById('hero-badge-input').value = b.badge_text || '';
        document.getElementById('hero-title-input').value = b.title || '';
        document.getElementById('hero-btn-text-input').value = b.button_text || '';
        document.getElementById('hero-link-input').value = b.target_url || '';
        document.getElementById('hero-image-url-input').value = b.image_url || '';
        document.getElementById('hero-active-checkbox').checked = b.is_active !== false;
        bannerModal.classList.add('open');
        return;
      }

      if (delBtn) {
        const id = delBtn.getAttribute('data-delete-banner');
        if (!confirm('Hapus banner ini dari beranda?')) return;
        const { error } = await sb.from('banners').delete().eq('id', id);
        if (error) {
          showStatus('error', 'error', 'Gagal menghapus banner: ' + error.message);
          return;
        }
        showStatus('success', 'check_circle', 'Banner berhasil dihapus.');
        await loadBanners();
      }
    });
  }

  // =========================================================================
  // 7. PENGATURAN WAKTU & KARTU ITEM PROMO TEMATIK
  // =========================================================================
  function toLocalDatetimeValue(isoStr) {
    const d = isoStr ? new Date(isoStr) : new Date(Date.now() + 6 * 3600 * 1000);
    const pad = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  async function loadPromoEvent() {
    const formEl = document.getElementById('promo-event-form');
    if (!formEl) return;

    const { data, error } = await sb
      .from('promo_events')
      .select('*')
      .eq('id', 1)
      .maybeSingle();

    if (error || !data) {
      document.getElementById('promo-endtime-input').value = toLocalDatetimeValue(null);
      return;
    }

    document.getElementById('promo-badge-input').value = data.badge_text || 'Promo Tematik';
    document.getElementById('promo-title-input').value = data.title || 'Bundling Arena & RPG';
    document.getElementById('promo-endtime-input').value = toLocalDatetimeValue(data.end_time);
    document.getElementById('promo-active-checkbox').checked = data.is_active !== false;

    const pill = document.getElementById('promo-status-pill');
    if (pill) {
      const active = data.is_active !== false;
      pill.textContent = active ? 'Aktif' : 'Nonaktif';
      pill.className = 'stock-badge ' + (active ? 'active' : 'inactive');
    }
  }

  const promoForm = document.getElementById('promo-event-form');
  if (promoForm) {
    promoForm.addEventListener('submit', async function (e) {
      e.preventDefault();
      const saveBtn = document.getElementById('save-promo-btn');
      const rawLocalTime = document.getElementById('promo-endtime-input').value;

      if (!rawLocalTime) {
        showStatus('error', 'error', 'Pilih tanggal dan jam berakhirnya promo.');
        return;
      }

      saveBtn.disabled = true;
      saveBtn.textContent = 'Menyimpan Promo...';

      const payload = {
        id: 1,
        badge_text: document.getElementById('promo-badge-input').value.trim() || 'Promo Tematik',
        title: document.getElementById('promo-title-input').value.trim(),
        end_time: new Date(rawLocalTime).toISOString(),
        is_active: document.getElementById('promo-active-checkbox').checked,
        updated_at: new Date().toISOString()
      };

      const { error } = await sb
        .from('promo_events')
        .upsert(payload, { onConflict: 'id' });

      saveBtn.disabled = false;
      saveBtn.textContent = 'Simpan Pengaturan Promo';

      if (error) {
        showStatus('error', 'error', 'Gagal menyimpan waktu promo: ' + error.message);
        return;
      }

      showStatus('success', 'check_circle', 'Judul dan batas waktu promo berhasil diperbarui!');
      await loadPromoEvent();
    });
  }

  // Kelola Kartu Item Promo Tematik (Tambah / Edit Gambar / Hapus)
  let promoItemsList = [];
  let selectedPromoItemFile = null;

  const promoItemModal = document.getElementById('promo-item-modal');
  const promoItemForm = document.getElementById('promo-item-form');
  const promoItemFileInput = document.getElementById('pitem-image-file');
  const promoItemUploadLabel = document.getElementById('pitem-upload-label');

  if (promoItemFileInput) {
    promoItemFileInput.addEventListener('change', function () {
      const file = promoItemFileInput.files && promoItemFileInput.files[0];
      if (!file) return;
      if (file.size > 5 * 1024 * 1024) {
        showStatus('error', 'error', 'Ukuran gambar item promo maksimal 5 MB.');
        promoItemFileInput.value = '';
        return;
      }
      selectedPromoItemFile = file;
      if (promoItemUploadLabel) promoItemUploadLabel.textContent = file.name;
    });
  }

  async function resolvePromoItemImageUrl(existingUrl) {
    if (!selectedPromoItemFile) {
      return document.getElementById('pitem-image-url-input').value.trim() || existingUrl || null;
    }
    return await uploadOrCompressImage(selectedPromoItemFile, 'promo-item', 600);
  }

  async function loadPromoItems() {
    const listEl = document.getElementById('promo-item-list');
    if (!listEl) return;

    const { data, error } = await sb
      .from('promo_items')
      .select('*')
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: false });

    if (error) {
      listEl.innerHTML = `<div class="empty-state"><p class="body-sm">Tabel promo_items belum dibuat: ${error.message}</p></div>`;
      return;
    }

    promoItemsList = data || [];
    if (promoItemsList.length === 0) {
      listEl.innerHTML = `
        <div class="empty-state">
          <span class="material-symbols-outlined empty-icon" aria-hidden="true">local_offer</span>
          <p class="body-md">Belum ada kartu produk promo tematik. Klik "+ Item Promo" di atas.</p>
        </div>
      `;
      return;
    }

    listEl.innerHTML = promoItemsList.map(function (item) {
      const thumbHtml = item.image_url
        ? `<img src="${item.image_url}" alt="${item.title}">`
        : '<span class="material-symbols-outlined">image</span>';
      return `
        <div class="game-item" style="cursor:default;">
          <div class="game-item-left">
            <div class="game-thumb">${thumbHtml}</div>
            <div class="game-text">
              <span class="item-title">${item.title}</span>
              <span class="body-sm tabular-nums">${item.category_label || 'Top Up'} • ${formatRupiah(item.price)}</span>
            </div>
          </div>
          <div class="item-actions">
            <button type="button" class="mini-btn" data-edit-pitem="${item.id}" title="Edit Item Promo">
              <span class="material-symbols-outlined icon-sm">edit</span>
            </button>
            <button type="button" class="mini-btn danger" data-delete-pitem="${item.id}" title="Hapus Item Promo">
              <span class="material-symbols-outlined icon-sm">delete</span>
            </button>
          </div>
        </div>
      `;
    }).join('');
  }

  const openPromoItemBtn = document.getElementById('open-promo-item-modal-btn');
  if (openPromoItemBtn) {
    openPromoItemBtn.addEventListener('click', function () {
      document.getElementById('promo-item-modal-title').textContent = 'Tambah Item Promo Tematik';
      document.getElementById('edit-promo-item-id').value = '';
      selectedPromoItemFile = null;
      if (promoItemUploadLabel) promoItemUploadLabel.textContent = 'Pilih gambar dari perangkat';
      promoItemForm.reset();
      document.getElementById('pitem-category-input').value = 'Top Up';
      document.getElementById('pitem-sold-input').value = '500+ terjual';
      document.getElementById('pitem-rating-input').value = '4.9';
      document.getElementById('pitem-link-input').value = 'game.html?game=mobile-legends';
      document.getElementById('pitem-active-checkbox').checked = true;
      promoItemModal.classList.add('open');
    });
  }

  const closePromoItemBtn = document.getElementById('close-promo-item-modal');
  if (closePromoItemBtn) {
    closePromoItemBtn.addEventListener('click', function () {
      promoItemModal.classList.remove('open');
    });
  }

  if (promoItemForm) {
    promoItemForm.addEventListener('submit', async function (e) {
      e.preventDefault();
      const saveBtn = document.getElementById('save-promo-item-btn');
      const editId = document.getElementById('edit-promo-item-id').value;
      const existingObj = promoItemsList.find(item => String(item.id) === String(editId));

      saveBtn.disabled = true;
      saveBtn.textContent = 'Menyimpan...';

      const imageUrl = await resolvePromoItemImageUrl(existingObj ? existingObj.image_url : '');
      const payload = {
        category_label: document.getElementById('pitem-category-input').value.trim() || 'Top Up',
        title: document.getElementById('pitem-title-input').value.trim(),
        price: Number(document.getElementById('pitem-price-input').value || 0),
        sold_text: document.getElementById('pitem-sold-input').value.trim() || '500+ terjual',
        rating: document.getElementById('pitem-rating-input').value.trim() || '4.9',
        target_url: document.getElementById('pitem-link-input').value.trim() || '#katalog-topup',
        image_url: imageUrl,
        is_active: document.getElementById('pitem-active-checkbox').checked
      };

      const res = editId
        ? await sb.from('promo_items').update(payload).eq('id', editId)
        : await sb.from('promo_items').insert([payload]);

      saveBtn.disabled = false;
      saveBtn.textContent = 'Simpan Item Promo';

      if (res.error) {
        showStatus('error', 'error', 'Gagal menyimpan item promo: ' + res.error.message);
        return;
      }

      promoItemModal.classList.remove('open');
      showStatus('success', 'check_circle', 'Kartu item promo tematik berhasil disimpan.');
      await loadPromoItems();
    });
  }

  const promoItemListEl = document.getElementById('promo-item-list');
  if (promoItemListEl) {
    promoItemListEl.addEventListener('click', async function (e) {
      const editBtn = e.target.closest('[data-edit-pitem]');
      const delBtn = e.target.closest('[data-delete-pitem]');

      if (editBtn) {
        const item = promoItemsList.find(p => String(p.id) === editBtn.getAttribute('data-edit-pitem'));
        if (!item) return;
        document.getElementById('promo-item-modal-title').textContent = 'Edit Item Promo Tematik';
        document.getElementById('edit-promo-item-id').value = item.id;
        selectedPromoItemFile = null;
        if (promoItemUploadLabel) promoItemUploadLabel.textContent = 'Pilih gambar baru (kosongkan jika tetap)';
        document.getElementById('pitem-category-input').value = item.category_label || 'Top Up';
        document.getElementById('pitem-title-input').value = item.title || '';
        document.getElementById('pitem-price-input').value = item.price || 0;
        document.getElementById('pitem-sold-input').value = item.sold_text || '';
        document.getElementById('pitem-rating-input').value = item.rating || '4.9';
        document.getElementById('pitem-link-input').value = item.target_url || '';
        document.getElementById('pitem-image-url-input').value = item.image_url || '';
        document.getElementById('pitem-active-checkbox').checked = item.is_active !== false;
        promoItemModal.classList.add('open');
        return;
      }

      if (delBtn) {
        const id = delBtn.getAttribute('data-delete-pitem');
        if (!confirm('Hapus item promo tematik ini?')) return;
        const { error } = await sb.from('promo_items').delete().eq('id', id);
        if (error) {
          showStatus('error', 'error', 'Gagal menghapus item promo: ' + error.message);
          return;
        }
        showStatus('success', 'check_circle', 'Item promo berhasil dihapus.');
        await loadPromoItems();
      }
    });
  }

  // Inisialisasi
  (async function init() {
    const adminUser = await guardAdmin();
    if (!adminUser) return;
    await Promise.all([
      loadGames(),
      loadBanners(),
      loadPromoEvent(),
      loadPromoItems()
    ]);
  })();
})();
