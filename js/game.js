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
    description: 'Pengiriman diproses setelah pembayaran terverifikasi.',
    banner_url: '',
    requires_zone: true
  };
  let selectedNominal = '';
  let selectedPrice = 0;
  let selectedWallet = 'DANA';

  function updateDisplayedPrices() {
    const formatted = formatRp(selectedPrice);
    const totalEl = document.getElementById('total-price');
    if (totalEl) totalEl.textContent = formatted;
    document.querySelectorAll('.wallet-item .nominal-price').forEach(function (el) {
      el.textContent = formatted;
    });
  }

  function renderNominals(products) {
    const grid = document.getElementById('nominal-grid');
    if (!grid) return;

    const list = Array.isArray(products) ? products : [];
    grid.innerHTML = '';
    selectedNominal = '';
    selectedPrice = 0;

    if (list.length === 0) {
      grid.innerHTML = '<p class="muted-text">Belum ada nominal top-up untuk game ini.</p>';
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
          grid.querySelectorAll('.nominal-card').forEach(c => c.classList.remove('selected'));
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

  function applyGameInfo(game) {
    activeGame = Object.assign(activeGame, game);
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
    if (activeGame.requires_zone === false && idGrid && zoneGroup) {
      zoneGroup.style.display = 'none';
      idGrid.classList.add('single-col');
    }
  }

  // 4. Muat Data Game, Produk, dan Profil Akun dari Supabase
  async function initPage() {
    const params = new URLSearchParams(window.location.search);
    const slugParam = params.get('game') || params.get('slug');
    const idParam = params.get('id');

    if (sb) {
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
        applyGameInfo(gamesData[0]);

        const { data: prodData } = await sb
          .from('products')
          .select('*')
          .eq('game_id', gamesData[0].id)
          .order('price', { ascending: true });

        renderNominals(prodData);
        return;
      }
    }

    if (slugParam) {
      const readableName = slugParam.replace(/-/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
      applyGameInfo({ slug: slugParam, name: readableName });
    } else {
      document.getElementById('header-game-title').textContent = 'Pilih Game';
      document.getElementById('game-name-title').textContent = 'Game belum tersedia';
    }
    renderNominals([]);
  }

  // 5. Event Pilihan E-Wallet & Preview ID Akun
  document.querySelectorAll('.wallet-item').forEach(function (btn) {
    btn.addEventListener('click', function () {
      document.querySelectorAll('.wallet-item').forEach(b => b.classList.remove('selected'));
      btn.classList.add('selected');
      selectedWallet = btn.getAttribute('data-wallet');
    });
  });

  const idInput = document.getElementById('game-id-input');
  const zoneInput = document.getElementById('game-zone-input');
  const previewBox = document.getElementById('account-preview');
  const previewText = document.getElementById('account-preview-text');

  function updateIdPreview() {
    const val = idInput.value.trim();
    if (val.length >= 4) {
      previewBox.classList.add('show');
      previewText.textContent = 'ID terdeteksi: ' + val + (zoneInput.value.trim() ? ' (' + zoneInput.value.trim() + ')' : '');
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
        showError('Masukkan User ID akun game terlebih dahulu.');
        idInput.focus();
        return;
      }

      if (!selectedNominal || selectedPrice <= 0) {
        showError('Pilih salah satu nominal top-up yang tersedia.');
        return;
      }

      document.getElementById('sum-game').textContent = activeGame.name;
      document.getElementById('sum-nominal').textContent = selectedNominal;
      document.getElementById('sum-id').textContent = zoneVal ? idVal + ' (' + zoneVal + ')' : idVal;
      document.getElementById('sum-wallet').textContent = selectedWallet;
      document.getElementById('sum-total').textContent = formatRp(selectedPrice);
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
        total_price: selectedPrice,
        total_amount: selectedPrice,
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
