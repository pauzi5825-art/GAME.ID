(function () {
  const sb = window.GameIDApi && (window.GameIDApi.client || window.GameIDApi.supabase);

  document.documentElement.removeAttribute('data-theme');
  try { localStorage.removeItem('gameid_theme'); } catch (e) {}

  const CATEGORY_LABELS = {
    'populer': 'Populer',
    'top-up': 'Top Up Game',
    'voucher': 'Gift Card & Voucher',
    'e-wallet': 'E-Wallet',
    'item': 'Item',
    'koin': 'Koin',
    'joki': 'Joki'
  };

  const PAYMENT_TYPE_LABELS = {
    'qris': 'QRIS',
    'ewallet': 'E-Wallet',
    'bank': 'Transfer Bank',
    'retail': 'Gerai Retail'
  };

  const GROUP_LABELS = {
    'membership': 'Membership & Pass',
    'diamonds': 'Diamonds & Nominal Top Up',
    'voucher': 'Voucher & Gift Card',
    'other': 'Item & Layanan Lainnya'
  };

  function getCategoryLabel(cat) {
    return CATEGORY_LABELS[cat] || 'Top Up Game';
  }

  function getPaymentTypeLabel(type) {
    return PAYMENT_TYPE_LABELS[type] || 'E-Wallet';
  }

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

  function classifyItemGroup(product) {
    const explicitGroup = String((product && (product.item_group || product.group || product.nominal_group)) || '').toLowerCase().trim();
    if (explicitGroup === 'membership' || explicitGroup === 'diamonds' || explicitGroup === 'voucher' || explicitGroup === 'other') {
      return explicitGroup;
    }

    const name = String((product && product.name) || '').toLowerCase();
    const cat = String((product && product.category) || '').toLowerCase();

    if (/\b(membership|weekly|monthly|pass|starlight|welkin|bundle)\b/i.test(name)) {
      return 'membership';
    }
    if (cat === 'voucher' || /\b(voucher|gift\s*card|kode\s*redeem)\b/i.test(name)) {
      return 'voucher';
    }
    if (cat === 'item' || cat === 'joki') {
      return 'other';
    }
    return 'diamonds';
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

  function setSubmitBusy(form, submitter, isBusy) {
    const btn = submitter || (form && form.querySelector('button[type="submit"]'));
    if (!btn) return;
    if (isBusy) {
      if (!btn.dataset.origLabel) btn.dataset.origLabel = btn.textContent;
      btn.disabled = true;
      btn.textContent = 'Menyimpan...';
    } else {
      btn.disabled = false;
      if (btn.dataset.origLabel) btn.textContent = btn.dataset.origLabel;
    }
  }

  async function guardAdmin() {
    if (!sb) {
      window.location.href = 'login.html';
      return null;
    }
    const { data: sessionData } = await sb.auth.getSession();
    let user = sessionData && sessionData.session && sessionData.session.user;

    if (!user) {
      const { data, error } = await sb.auth.getUser();
      if (error || !data || !data.user) {
        window.location.href = 'login.html';
        return null;
      }
      user = data.user;
    }

    let isAdmin = user.user_metadata && user.user_metadata.role === 'admin';
    if (!isAdmin) {
      const { data: prof } = await sb.from('profiles').select('role').eq('id', user.id).single();
      isAdmin = prof && prof.role === 'admin';
    }
    if (!isAdmin) {
      await sb.auth.signOut();
      window.location.href = 'login.html';
      return null;
    }
    return user;
  }

  const logoutBtn = document.getElementById('btn-logout');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', async function () {
      if (sb) await sb.auth.signOut();
      window.location.href = 'login.html';
    });
  }

  function compressImage(file, maxSide, quality) {
    return new Promise(function (resolve, reject) {
      const objectUrl = URL.createObjectURL(file);
      const img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(objectUrl);
        let w = img.width;
        let h = img.height;
        if (w > maxSide || h > maxSide) {
          if (w > h) {
            h = Math.round((h * maxSide) / w);
            w = maxSide;
          } else {
            w = Math.round((w * maxSide) / h);
            h = maxSide;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);

        canvas.toBlob(function (blob) {
          if (blob) {
            resolve({ blob: blob, dataUrl: null });
          } else {
            resolve({ blob: null, dataUrl: canvas.toDataURL('image/webp', quality) });
          }
        }, 'image/webp', quality);
      };
      img.onerror = function (err) {
        URL.revokeObjectURL(objectUrl);
        reject(err);
      };
      img.src = objectUrl;
    });
  }

  let cachedWorkingBucket = null;

  async function uploadImageToStorage(file, prefix, maxSide) {
    const targetSide = maxSide || 720;
    const isSvg = file.type === 'image/svg+xml' || /\.svg$/i.test(file.name);
    let uploadBody = file;
    let ext = (file.name.split('.').pop() || 'webp').toLowerCase();
    let contentType = file.type || 'image/webp';
    let fallbackDataUrl = null;

    if (!isSvg) {
      const compressed = await compressImage(file, targetSide, 0.8);
      if (compressed.blob) {
        uploadBody = compressed.blob;
        ext = 'webp';
        contentType = 'image/webp';
      } else if (compressed.dataUrl) {
        fallbackDataUrl = compressed.dataUrl;
      }
    }

    const filePath = (prefix || 'asset') + '-' + Date.now() + '.' + ext;
    const buckets = cachedWorkingBucket
      ? [cachedWorkingBucket]
      : ['game-posters', 'banners', 'promo-banners', 'payment-assets'];

    for (const bucketName of buckets) {
      const { error: uploadErr } = await sb.storage
        .from(bucketName)
        .upload(filePath, uploadBody, { contentType: contentType, upsert: true });

      if (!uploadErr) {
        cachedWorkingBucket = bucketName;
        const { data: pub } = sb.storage.from(bucketName).getPublicUrl(filePath);
        if (pub && pub.publicUrl) return pub.publicUrl;
      }
    }

    if (fallbackDataUrl) return fallbackDataUrl;
    const smallFallback = await compressImage(file, Math.min(targetSide, 480), 0.72);
    if (smallFallback.dataUrl) return smallFallback.dataUrl;

    return await new Promise(function (resolve, reject) {
      const r = new FileReader();
      r.onload = function () { resolve(r.result); };
      r.onerror = reject;
      r.readAsDataURL(smallFallback.blob || file);
    });
  }

  // =========================================================
  // BANNER PROMO UTAMA
  // =========================================================
  let promoTableName = 'banners';
  let heroBannersList = [];

  async function fetchHeroBanners() {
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

  async function loadHeroBanners() {
    const { rows, error } = await fetchHeroBanners();
    if (error) {
      heroBannersList = [];
      renderHeroBanners();
      return;
    }

    heroBannersList = rows.filter(function (r) {
      const sec = String(r.section || r.type || r.promo_type || '').toLowerCase();
      return !sec || sec === 'hero' || sec === 'main' || sec === 'utama';
    });

    renderHeroBanners();
  }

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
      const isActive = b.is_active !== false;

      const coverHtml = imgUrl
        ? `<img src="${imgUrl}" alt="${b.title || 'Banner Utama'}">`
        : `<span class="banner-empty-tag"><span class="material-symbols-outlined icon-sm">image</span> Banner Kosong</span>`;

      return `
        <article class="banner-item">
          <div class="banner-cover">
            ${coverHtml}
          </div>
          <div class="banner-body">
            <div class="banner-meta">
              <span class="item-title">${b.title || 'Banner Promo Utama'}</span>
              <span class="body-sm">Tujuan Klik: <strong>${b.target_url || '#katalog-topup'}</strong></span>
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

  let heroMode = 'upload';
  let selectedHeroFile = null;
  let existingHeroUrl = '';
  let heroPreviewObjectUrl = null;

  const heroModal = document.getElementById('hero-modal');
  const heroForm = document.getElementById('hero-form');
  const heroFileInput = document.getElementById('hero-banner-file');
  const heroUrlInput = document.getElementById('hero-banner-url-input');
  const heroUploadLabel = document.getElementById('hero-upload-label');
  const heroPreviewBox = document.getElementById('hero-preview-box');
  const heroPreviewImg = document.getElementById('hero-preview-img');

  function setHeroPreview(src) {
    if (heroPreviewObjectUrl && heroPreviewObjectUrl !== src) {
      URL.revokeObjectURL(heroPreviewObjectUrl);
      heroPreviewObjectUrl = null;
    }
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
    if (file.size > 8 * 1024 * 1024) {
      showStatus('error', 'error', 'Ukuran banner maksimal 8 MB.');
      heroFileInput.value = '';
      return;
    }
    selectedHeroFile = file;
    heroUploadLabel.textContent = file.name;
    const objUrl = URL.createObjectURL(file);
    setHeroPreview(objUrl);
    heroPreviewObjectUrl = objUrl;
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

  async function savePromoRecord(editId, primaryPayload, altPayload) {
    let res = editId
      ? await sb.from(promoTableName).update(primaryPayload).eq('id', editId).select().single()
      : await sb.from(promoTableName).insert([primaryPayload]).select().single();

    if (res.error && /column .* does not exist/i.test(res.error.message)) {
      res = editId
        ? await sb.from(promoTableName).update(altPayload).eq('id', editId).select().single()
        : await sb.from(promoTableName).insert([altPayload]).select().single();
    }

    if (res.error) {
      showStatus('error', 'error', 'Gagal menyimpan ke Supabase: ' + res.error.message);
      return null;
    }
    return res.data;
  }

  heroForm.addEventListener('submit', async function (e) {
    e.preventDefault();
    setSubmitBusy(heroForm, e.submitter, true);

    try {
      const editId = document.getElementById('edit-hero-id').value;
      const titleVal = document.getElementById('hero-title-input').value.trim();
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
        image_url: finalImg,
        target_url: linkVal || '#katalog-topup',
        is_active: isActive
      };

      const savedRow = await savePromoRecord(editId, payload, {
        title: titleVal,
        banner_url: finalImg,
        target_url: linkVal || '#katalog-topup',
        is_active: isActive
      });

      if (savedRow) {
        if (editId) {
          heroBannersList = heroBannersList.map(item => String(item.id) === String(editId) ? savedRow : item);
        } else {
          heroBannersList.unshift(savedRow);
        }
        renderHeroBanners();
        heroModal.classList.remove('open');
        showStatus('success', 'check_circle', 'Banner promo utama berhasil disimpan.');
      }
    } catch (err) {
      showStatus('error', 'error', 'Terjadi kesalahan: ' + (err && err.message ? err.message : 'Gagal memproses gambar.'));
    } finally {
      setSubmitBusy(heroForm, e.submitter, false);
    }
  });

  // =========================================================
  // METODE PEMBAYARAN & LOGO E-WALLET
  // =========================================================
  let paymentMethodsList = [];
  let payLogoMode = 'upload';
  let selectedPayLogoFile = null;
  let existingPayLogoUrl = '';
  let payLogoObjectUrl = null;

  let qrisImgMode = 'upload';
  let selectedQrisImgFile = null;
  let existingQrisImgUrl = '';
  let qrisImgObjectUrl = null;

  const paymentModal = document.getElementById('payment-modal');
  const paymentForm = document.getElementById('payment-form');
  const paymentTypeInput = document.getElementById('payment-type-input');
  const qrisFieldWrap = document.getElementById('qris-image-field-wrap');

  const payLogoFileInput = document.getElementById('payment-logo-file');
  const payLogoUrlInput = document.getElementById('payment-logo-url-input');
  const payLogoUploadLabel = document.getElementById('paylogo-upload-label');
  const payLogoPreviewBox = document.getElementById('paylogo-preview-box');
  const payLogoPreviewImg = document.getElementById('paylogo-preview-img');

  const qrisImgFileInput = document.getElementById('payment-qris-file');
  const qrisImgUrlInput = document.getElementById('payment-qris-url-input');
  const qrisImgUploadLabel = document.getElementById('qrisimg-upload-label');
  const qrisImgPreviewBox = document.getElementById('qrisimg-preview-box');
  const qrisImgPreviewImg = document.getElementById('qrisimg-preview-img');

  function toggleQrisSection() {
    const isQris = paymentTypeInput.value === 'qris';
    qrisFieldWrap.classList.toggle('hidden', !isQris);
  }

  paymentTypeInput.addEventListener('change', toggleQrisSection);

  function setPayLogoPreview(src) {
    if (payLogoObjectUrl && payLogoObjectUrl !== src) {
      URL.revokeObjectURL(payLogoObjectUrl);
      payLogoObjectUrl = null;
    }
    if (src) {
      payLogoPreviewImg.src = src;
      payLogoPreviewBox.classList.remove('hidden');
    } else {
      payLogoPreviewImg.src = '';
      payLogoPreviewBox.classList.add('hidden');
    }
  }

  function switchPayLogoMode(mode) {
    payLogoMode = mode;
    document.querySelectorAll('[data-paylogo-mode]').forEach(tab => {
      tab.classList.toggle('active', tab.getAttribute('data-paylogo-mode') === mode);
    });
    document.getElementById('paylogo-upload-panel').classList.toggle('hidden', mode !== 'upload');
    document.getElementById('paylogo-url-panel').classList.toggle('hidden', mode !== 'url');
  }

  document.querySelectorAll('[data-paylogo-mode]').forEach(tab => {
    tab.addEventListener('click', () => switchPayLogoMode(tab.getAttribute('data-paylogo-mode')));
  });

  payLogoFileInput.addEventListener('change', function () {
    const file = payLogoFileInput.files && payLogoFileInput.files[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      showStatus('error', 'error', 'Ukuran logo maksimal 5 MB.');
      payLogoFileInput.value = '';
      return;
    }
    selectedPayLogoFile = file;
    payLogoUploadLabel.textContent = file.name;
    const objUrl = URL.createObjectURL(file);
    setPayLogoPreview(objUrl);
    payLogoObjectUrl = objUrl;
  });

  payLogoUrlInput.addEventListener('input', function () {
    selectedPayLogoFile = null;
    existingPayLogoUrl = payLogoUrlInput.value.trim();
    setPayLogoPreview(existingPayLogoUrl);
  });

  document.getElementById('clear-paylogo-btn').addEventListener('click', function () {
    selectedPayLogoFile = null;
    existingPayLogoUrl = '';
    payLogoFileInput.value = '';
    payLogoUrlInput.value = '';
    payLogoUploadLabel.textContent = 'Pilih logo e-wallet/bank (PNG / WEBP / SVG)';
    setPayLogoPreview('');
  });

  function setQrisImgPreview(src) {
    if (qrisImgObjectUrl && qrisImgObjectUrl !== src) {
      URL.revokeObjectURL(qrisImgObjectUrl);
      qrisImgObjectUrl = null;
    }
    if (src) {
      qrisImgPreviewImg.src = src;
      qrisImgPreviewBox.classList.remove('hidden');
    } else {
      qrisImgPreviewImg.src = '';
      qrisImgPreviewBox.classList.add('hidden');
    }
  }

  function switchQrisImgMode(mode) {
    qrisImgMode = mode;
    document.querySelectorAll('[data-qrisimg-mode]').forEach(tab => {
      tab.classList.toggle('active', tab.getAttribute('data-qrisimg-mode') === mode);
    });
    document.getElementById('qrisimg-upload-panel').classList.toggle('hidden', mode !== 'upload');
    document.getElementById('qrisimg-url-panel').classList.toggle('hidden', mode !== 'url');
  }

  document.querySelectorAll('[data-qrisimg-mode]').forEach(tab => {
    tab.addEventListener('click', () => switchQrisImgMode(tab.getAttribute('data-qrisimg-mode')));
  });

  qrisImgFileInput.addEventListener('change', function () {
    const file = qrisImgFileInput.files && qrisImgFileInput.files[0];
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      showStatus('error', 'error', 'Ukuran gambar QRIS maksimal 8 MB.');
      qrisImgFileInput.value = '';
      return;
    }
    selectedQrisImgFile = file;
    qrisImgUploadLabel.textContent = file.name;
    const objUrl = URL.createObjectURL(file);
    setQrisImgPreview(objUrl);
    qrisImgObjectUrl = objUrl;
  });

  qrisImgUrlInput.addEventListener('input', function () {
    selectedQrisImgFile = null;
    existingQrisImgUrl = qrisImgUrlInput.value.trim();
    setQrisImgPreview(existingQrisImgUrl);
  });

  document.getElementById('clear-qrisimg-btn').addEventListener('click', function () {
    selectedQrisImgFile = null;
    existingQrisImgUrl = '';
    qrisImgFileInput.value = '';
    qrisImgUrlInput.value = '';
    qrisImgUploadLabel.textContent = 'Upload gambar QRIS statis (JPG / PNG / WEBP)';
    setQrisImgPreview('');
  });

  function openPaymentModal(item) {
    paymentForm.reset();
    selectedPayLogoFile = null;
    selectedQrisImgFile = null;
    payLogoUploadLabel.textContent = 'Pilih logo e-wallet/bank (PNG / WEBP / SVG)';
    qrisImgUploadLabel.textContent = 'Upload gambar QRIS statis (JPG / PNG / WEBP)';
    switchPayLogoMode('upload');
    switchQrisImgMode('upload');

    if (item) {
      document.getElementById('payment-modal-title').textContent = 'Edit Metode Pembayaran';
      document.getElementById('edit-payment-id').value = item.id;
      document.getElementById('payment-name-input').value = item.name || '';
      paymentTypeInput.value = item.type || 'ewallet';
      document.getElementById('payment-number-input').value = item.account_number || '';
      document.getElementById('payment-holder-input').value = item.account_name || '';
      document.getElementById('payment-fee-input').value = item.admin_fee || 0;
      document.getElementById('payment-order-input').value = item.sort_order || 1;
      document.getElementById('payment-active-checkbox').checked = item.is_active !== false;

      existingPayLogoUrl = item.logo_url || '';
      payLogoUrlInput.value = existingPayLogoUrl;
      setPayLogoPreview(existingPayLogoUrl);

      existingQrisImgUrl = item.qris_image_url || '';
      qrisImgUrlInput.value = existingQrisImgUrl;
      setQrisImgPreview(existingQrisImgUrl);
    } else {
      document.getElementById('payment-modal-title').textContent = 'Tambah Metode Pembayaran';
      document.getElementById('edit-payment-id').value = '';
      paymentTypeInput.value = 'ewallet';
      document.getElementById('payment-fee-input').value = 0;
      document.getElementById('payment-order-input').value = paymentMethodsList.length + 1;
      document.getElementById('payment-active-checkbox').checked = true;

      existingPayLogoUrl = '';
      existingQrisImgUrl = '';
      setPayLogoPreview('');
      setQrisImgPreview('');
    }

    toggleQrisSection();
    paymentModal.classList.add('open');
  }

  document.getElementById('open-payment-modal-btn').addEventListener('click', () => openPaymentModal(null));
  document.getElementById('inline-add-payment-btn').addEventListener('click', () => openPaymentModal(null));
  document.getElementById('close-payment-modal').addEventListener('click', () => paymentModal.classList.remove('open'));

  async function loadPaymentMethods() {
    const listEl = document.getElementById('payment-method-list');
    if (!listEl) return;

    const { data, error } = await sb
      .from('payment_methods')
      .select('*')
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true });

    if (error) {
      listEl.innerHTML = `
        <div class="empty-state">
          <span class="material-symbols-outlined empty-icon" aria-hidden="true">warning</span>
          <p class="body-md">Tabel payment_methods belum siap: ${error.message}</p>
        </div>
      `;
      return;
    }

    paymentMethodsList = data || [];
    renderPaymentMethods();
  }

  function renderPaymentMethods() {
    const listEl = document.getElementById('payment-method-list');
    if (paymentMethodsList.length === 0) {
      listEl.innerHTML = `
        <div class="empty-state">
          <span class="material-symbols-outlined empty-icon" aria-hidden="true">account_balance_wallet</span>
          <p class="body-md">Belum ada metode pembayaran. Klik "Tambah Metode" untuk menambahkan QRIS atau E-Wallet.</p>
        </div>
      `;
      return;
    }

    listEl.innerHTML = paymentMethodsList.map(function (pm) {
      const isActive = pm.is_active !== false;
      const logoHtml = pm.logo_url
        ? `<img src="${pm.logo_url}" alt="${pm.name}" style="width:36px;height:36px;object-fit:contain;border-radius:8px;background:#fff;padding:3px;border:1px solid var(--outline);">`
        : `<span class="material-symbols-outlined" style="font-size:22px;color:var(--primary);">${pm.type === 'qris' ? 'qr_code_2' : 'account_balance_wallet'}</span>`;

      const detailText = pm.type === 'qris'
        ? (pm.qris_image_url ? 'QRIS Siap Scan' : 'QRIS (Belum ada gambar QR)')
        : `${pm.account_number || 'Tanpa nomor'}${pm.account_name ? ' • a.n. ' + pm.account_name : ''}`;

      const feeText = Number(pm.admin_fee || 0) > 0 ? ` • Admin +${formatRupiah(pm.admin_fee)}` : '';

      return `
        <div class="product-item">
          <div style="display:flex;align-items:center;gap:12px;">
            <div style="width:40px;height:40px;display:flex;align-items:center;justify-content:center;flex-shrink:0;">
              ${logoHtml}
            </div>
            <div class="product-meta">
              <span class="item-title">${pm.name}</span>
              <span class="body-sm"><strong>${getPaymentTypeLabel(pm.type)}</strong> • ${detailText}${feeText}</span>
              <span class="stock-badge ${isActive ? 'active' : 'inactive'}">${isActive ? 'Aktif' : 'Nonaktif'}</span>
            </div>
          </div>
          <div class="item-actions">
            <button type="button" class="mini-btn" data-toggle-pay="${pm.id}" title="Aktif / Nonaktifkan">
              <span class="material-symbols-outlined icon-sm">${isActive ? 'visibility' : 'visibility_off'}</span>
            </button>
            <button type="button" class="mini-btn" data-edit-pay="${pm.id}" title="Edit Metode & Logo">
              <span class="material-symbols-outlined icon-sm">edit</span>
            </button>
            <button type="button" class="mini-btn danger" data-delete-pay="${pm.id}" title="Hapus Metode">
              <span class="material-symbols-outlined icon-sm">delete</span>
            </button>
          </div>
        </div>
      `;
    }).join('');
  }

  paymentForm.addEventListener('submit', async function (e) {
    e.preventDefault();
    setSubmitBusy(paymentForm, e.submitter, true);

    try {
      const editId = document.getElementById('edit-payment-id').value;
      const nameVal = document.getElementById('payment-name-input').value.trim();
      const typeVal = paymentTypeInput.value || 'ewallet';
      const numberVal = document.getElementById('payment-number-input').value.trim();
      const holderVal = document.getElementById('payment-holder-input').value.trim();
      const feeVal = Number(document.getElementById('payment-fee-input').value || 0);
      const orderVal = Number(document.getElementById('payment-order-input').value || 1);
      const isActive = document.getElementById('payment-active-checkbox').checked;

      let finalLogoUrl = existingPayLogoUrl || null;
      if (payLogoMode === 'url') {
        finalLogoUrl = payLogoUrlInput.value.trim() || null;
      } else if (selectedPayLogoFile) {
        finalLogoUrl = await uploadImageToStorage(selectedPayLogoFile, 'paylogo-' + makeSlug(nameVal), 320);
      }

      let finalQrisUrl = null;
      if (typeVal === 'qris') {
        finalQrisUrl = existingQrisImgUrl || null;
        if (qrisImgMode === 'url') {
          finalQrisUrl = qrisImgUrlInput.value.trim() || null;
        } else if (selectedQrisImgFile) {
          finalQrisUrl = await uploadImageToStorage(selectedQrisImgFile, 'qris-' + makeSlug(nameVal), 720);
        }
      }

      const payload = {
        name: nameVal,
        type: typeVal,
        account_number: numberVal || null,
        account_name: holderVal || null,
        logo_url: finalLogoUrl,
        qris_image_url: finalQrisUrl,
        admin_fee: feeVal,
        sort_order: orderVal,
        is_active: isActive
      };

      const res = editId
        ? await sb.from('payment_methods').update(payload).eq('id', editId).select().single()
        : await sb.from('payment_methods').insert([payload]).select().single();

      if (res.error) {
        showStatus('error', 'error', 'Gagal menyimpan metode pembayaran: ' + res.error.message);
        return;
      }

      if (editId && res.data) {
        paymentMethodsList = paymentMethodsList.map(item => String(item.id) === String(editId) ? res.data : item);
      } else if (res.data) {
        paymentMethodsList.push(res.data);
      }
      paymentMethodsList.sort((a, b) => Number(a.sort_order || 1) - Number(b.sort_order || 1));
      renderPaymentMethods();

      paymentModal.classList.remove('open');
      showStatus('success', 'check_circle', 'Metode pembayaran & logo berhasil disimpan.');
    } catch (err) {
      showStatus('error', 'error', 'Terjadi kesalahan: ' + (err && err.message ? err.message : 'Gagal menyimpan metode.'));
    } finally {
      setSubmitBusy(paymentForm, e.submitter, false);
    }
  });

  document.querySelector('.main-content').addEventListener('click', async function (e) {
    const editHeroBtn = e.target.closest('[data-edit-hero]');
    if (editHeroBtn) {
      const item = heroBannersList.find(x => String(x.id) === editHeroBtn.getAttribute('data-edit-hero'));
      if (item) openHeroModal(item);
      return;
    }

    const toggleBtn = e.target.closest('[data-toggle-promo]');
    if (toggleBtn) {
      const id = toggleBtn.getAttribute('data-toggle-promo');
      const item = heroBannersList.find(x => String(x.id) === id);
      if (!item) return;
      const nextState = item.is_active === false;
      item.is_active = nextState;
      renderHeroBanners();
      await sb.from(promoTableName).update({ is_active: nextState }).eq('id', item.id);
      return;
    }

    const delBtn = e.target.closest('[data-delete-promo]');
    if (delBtn) {
      const id = delBtn.getAttribute('data-delete-promo');
      if (!confirm('Hapus banner utama ini secara permanen?')) return;
      const { error } = await sb.from(promoTableName).delete().eq('id', id);
      if (error) {
        showStatus('error', 'error', 'Gagal menghapus: ' + error.message);
        return;
      }
      heroBannersList = heroBannersList.filter(x => String(x.id) !== String(id));
      renderHeroBanners();
      showStatus('success', 'check_circle', 'Banner utama berhasil dihapus.');
      return;
    }

    const editPayBtn = e.target.closest('[data-edit-pay]');
    if (editPayBtn) {
      const pm = paymentMethodsList.find(x => String(x.id) === editPayBtn.getAttribute('data-edit-pay'));
      if (pm) openPaymentModal(pm);
      return;
    }

    const togglePayBtn = e.target.closest('[data-toggle-pay]');
    if (togglePayBtn) {
      const id = togglePayBtn.getAttribute('data-toggle-pay');
      const pm = paymentMethodsList.find(x => String(x.id) === id);
      if (!pm) return;
      const nextState = pm.is_active === false;
      pm.is_active = nextState;
      renderPaymentMethods();
      await sb.from('payment_methods').update({ is_active: nextState }).eq('id', pm.id);
      return;
    }

    const delPayBtn = e.target.closest('[data-delete-pay]');
    if (delPayBtn) {
      const id = delPayBtn.getAttribute('data-delete-pay');
      if (!confirm('Hapus metode pembayaran ini secara permanen?')) return;
      const { error } = await sb.from('payment_methods').delete().eq('id', id);
      if (error) {
        showStatus('error', 'error', 'Gagal menghapus metode: ' + error.message);
        return;
      }
      paymentMethodsList = paymentMethodsList.filter(x => String(x.id) !== String(id));
      renderPaymentMethods();
      showStatus('success', 'check_circle', 'Metode pembayaran berhasil dihapus.');
    }
  });

  // =========================================================
  // LAYANAN & KATEGORI (TERMASUK POPULER & E-WALLET)
  // =========================================================
  let posterMode = 'upload';
  let selectedPosterFile = null;
  let existingPosterUrl = '';
  let posterObjectUrl = null;

  const bannerFileInput2 = document.getElementById('game-banner-file');
  const bannerUrlInput = document.getElementById('game-banner-input');
  const uploadFileLabel = document.getElementById('upload-file-label');
  const previewBox = document.getElementById('poster-preview-box');
  const previewImg = document.getElementById('poster-preview-img');
  const clearPosterBtn = document.getElementById('clear-poster-btn');

  function setPosterPreview(src) {
    if (posterObjectUrl && posterObjectUrl !== src) {
      URL.revokeObjectURL(posterObjectUrl);
      posterObjectUrl = null;
    }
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
    if (file.size > 8 * 1024 * 1024) {
      showStatus('error', 'error', 'Ukuran gambar maksimal 8 MB.');
      bannerFileInput2.value = '';
      return;
    }
    selectedPosterFile = file;
    uploadFileLabel.textContent = file.name;
    const objUrl = URL.createObjectURL(file);
    setPosterPreview(objUrl);
    posterObjectUrl = objUrl;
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
  let activeCategoryFilter = 'all';

  function isPopularGame(g) {
    return g && (g.is_popular === true || g.category === 'populer');
  }

  document.querySelectorAll('[data-filter-cat]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      activeCategoryFilter = btn.getAttribute('data-filter-cat') || 'all';
      document.querySelectorAll('[data-filter-cat]').forEach(function (b) {
        b.classList.toggle('active', b === btn);
      });
      renderGames();
    });
  });

  async function loadGames() {
    const { data, error } = await sb.from('games').select('*').order('name', { ascending: true });
    if (error) {
      showStatus('error', 'error', 'Gagal memuat daftar layanan: ' + error.message);
      return;
    }
    gamesList = data || [];
    document.getElementById('games-count-label').textContent = gamesList.length + ' layanan';

    if (gamesList.length > 0 && !gamesList.some(g => String(g.id) === String(selectedGameId))) {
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
    document.getElementById('games-count-label').textContent = gamesList.length + ' layanan';

    const filteredGames = activeCategoryFilter === 'all'
      ? gamesList
      : activeCategoryFilter === 'populer'
        ? gamesList.filter(g => isPopularGame(g))
        : gamesList.filter(g => (g.category || 'top-up') === activeCategoryFilter);

    if (filteredGames.length === 0) {
      listEl.innerHTML = `
        <div class="empty-state">
          <span class="material-symbols-outlined empty-icon" aria-hidden="true">sports_esports</span>
          <p class="body-md">Belum ada layanan pada kategori ini. Klik "Tambah Layanan" untuk membuat baru.</p>
        </div>
      `;
      addProdBtn.disabled = gamesList.length === 0;
      return;
    }

    addProdBtn.disabled = false;
    listEl.innerHTML = filteredGames.map(function (g) {
      const isSelected = String(g.id) === String(selectedGameId);
      const thumbHtml = g.banner_url
        ? `<img src="${g.banner_url}" alt="${g.name}" loading="lazy">`
        : '<span class="material-symbols-outlined">sports_esports</span>';

      const baseCat = (g.category && g.category !== 'populer') ? g.category : 'top-up';
      const popBadge = isPopularGame(g) ? ' • <strong>Populer</strong>' : '';

      return `
        <div class="game-item ${isSelected ? 'selected' : ''}" data-select-game="${g.id}">
          <div class="game-item-left">
            <div class="game-thumb">${thumbHtml}</div>
            <div class="game-text">
              <span class="item-title">${g.name}</span>
              <span class="body-sm"><strong>${getCategoryLabel(baseCat)}</strong>${popBadge} • ${g.requires_zone === false ? 'Tanpa Zone' : 'ID + Zone'}</span>
            </div>
          </div>
          <div class="item-actions">
            <button type="button" class="mini-btn" data-edit-game="${g.id}" title="Edit Layanan & Kategori" aria-label="Edit ${g.name}">
              <span class="material-symbols-outlined icon-sm">edit</span>
            </button>
            <button type="button" class="mini-btn danger" data-delete-game="${g.id}" title="Hapus Layanan" aria-label="Hapus ${g.name}">
              <span class="material-symbols-outlined icon-sm">delete</span>
            </button>
          </div>
        </div>
      `;
    }).join('');
  }

  function renderSingleProductCard(p) {
    const active = p.is_active !== false;
    const explicitLabel = p.item_group && GROUP_LABELS[p.item_group] ? ' • ' + GROUP_LABELS[p.item_group] : '';
    return `
      <div class="product-item">
        <div class="product-meta">
          <span class="item-title">${p.name}</span>
          <span class="body-sm">${getCategoryLabel(p.category)}${explicitLabel}</span>
          <span class="product-price tabular-nums">${formatRupiah(p.price)}</span>
          <span class="stock-badge ${active ? 'active' : 'inactive'}">${active ? 'Tersedia' : 'Kosong / Nonaktif'}</span>
        </div>
        <div class="item-actions">
          <button type="button" class="mini-btn" data-toggle-prod="${p.id}" title="Ubah Status Stok">
            <span class="material-symbols-outlined icon-sm">${active ? 'visibility' : 'visibility_off'}</span>
          </button>
          <button type="button" class="mini-btn" data-edit-prod="${p.id}" title="Edit Item & Kategori">
            <span class="material-symbols-outlined icon-sm">edit</span>
          </button>
          <button type="button" class="mini-btn danger" data-delete-prod="${p.id}" title="Hapus Item">
            <span class="material-symbols-outlined icon-sm">delete</span>
          </button>
        </div>
      </div>
    `;
  }

  function renderProductsList() {
    const prodEl = document.getElementById('product-list');
    if (productsList.length === 0) {
      prodEl.innerHTML = `
        <div class="empty-state">
          <span class="material-symbols-outlined empty-icon" aria-hidden="true">sell</span>
          <p class="body-md">Belum ada item/nominal harga untuk layanan ini. Klik "Tambah Item" untuk menambah.</p>
        </div>
      `;
      return;
    }

    const grouped = {
      membership: [],
      diamonds: [],
      voucher: [],
      other: []
    };

    productsList.forEach(function (p) {
      const bucket = classifyItemGroup(p);
      grouped[bucket].push(p);
    });

    const sections = [
      { key: 'membership', title: 'Membership & Pass' },
      { key: 'diamonds', title: 'Diamonds & Nominal Top Up' },
      { key: 'voucher', title: 'Voucher & Gift Card' },
      { key: 'other', title: 'Item & Layanan Lainnya' }
    ].filter(function (sec) {
      return grouped[sec.key].length > 0;
    });

    prodEl.innerHTML = sections.map(function (sec) {
      const items = grouped[sec.key];
      return `
        <div style="grid-column:1 / -1;display:flex;flex-direction:column;gap:10px;margin-top:4px;">
          <div style="display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid var(--outline);padding-bottom:6px;">
            <span class="title-md" style="font-size:14px;">${sec.title}</span>
            <span class="body-sm tabular-nums">${items.length} item</span>
          </div>
          <div class="product-list">
            ${items.map(renderSingleProductCard).join('')}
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
          <p class="body-md">Belum ada layanan dipilih.</p>
        </div>
      `;
      return;
    }

    const activeGame = gamesList.find(g => String(g.id) === String(selectedGameId));
    const displayCat = activeGame && activeGame.category === 'populer' ? 'top-up' : (activeGame && activeGame.category);
    subEl.textContent = 'Layanan: ' + (activeGame ? activeGame.name + ' [' + getCategoryLabel(displayCat) + (isPopularGame(activeGame) ? ' + Populer' : '') + ']' : '-');

    const { data, error } = await sb
      .from('products')
      .select('*')
      .eq('game_id', selectedGameId)
      .order('price', { ascending: true });

    if (error) {
      showStatus('error', 'error', 'Gagal memuat item/nominal: ' + error.message);
      return;
    }

    productsList = data || [];
    renderProductsList();
  }

  const gameModal = document.getElementById('game-modal');
  const gameForm = document.getElementById('game-form');
  const gameCategoryInput = document.getElementById('game-category-input');
  const gamePopularCheckbox = document.getElementById('game-popular-checkbox');

  gameCategoryInput.addEventListener('change', function () {
    const zoneCb = document.getElementById('game-zone-checkbox');
    if (gameCategoryInput.value === 'voucher' || gameCategoryInput.value === 'e-wallet') {
      zoneCb.checked = false;
    }
  });

  document.getElementById('open-game-modal-btn').addEventListener('click', function () {
    document.getElementById('game-modal-title').textContent = 'Tambah Layanan';
    document.getElementById('edit-game-id').value = '';
    gameForm.reset();

    if (activeCategoryFilter === 'populer') {
      gameCategoryInput.value = 'top-up';
      if (gamePopularCheckbox) gamePopularCheckbox.checked = true;
    } else {
      gameCategoryInput.value = activeCategoryFilter !== 'all' ? activeCategoryFilter : 'top-up';
      if (gamePopularCheckbox) gamePopularCheckbox.checked = false;
    }

    selectedPosterFile = null;
    existingPosterUrl = '';
    uploadFileLabel.textContent = 'Pilih gambar dari perangkat (JPG/PNG/WEBP)';
    setPosterPreview('');
    switchPosterMode('upload');
    document.getElementById('game-zone-checkbox').checked =
      gameCategoryInput.value !== 'voucher' && gameCategoryInput.value !== 'e-wallet';
    gameModal.classList.add('open');
  });

  document.getElementById('close-game-modal').addEventListener('click', function () {
    gameModal.classList.remove('open');
  });

  gameForm.addEventListener('submit', async function (e) {
    e.preventDefault();
    setSubmitBusy(gameForm, e.submitter, true);

    try {
      const editId = document.getElementById('edit-game-id').value;
      const categoryVal = gameCategoryInput.value || 'top-up';
      const isPopularVal = gamePopularCheckbox ? gamePopularCheckbox.checked : false;
      const nameVal = document.getElementById('game-name-input').value.trim();
      const slugVal = makeSlug(document.getElementById('game-slug-input').value.trim() || nameVal);
      const descVal = document.getElementById('game-desc-input').value.trim();
      const requiresZone = document.getElementById('game-zone-checkbox').checked;

      const finalBannerUrl = await resolvePosterUrl(slugVal);
      const basePayload = {
        name: nameVal,
        slug: slugVal,
        category: categoryVal,
        banner_url: finalBannerUrl,
        description: descVal || 'Pengiriman diproses setelah pembayaran terverifikasi.',
        requires_zone: requiresZone
      };

      const fullPayload = Object.assign({}, basePayload, { is_popular: isPopularVal });

      let res = editId
        ? await sb.from('games').update(fullPayload).eq('id', editId).select().single()
        : await sb.from('games').insert([fullPayload]).select().single();

      if (res.error && /column .*is_popular.* does not exist/i.test(res.error.message)) {
        const fallbackPayload = Object.assign({}, basePayload, {
          category: isPopularVal && categoryVal === 'top-up' ? 'populer' : categoryVal
        });
        res = editId
          ? await sb.from('games').update(fallbackPayload).eq('id', editId).select().single()
          : await sb.from('games').insert([fallbackPayload]).select().single();
      }

      if (res.error) {
        showStatus('error', 'error', 'Gagal menyimpan layanan: ' + res.error.message);
        return;
      }

      if (editId) {
        const oldGame = gamesList.find(item => String(item.id) === String(editId));
        const oldCat = (oldGame && oldGame.category) || 'top-up';
        if (oldCat !== categoryVal) {
          await sb.from('products')
            .update({ category: categoryVal })
            .eq('game_id', editId)
            .eq('category', oldCat);
        }
        if (res.data) {
          gamesList = gamesList.map(item => String(item.id) === String(editId) ? res.data : item);
        }
      } else if (res.data) {
        gamesList.push(res.data);
        selectedGameId = res.data.id;
      }

      gamesList.sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'id'));
      renderGames();
      if (!editId || String(selectedGameId) === String(editId)) {
        await loadProductsForSelectedGame();
      }

      gameModal.classList.remove('open');
      showStatus('success', 'check_circle', 'Layanan, kategori & status populer berhasil disimpan.');
    } catch (err) {
      showStatus('error', 'error', 'Terjadi kesalahan: ' + (err && err.message ? err.message : 'Gagal menyimpan layanan.'));
    } finally {
      setSubmitBusy(gameForm, e.submitter, false);
    }
  });

  document.getElementById('game-list').addEventListener('click', async function (e) {
    const editBtn = e.target.closest('[data-edit-game]');
    const delBtn = e.target.closest('[data-delete-game]');
    const card = e.target.closest('[data-select-game]');

    if (editBtn) {
      e.stopPropagation();
      const g = gamesList.find(item => String(item.id) === editBtn.getAttribute('data-edit-game'));
      if (!g) return;
      document.getElementById('game-modal-title').textContent = 'Edit Layanan & Kategori';
      document.getElementById('edit-game-id').value = g.id;
      gameCategoryInput.value = (g.category && g.category !== 'populer') ? g.category : 'top-up';
      if (gamePopularCheckbox) gamePopularCheckbox.checked = isPopularGame(g);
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
      if (!confirm('Hapus layanan ini beserta seluruh item/nominal harganya?')) return;
      await sb.from('products').delete().eq('game_id', id);
      const { error } = await sb.from('games').delete().eq('id', id);
      if (error) {
        showStatus('error', 'error', 'Gagal menghapus layanan: ' + error.message);
        return;
      }
      gamesList = gamesList.filter(g => String(g.id) !== String(id));
      if (String(selectedGameId) === String(id)) {
        selectedGameId = gamesList.length > 0 ? gamesList[0].id : null;
      }
      renderGames();
      await loadProductsForSelectedGame();
      showStatus('success', 'check_circle', 'Layanan berhasil dihapus.');
      return;
    }

    if (card) {
      selectedGameId = card.getAttribute('data-select-game');
      renderGames();
      await loadProductsForSelectedGame();
    }
  });

  // =========================================================
  // MODAL & FORM SIMPAN ITEM / NOMINAL
  // =========================================================
  const productModal = document.getElementById('product-modal');
  const productForm = document.getElementById('product-form');
  const productCategoryInput = document.getElementById('product-category-input');
  const productGroupInput = document.getElementById('product-group-input');

  document.getElementById('open-product-modal-btn').addEventListener('click', function () {
    if (!selectedGameId) return;
    const activeGame = gamesList.find(g => String(g.id) === String(selectedGameId));
    document.getElementById('product-modal-title').textContent = 'Tambah Item / Nominal';
    document.getElementById('edit-product-id').value = '';
    productForm.reset();
    const defaultCat = activeGame && activeGame.category && activeGame.category !== 'populer'
      ? activeGame.category
      : 'top-up';
    productCategoryInput.value = defaultCat;
    if (productGroupInput) productGroupInput.value = 'auto';
    document.getElementById('product-active-checkbox').checked = true;
    productModal.classList.add('open');
  });

  document.getElementById('close-product-modal').addEventListener('click', function () {
    productModal.classList.remove('open');
  });

  productForm.addEventListener('submit', async function (e) {
    e.preventDefault();
    if (!selectedGameId) return;
    setSubmitBusy(productForm, e.submitter, true);

    try {
      const editId = document.getElementById('edit-product-id').value;
      const selectedGroup = productGroupInput ? productGroupInput.value : 'auto';
      const basePayload = {
        game_id: selectedGameId,
        category: productCategoryInput.value || 'top-up',
        name: document.getElementById('product-name-input').value.trim(),
        price: Number(document.getElementById('product-price-input').value),
        is_active: document.getElementById('product-active-checkbox').checked
      };
      const fullPayload = Object.assign({}, basePayload, {
        item_group: selectedGroup === 'auto' ? null : selectedGroup
      });

      let res = editId
        ? await sb.from('products').update(fullPayload).eq('id', editId).select().single()
        : await sb.from('products').insert([fullPayload]).select().single();

      if (res.error && /column .*item_group.* does not exist/i.test(res.error.message)) {
        res = editId
          ? await sb.from('products').update(basePayload).eq('id', editId).select().single()
          : await sb.from('products').insert([basePayload]).select().single();
      }

      if (res.error) {
        showStatus('error', 'error', 'Gagal menyimpan item: ' + res.error.message);
        return;
      }

      if (editId && res.data) {
        productsList = productsList.map(item => String(item.id) === String(editId) ? res.data : item);
      } else if (res.data) {
        productsList.push(res.data);
      }
      productsList.sort((a, b) => Number(a.price || 0) - Number(b.price || 0));
      renderProductsList();

      productModal.classList.remove('open');
      showStatus('success', 'check_circle', 'Item / nominal berhasil disimpan.');
    } catch (err) {
      showStatus('error', 'error', 'Terjadi kesalahan: ' + (err && err.message ? err.message : 'Gagal menyimpan item.'));
    } finally {
      setSubmitBusy(productForm, e.submitter, false);
    }
  });

  document.getElementById('product-list').addEventListener('click', async function (e) {
    const toggleBtn = e.target.closest('[data-toggle-prod]');
    const editBtn = e.target.closest('[data-edit-prod]');
    const delBtn = e.target.closest('[data-delete-prod]');

    if (toggleBtn) {
      const p = productsList.find(item => String(item.id) === toggleBtn.getAttribute('data-toggle-prod'));
      if (!p) return;
      const nextState = p.is_active === false;
      p.is_active = nextState;
      renderProductsList();
      await sb.from('products').update({ is_active: nextState }).eq('id', p.id);
      return;
    }

    if (editBtn) {
      const p = productsList.find(item => String(item.id) === editBtn.getAttribute('data-edit-prod'));
      if (!p) return;
      document.getElementById('product-modal-title').textContent = 'Edit Item / Nominal';
      document.getElementById('edit-product-id').value = p.id;
      productCategoryInput.value = p.category || 'top-up';
      if (productGroupInput) {
        const gVal = String(p.item_group || '').toLowerCase().trim();
        productGroupInput.value = (gVal === 'membership' || gVal === 'diamonds' || gVal === 'voucher' || gVal === 'other') ? gVal : 'auto';
      }
      document.getElementById('product-name-input').value = p.name || '';
      document.getElementById('product-price-input').value = p.price || 0;
      document.getElementById('product-active-checkbox').checked = p.is_active !== false;
      productModal.classList.add('open');
      return;
    }

    if (delBtn) {
      const id = delBtn.getAttribute('data-delete-prod');
      if (!confirm('Hapus item / nominal ini?')) return;
      const { error } = await sb.from('products').delete().eq('id', id);
      if (error) {
        showStatus('error', 'error', 'Gagal menghapus item: ' + error.message);
        return;
      }
      productsList = productsList.filter(p => String(p.id) !== String(id));
      renderProductsList();
      showStatus('success', 'check_circle', 'Item berhasil dihapus.');
    }
  });

  (async function init() {
    const adminUser = await guardAdmin();
    if (!adminUser) return;
    await Promise.all([loadHeroBanners(), loadPaymentMethods(), loadGames()]);
  })();
})();
