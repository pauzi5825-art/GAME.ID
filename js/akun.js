(function () {
  const sb = window.GameIDApi && (window.GameIDApi.client || window.GameIDApi.supabase);

  // 1. Pastikan tema selalu terang (bersihkan sisa preferensi gelap lama)
  document.documentElement.removeAttribute('data-theme');
  try {
    localStorage.removeItem('gameid_theme');
  } catch (e) {}

  // 2. Tab Switching (Orders vs Settings)
  const accTabs = document.querySelectorAll('[data-acc-tab]');
  const panelOrders = document.getElementById('panel-orders');
  const panelSettings = document.getElementById('panel-settings');

  function switchTab(target) {
    accTabs.forEach(function (t) {
      const active = t.getAttribute('data-acc-tab') === target;
      t.classList.toggle('active', active);
      t.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    panelOrders.classList.toggle('hidden', target !== 'orders');
    panelSettings.classList.toggle('hidden', target !== 'settings');
  }

  accTabs.forEach(function (tab) {
    tab.addEventListener('click', function () {
      switchTab(tab.getAttribute('data-acc-tab'));
    });
  });

  const navOrders = document.getElementById('nav-orders');
  if (navOrders) {
    navOrders.addEventListener('click', function () {
      switchTab('orders');
    });
  }

  // 3. Muat Data Akun dari Supabase Auth & Tabel public.profiles
  let currentUser = null;

  function renderUserProfile(user, profileRow) {
    const meta = user.user_metadata || {};
    const prof = profileRow || {};
    const fullName = prof.full_name || prof.nama || meta.full_name || meta.nama || user.email.split('@')[0];
    const phone = prof.whatsapp || meta.whatsapp || meta.phone || user.phone || 'Belum diatur';

    document.getElementById('profile-avatar').textContent = fullName.charAt(0).toUpperCase();
    document.getElementById('profile-name').textContent = fullName;
    document.getElementById('profile-email').textContent = user.email;
    document.getElementById('display-wa').textContent = 'WhatsApp: ' + phone;

    document.getElementById('name-input').value = fullName;
    document.getElementById('wa-input').value = phone !== 'Belum diatur' ? phone : '';
  }

  async function loadOrders(userId) {
    if (!sb) return;
    const { data, error } = await sb
      .from('orders')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (error || !data || data.length === 0) return;

    const orderList = document.getElementById('order-list');
    orderList.innerHTML = data.map(function (item) {
      const statusRaw = (item.status || 'menunggu').toLowerCase();
      let badgeClass = 'badge-warning';
      let badgeLabel = 'Menunggu Bayar';
      let filterKey = 'menunggu';

      if (['berhasil', 'paid', 'success', 'done', 'completed'].includes(statusRaw)) {
        badgeClass = 'badge-success';
        badgeLabel = 'Berhasil';
        filterKey = 'berhasil';
      } else if (['diproses', 'processing', 'verifikasi'].includes(statusRaw)) {
        badgeClass = 'badge-info';
        badgeLabel = 'Diproses';
        filterKey = 'diproses';
      } else if (['gagal', 'failed', 'ditolak', 'batal', 'cancelled', 'expired'].includes(statusRaw)) {
        badgeClass = 'badge-danger';
        badgeLabel = 'Gagal / Ditolak';
        filterKey = 'gagal';
      }

      const rawMethod = String(item.payment_method || '-').trim();
      const methodLabel = rawMethod.toLowerCase() === 'qris' ? 'QRIS' : rawMethod;
      const invoiceCode = item.invoice_code || '';
      const detailUrl = invoiceCode ? 'bayar.html?invoice=' + encodeURIComponent(invoiceCode) : '';

      const harga = Number(item.total_price || item.total_amount || item.price || 0).toLocaleString('id-ID');
      const tanggal = item.created_at
        ? new Date(item.created_at).toLocaleString('id-ID', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
          })
        : '-';

      const snRow = item.sn_number
        ? `<p class="order-sub tabular-nums" style="margin-top:4px;font-weight:600;color:#059669;">SN: ${item.sn_number}</p>`
        : '';

      const actionHint = detailUrl
        ? `<span class="order-sub" style="color:#2563EB;font-weight:600;">${filterKey === 'menunggu' && methodLabel === 'QRIS' ? 'Lihat QRIS →' : 'Detail →'}</span>`
        : '';

      return `
        <article class="order-card" data-status="${filterKey}" data-href="${detailUrl}" style="${detailUrl ? 'cursor:pointer;' : ''}">
          <div class="order-top">
            <span class="invoice-id tabular-nums">${invoiceCode || item.id}</span>
            <span class="badge-status ${badgeClass}">${badgeLabel}</span>
          </div>
          <div class="order-mid">
            <h2 class="order-title">${item.game_name || 'Top-Up Game'} • ${item.item_name || item.product_name || ''}</h2>
            <p class="order-sub tabular-nums">ID: ${item.player_id || item.target_id || '-'} • ${methodLabel}</p>
            ${snRow}
          </div>
          <div class="order-bottom">
            <span class="order-sub">${tanggal}</span>
            <div style="display:flex;align-items:center;gap:10px;">
              ${actionHint}
              <span class="order-price tabular-nums">Rp ${harga}</span>
            </div>
          </div>
        </article>
      `;
    }).join('');

    orderList.querySelectorAll('.order-card[data-href]').forEach(function (card) {
      const targetUrl = card.getAttribute('data-href');
      if (!targetUrl) return;
      card.addEventListener('click', function () {
        window.location.href = targetUrl;
      });
    });
  }

  async function initAccount() {
    if (!sb) {
      document.getElementById('profile-name').textContent = 'Koneksi Supabase belum siap';
      return;
    }
    const { data, error } = await sb.auth.getUser();
    if (error || !data || !data.user) {
      window.location.href = 'masuk.html';
      return;
    }
    currentUser = data.user;

    const { data: prof } = await sb
      .from('profiles')
      .select('*')
      .eq('id', currentUser.id)
      .maybeSingle();

    renderUserProfile(currentUser, prof);
    await loadOrders(currentUser.id);

    // Tampilkan tombol menuju Panel Admin khusus jika user berstatus admin
    if ((currentUser.user_metadata && currentUser.user_metadata.role === 'admin') || (prof && prof.role === 'admin')) {
      const adminLink = document.createElement('a');
      adminLink.href = 'admin/login.html';
      adminLink.textContent = 'Buka Panel Admin';
      adminLink.className = 'btn-admin-shortcut';
      adminLink.style.cssText = 'display:block;margin-top:12px;padding:12px;text-align:center;background:#2563EB;color:#fff;border-radius:10px;font-weight:600;text-decoration:none;';
      const container = document.querySelector('.profile-card') || document.querySelector('main') || document.body;
      container.appendChild(adminLink);
    }
  }

  // 4. Logout Supabase
  const logoutBtn = document.getElementById('btn-logout');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', async function () {
      if (sb) await sb.auth.signOut();
      window.location.href = 'masuk.html';
    });
  }

  // 5. Simpan Perubahan Nama & Nomor WhatsApp ke public.profiles + Supabase Auth
  const profileForm = document.getElementById('profile-form');
  const waStatus = document.getElementById('wa-status');

  if (profileForm) {
    profileForm.addEventListener('submit', async function (e) {
      e.preventDefault();
      if (!sb || !currentUser) return;

      const btn = document.getElementById('btn-save-profile');
      const newName = document.getElementById('name-input').value.trim();
      const newWa = document.getElementById('wa-input').value.trim();

      if (!newName) {
        waStatus.textContent = 'Nama tampilan tidak boleh kosong.';
        waStatus.classList.add('show', 'error');
        return;
      }

      btn.disabled = true;
      btn.textContent = 'Menyimpan...';
      waStatus.classList.remove('show', 'error');

      const { data: profSaved, error: profError } = await sb
        .from('profiles')
        .upsert(
          {
            id: currentUser.id,
            full_name: newName,
            whatsapp: newWa || null
          },
          { onConflict: 'id' }
        )
        .select()
        .single();

      const { data: authSaved, error: authError } = await sb.auth.updateUser({
        data: {
          full_name: newName,
          whatsapp: newWa,
          phone: newWa
        }
      });

      btn.disabled = false;
      btn.textContent = 'Simpan Perubahan Profil';

      if (profError || authError) {
        const msg = (profError && profError.message) || (authError && authError.message);
        waStatus.textContent = 'Gagal memperbarui profil: ' + msg;
        waStatus.classList.add('show', 'error');
        return;
      }

      if (authSaved && authSaved.user) {
        currentUser = authSaved.user;
      }
      renderUserProfile(currentUser, profSaved);
      waStatus.textContent = 'Nama dan nomor WhatsApp berhasil disimpan ke database.';
      waStatus.classList.add('show');
    });
  }

  // 6. Ubah Kata Sandi ke Supabase
  const pwForm = document.getElementById('pw-form');
  const pwStatus = document.getElementById('pw-status');

  if (pwForm) {
    pwForm.addEventListener('submit', async function (e) {
      e.preventDefault();
      if (!sb) return;

      const newPw = document.getElementById('new-pw').value;
      const confirmPw = document.getElementById('confirm-pw').value;
      const btn = document.getElementById('btn-save-pw');

      pwStatus.classList.remove('show', 'error');
      if (newPw !== confirmPw) {
        pwStatus.textContent = 'Konfirmasi kata sandi baru tidak cocok.';
        pwStatus.classList.add('show', 'error');
        return;
      }

      btn.disabled = true;
      btn.textContent = 'Memperbarui...';

      const { error } = await sb.auth.updateUser({ password: newPw });

      btn.disabled = false;
      btn.textContent = 'Perbarui Kata Sandi';

      if (error) {
        pwStatus.textContent = 'Gagal mengubah sandi: ' + error.message;
        pwStatus.classList.add('show', 'error');
      } else {
        pwStatus.textContent = 'Kata sandi akun berhasil diperbarui.';
        pwStatus.classList.add('show');
        pwForm.reset();
      }
    });
  }

  // 7. Pencarian & Filter Riwayat Pesanan
  const invoiceSearch = document.getElementById('invoice-search');
  const filterChips = document.querySelectorAll('.chip[data-filter]');
  let activeFilter = 'semua';

  function filterOrders() {
    const q = (invoiceSearch.value || '').trim().toLowerCase();
    const cards = document.querySelectorAll('.order-card');
    cards.forEach(function (card) {
      const status = card.getAttribute('data-status');
      const text = (card.textContent || '').toLowerCase();
      const matchFilter = activeFilter === 'semua' || status === activeFilter;
      const matchSearch = !q || text.indexOf(q) !== -1;
      card.style.display = matchFilter && matchSearch ? 'flex' : 'none';
    });
  }

  if (invoiceSearch) {
    invoiceSearch.addEventListener('input', filterOrders);
  }

  filterChips.forEach(function (chip) {
    chip.addEventListener('click', function () {
      activeFilter = chip.getAttribute('data-filter');
      filterChips.forEach(function (c) {
        c.classList.remove('active');
      });
      chip.classList.add('active');
      filterOrders();
    });
  });

  initAccount();
})();
