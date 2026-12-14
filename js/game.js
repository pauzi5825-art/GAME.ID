(function () {
  const sb = (window.GameIDApi && (window.GameIDApi.client || window.GameIDApi.supabase))
    || (window.supabase && typeof SUPABASE_URL !== 'undefined' && typeof SUPABASE_ANON_KEY !== 'undefined'
      ? window.supabase.createClient(SUPABASE_URL.trim(), SUPABASE_ANON_KEY.trim())
      : null);

  // 1. Pengaturan Tema (Terang / Gelap)
  const themeBtn = document.getElementById('theme-toggle');
  const themeIcon = document.getElementById('theme-icon');

  function applyTheme(mode) {
    if (mode === 'dark') {
      document.documentElement.setAttribute('data-theme', 'dark');
      if (themeIcon) themeIcon.textContent = 'light_mode';
    } else {
      document.documentElement.removeAttribute('data-theme');
      if (themeIcon) themeIcon.textContent = 'dark_mode';
    }
    try {
      localStorage.setItem('gameid_theme', mode);
    } catch (e) {}
  }

  if (themeBtn) {
    themeBtn.addEventListener('click', function () {
      const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
      applyTheme(isDark ? 'light' : 'dark');
    });
  }

  try {
    if (localStorage.getItem('gameid_theme') === 'dark') applyTheme('dark');
  } catch (e) {}

  // 2. Helper UI & Format Rupiah
  function formatRp(num) {
    return 'Rp ' + Number(num || 0).toLocaleString('id-ID');
  }

  function showError(msg) {
    const banner = document.getElementById('status-banner');
    const text = document.getElementById('status-text');
    if (!banner || !text) return;
    text.textContent = msg;
    banner.classList.add('show');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setTimeout(function () {
      banner.classList.remove('show');
    }, 4000);
  }

  // 3. State Pilihan Checkout
  let currentUser = null;
  let userWhatsapp = '';
  let activeGame = {
    id: null,
    slug: '',
    name: '',
    category: 'top-up',
    description: 'Pengiriman diproses setelah pembayaran terverifikasi.',
    banner_url: '',
    requires_zone: true
  };
  let selectedNominal = '';
  let selectedPrice = 0;
  let selectedWallet = 'QRIS';
  let selectedAdminFee = 0;

  function getGrandTotal() {
    if (selectedPrice <= 0) return 0;
    return Number(selectedPrice) + Number(selectedAdminFee || 0);
  }

  function updateDisplayedPrices() {
    const totalEl = document.getElementById('total-price');
    if (totalEl) totalEl.textContent = formatRp(getGrandTotal());

    document.querySelectorAll('.wallet-item').forEach(function (btn) {
      const fee = Number(btn.getAttribute('data-fee') || 0);
      const priceEl = btn.querySelector('.nominal-price');
      if (priceEl) {
        const itemTotal = selectedPrice > 0 ? selectedPrice + fee : 0;
        priceEl.textContent = formatRp(itemTotal);
      }
    });
  }

  function bindWalletSelectionEvents() {
    const walletButtons = document.querySelectorAll('.wallet-item');
    walletButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        walletButtons.forEach(function (b) { b.classList.remove('selected'); });
        btn.classList.add('selected');
        selectedWallet = btn.getAttribute('data-wallet') || 'QRIS';
        selectedAdminFee = Number(btn.getAttribute('data-fee') || 0);
        updateDisplayedPrices();
      });
    });
  }

  function renderPaymentMethods(methods) {
    const listEl = document.getElementById('wallet-list');
    if (!listEl) return;

    if (!Array.isArray(methods) || methods.length === 0) {
      listEl.innerHTML = '<p class="muted-text">Belum ada metode pembayaran aktif. Silakan hubungi admin.</p>';
      selectedWallet = '';
      selectedAdminFee = 0;
      updateDisplayedPrices();
      return;
    }

    listEl.innerHTML = '';
    methods.forEach(function (m, idx) {
      const methodName = String(m.name || '').trim();
      const methodType = String(m.type || '').toLowerCase();
      const isQris = methodType === 'qris' || methodName.toLowerCase() === 'qris';
      const labelText = isQris && !methodName.includes('(') ? methodName + ' (Semua E-Wallet & Bank)' : methodName;
      const fee = Number(m.admin_fee || 0);
      const logoUrl = (m.logo_url || '').trim();

      const iconHtml = logoUrl
        ? `<img src="${logoUrl}" alt="${methodName}" style="width:28px;height:28px;object-fit:contain;border-radius:6px;background:#fff;padding:2px;flex-shrink:0;">`
        : `<span class="material-symbols-outlined icon-wallet" aria-hidden="true">${isQris ? 'qr_code_2' : 'account_balance_wallet'}</span>`;

      const feeBadge = fee > 0 ? `<small style="display:block;font-size:11px;opacity:0.75;">+Biaya admin ${formatRp(fee)}</small>` : '';

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wallet-item' + (idx === 0 ? ' selected' : '');
      btn.setAttribute('data-wallet', methodName);
      btn.setAttribute('data-fee', String(fee));
      btn.innerHTML = `
        <span class="wallet-left">
          ${iconHtml}
          <span>
            <span>${labelText}</span>
            ${feeBadge}
          </span>
        </span>
        <span class="nominal-price tabular-nums">${formatRp(selectedPrice > 0 ? selectedPrice + fee : 0)}</span>
      `;
      listEl.appendChild(btn);

      if (idx === 0) {
        selectedWallet = methodName;
        selectedAdminFee = fee;
      }
    });

    bindWalletSelectionEvents();
    updateDisplayedPrices();
  }

  function renderNominals(products) {
    const grid = document.getElementById('nominal-grid');
    if (!grid) return;

    const list = Array.isArray(products) ? products : [];
    grid.innerHTML = '';
    selectedNominal = '';
    selectedPrice = 0;

    if (list.length === 0) {
      grid.innerHTML = '<p class="muted-text">Belum ada nominal top-up untuk layanan ini.</p>';
      updateDisplayedPrices();
      return;
    }

    let firstSelected = false;
    list.forEach(function (item) {
      const available = item.is_active !== false;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'nominal-card';
      btn.disabled = !available;

      if (available && !firstSelected) {
        btn.classList.add('selected');
        selectedNominal = item.name;
        selectedPrice = Number(item.price || 0);
        firstSelected = true;
      }

      btn.innerHTML = available
        ? `<span class="nominal-name">${item.name}</span><span class="nominal-price tabular-nums">${formatRp(item.price)}</span>`
        : `<span class="nominal-name">${item.name}</span><span class="nominal-unavail">Sedang tidak tersedia</span>`;

      if (available) {
        btn.addEventListener('click', function () {
          grid.querySelectorAll('.nominal-card').forEach(function (c) { c.classList.remove('selected'); });
          btn.classList.add('selected');
          selectedNominal = item.name;
          selectedPrice = Number(item.price || 0);
          updateDisplayedPrices();
        });
      }

      grid.appendChild(btn);
    });

    updateDisplayedPrices();
  }

  function applyGameInfo(game, catFilter) {
    activeGame = Object.assign(activeGame, game);
    const effectiveCat = catFilter || activeGame.category || 'top-up';

    document.title = activeGame.name + ' — GAME.ID';
    document.getElementById('header-game-title').textContent = activeGame.name;
    document.getElementById('game-name-title').textContent = activeGame.name;
    if (activeGame.description) {
      document.getElementById('game-desc-text').textContent = activeGame.description;
    }

    const posterWrap = document.getElementById('game-poster-wrap');
    if (activeGame.banner_url && posterWrap) {
      posterWrap.innerHTML = `<img src="${activeGame.banner_url}" alt="Poster ${activeGame.name}">`;
    }

    const idGrid = document.getElementById('id-input-grid');
    const zoneGroup = document.getElementById('zone-field-group');
    const userIdLabel = document.getElementById('user-id-label');
    const userIdInput = document.getElementById('game-id-input');
    const zoneIdLabel = document.getElementById('zone-id-label');
    const zoneIdInput = document.getElementById('game-zone-input');

    if (effectiveCat === 'voucher') {
      if (userIdLabel) userIdLabel.textContent = 'Email / No. WhatsApp Penerima';
      if (userIdInput) userIdInput.placeholder = 'Contoh: 081234567890 atau nama@email.com';
      if (zoneGroup) zoneGroup.style.display = 'none';
      if (idGrid) idGrid.classList.add('single-col');
    } else if (effectiveCat === 'joki') {
      if (userIdLabel) userIdLabel.textContent = 'ID Akun / Email Login';
      if (userIdInput) userIdInput.placeholder = 'Masukkan ID atau email login akun';
      if (zoneGroup) zoneGroup.style.display = 'flex';
      if (zoneIdLabel) zoneIdLabel.textContent = 'Catatan / Request Hero & Rank';
      if (zoneIdInput) zoneIdInput.placeholder = 'Contoh: Login Moonton, Req Mage/MM';
    } else if (activeGame.requires_zone === false && idGrid && zoneGroup) {
      zoneGroup.style.display = 'none';
      idGrid.classList.add('single-col');
    }
  }

  // 4. Muat Data Game, Produk, Metode Bayar Aktif, dan Profil Akun dari Supabase
  async function initPage() {
    const params = new URLSearchParams(window.location.search);
    const slugParam = params.get('game') || params.get('slug');
    const idParam = params.get('id');
    const catParam = params.get('cat');

    if (sb) {
      const { data: pmData } = await sb
        .from('payment_methods')
        .select('*')
        .eq('is_active', true)
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: true });

      renderPaymentMethods(pmData || []);

      const { data: authData } = await sb.auth.getUser();
      if (authData && authData.user) {
        currentUser = authData.user;
        const { data: prof } = await sb
          .from('profiles')
          .select('whatsapp')
          .eq('id', currentUser.id)
          .single();

        userWhatsapp = (prof && prof.whatsapp) || (currentUser.user_metadata && currentUser.user_metadata.whatsapp) || '';
        if (userWhatsapp) {
          document.getElementById('wa-notif-text').textContent = 'Bukti transaksi dikirim ke WhatsApp akun: ' + userWhatsapp;
        }
      }

      let gameQuery = sb.from('games').select('*');
      if (idParam) {
        gameQuery = gameQuery.eq('id', idParam);
      } else if (slugParam) {
        gameQuery = gameQuery.eq('slug', slugParam);
      } else {
        gameQuery = gameQuery.limit(1);
      }

      const { data: gamesData } = await gameQuery;
      if (gamesData && gamesData.length > 0) {
        applyGameInfo(gamesData[0], catParam);

        let prodQuery = sb
          .from('products')
          .select('*')
          .eq('game_id', gamesData[0].id)
          .order('price', { ascending: true });

        if (catParam) {
          prodQuery = prodQuery.eq('category', catParam);
        }

        const { data: prodData } = await prodQuery;
        renderNominals(prodData);
        return;
      }
    }

    if (slugParam) {
      const readableName = slugParam.replace(/-/g, ' ').replace(/\b\w/g, function (l) { return l.toUpperCase(); });
      applyGameInfo({ slug: slugParam, name: readableName }, catParam);
    } else {
      document.getElementById('header-game-title').textContent = 'Pilih Layanan';
      document.getElementById('game-name-title').textContent = 'Layanan belum tersedia';
    }
    renderNominals([]);
  }

  // 5. Preview ID Akun
  const idInput = document.getElementById('game-id-input');
  const zoneInput = document.getElementById('game-zone-input');
  const previewBox = document.getElementById('account-preview');
  const previewText = document.getElementById('account-preview-text');

  function updateIdPreview() {
    const val = idInput.value.trim();
    if (val.length >= 4) {
      previewBox.classList.add('show');
      previewText.textContent = 'Tujuan terdeteksi: ' + val + (zoneInput.value.trim() ? ' (' + zoneInput.value.trim() + ')' : '');
    } else {
      previewBox.classList.remove('show');
    }
  }

  if (idInput) idInput.addEventListener('input', updateIdPreview);
  if (zoneInput) zoneInput.addEventListener('input', updateIdPreview);

  // 6. Modal Konfirmasi & Simpan Transaksi ke Supabase
  const backdrop = document.getElementById('confirm-backdrop');
  const payBtn = document.getElementById('pay-btn');
  const cancelConfirm = document.getElementById('cancel-confirm');
  const proceedPay = document.getElementById('proceed-pay');

  if (payBtn) {
    payBtn.addEventListener('click', function () {
      const idVal = idInput.value.trim();
      const zoneVal = zoneInput.value.trim();

      if (!idVal) {
        showError('Masukkan ID / tujuan pengiriman terlebih dahulu.');
        idInput.focus();
        return;
      }

      if (!selectedNominal || selectedPrice <= 0) {
        showError('Pilih salah satu nominal / item yang tersedia.');
        return;
      }

      if (!selectedWallet) {
        showError('Pilih metode pembayaran terlebih dahulu.');
        return;
      }

      const finalTotal = getGrandTotal();
      document.getElementById('sum-game').textContent = activeGame.name;
      document.getElementById('sum-nominal').textContent = selectedNominal;
      document.getElementById('sum-id').textContent = zoneVal ? idVal + ' (' + zoneVal + ')' : idVal;
      document.getElementById('sum-wallet').textContent = selectedAdminFee > 0
        ? `${selectedWallet} (+Admin ${formatRp(selectedAdminFee)})`
        : selectedWallet;
      document.getElementById('sum-total').textContent = formatRp(finalTotal);
      backdrop.classList.add('open');
    });
  }

  if (cancelConfirm) {
    cancelConfirm.addEventListener('click', function () {
      backdrop.classList.remove('open');
    });
  }

  if (proceedPay) {
    proceedPay.addEventListener('click', async function () {
      if (!sb) {
        showError('Koneksi database belum siap. Muat ulang halaman.');
        return;
      }

      if (!currentUser) {
        window.location.href = 'masuk.html';
        return;
      }

      const idVal = idInput.value.trim();
      const zoneVal = zoneInput.value.trim();
      const fullPlayerId = zoneVal ? idVal + ' (' + zoneVal + ')' : idVal;
      const invoiceCode = 'INV-' + Date.now().toString().slice(-8);
      const finalTotal = getGrandTotal();

      proceedPay.disabled = true;
      proceedPay.textContent = 'Memproses...';

      const payload = {
        user_id: currentUser.id,
        game_id: activeGame.id || null,
        invoice_code: invoiceCode,
        game_name: activeGame.name,
        item_name: selectedNominal,
        product_name: selectedNominal,
        player_id: fullPlayerId,
        target_id: idVal,
        zone_id: zoneVal || null,
        whatsapp: userWhatsapp || null,
        payment_method: selectedWallet,
        total_price: finalTotal,
        total_amount: finalTotal,
        status: 'pending'
      };

      const { error } = await sb.from('orders').insert([payload]);

      if (error) {
        proceedPay.disabled = false;
        proceedPay.textContent = 'Lanjut Bayar';
        backdrop.classList.remove('open');
        showError('Gagal membuat pesanan: ' + error.message);
        return;
      }

      window.location.href = 'bayar.html?invoice=' + encodeURIComponent(invoiceCode);
    });
  }

  initPage();
})();
