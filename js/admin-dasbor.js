(function () {
  const sb = (window.GameIDApi && window.GameIDApi.supabase)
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

  // 2. Tampilkan Tanggal Hari Ini
  const dateLabel = document.getElementById('current-date-label');
  if (dateLabel) {
    const todayStr = new Date().toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    });
    dateLabel.textContent = 'Ringkasan toko hari ini, ' + todayStr;
  }

  // 3. Helper Format & Status
  function formatRupiah(num) {
    return 'Rp ' + Number(num || 0).toLocaleString('id-ID');
  }

  function formatJam(iso) {
    if (!iso) return '-';
    return new Date(iso).toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit'
    }) + ' WIB';
  }

  function mapStatusCategory(rawStatus) {
    const s = (rawStatus || 'menunggu').toLowerCase();
    if (['berhasil', 'paid', 'success', 'done'].includes(s)) return 'done';
    if (['gagal', 'failed', 'batal', 'cancelled'].includes(s)) return 'failed';
    return 'pending';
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

  // 4. Proteksi Akses Admin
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
      const { data: prof } = await sb
        .from('profiles')
        .select('role')
        .eq('id', data.user.id)
        .single();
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

  // 5. Muat Statistik & Daftar Transaksi dari Supabase
  let allOrders = [];
  let currentFilter = 'all';

  function updateMetrics(orders, gamesCount, productsCount) {
    const todayKey = new Date().toISOString().slice(0, 10);
    const todayOrders = orders.filter(o => (o.created_at || '').slice(0, 10) === todayKey);
    const doneOrders = orders.filter(o => mapStatusCategory(o.status) === 'done');
    const pendingOrders = orders.filter(o => mapStatusCategory(o.status) === 'pending');
    const revenue = doneOrders.reduce((sum, o) => sum + Number(o.total_price || o.price || 0), 0);

    document.getElementById('today-orders-count').textContent = String(todayOrders.length);
    document.getElementById('total-orders-sub').textContent = 'Total ' + orders.length + ' pesanan';
    document.getElementById('revenue-total').textContent = formatRupiah(revenue);
    document.getElementById('success-rate-sub').textContent = doneOrders.length + ' transaksi berhasil';
    document.getElementById('active-games-count').textContent = String(gamesCount);
    document.getElementById('active-products-sub').textContent = productsCount + ' nominal item aktif';
    document.getElementById('pending-count').textContent = String(pendingOrders.length);
  }

  function renderOrders() {
    const listEl = document.getElementById('order-list');
    const visibleCountEl = document.getElementById('orders-visible-count');

    const filtered = allOrders.filter(function (o) {
      if (currentFilter === 'all') return true;
      return mapStatusCategory(o.status) === currentFilter;
    });

    visibleCountEl.textContent = filtered.length + ' pesanan';

    if (filtered.length === 0) {
      const emptyMsg = allOrders.length === 0
        ? 'Belum ada transaksi masuk. Pesanan dari pembeli akan otomatis muncul di sini.'
        : 'Tidak ada pesanan dengan status filter ini.';
      listEl.innerHTML = `
        <div class="empty-state">
          <span class="material-symbols-outlined empty-icon" aria-hidden="true">receipt_long</span>
          <p class="body-md">${emptyMsg}</p>
        </div>
      `;
      return;
    }

    listEl.innerHTML = filtered.slice(0, 15).map(function (o) {
      const cat = mapStatusCategory(o.status);
      const pillLabel = cat === 'done' ? 'Berhasil' : (cat === 'failed' ? 'Gagal' : 'Perlu Diproses');
      const invCode = o.invoice_code || ('#INV-' + String(o.id).slice(0, 8).toUpperCase());
      const title = (o.game_name || 'Top-Up') + ' — ' + (o.item_name || '-');
      const subInfo = 'ID: ' + (o.player_id || '-') + (o.payment_method ? ' • ' + o.payment_method : '');
      const amount = formatRupiah(o.total_price || o.price);

      let actionHtml = '<span class="body-sm">Diproses admin</span>';
      if (cat === 'pending') {
        actionHtml = `<button type="button" class="process-btn" data-id="${o.id}" data-action="complete">Tandai Berhasil</button>`;
      } else if (cat === 'failed') {
        actionHtml = `<button type="button" class="detail-btn" data-id="${o.id}" data-action="retry">Proses Ulang</button>`;
      }

      return `
        <article class="order-item" data-status="${cat}">
          <div class="order-top">
            <span class="order-id tabular-nums">${invCode}</span>
            <span class="status-pill ${cat}">${pillLabel}</span>
          </div>
          <div class="order-main">
            <div class="order-info">
              <span class="order-title">${title}</span>
              <span class="body-sm tabular-nums">${subInfo}</span>
            </div>
            <span class="order-price tabular-nums">${amount}</span>
          </div>
          <div class="order-actions">
            <span class="body-sm tabular-nums">${formatJam(o.created_at)}</span>
            ${actionHtml}
          </div>
        </article>
      `;
    }).join('');
  }

  async function loadDashboardData() {
    const [ordersRes, gamesRes, productsRes] = await Promise.all([
      sb.from('orders').select('*').order('created_at', { ascending: false }),
      sb.from('games').select('id', { count: 'exact', head: true }),
      sb.from('products').select('id', { count: 'exact', head: true })
    ]);

    allOrders = ordersRes.data || [];
    const gamesCount = gamesRes.count || 0;
    const productsCount = productsRes.count || 0;

    updateMetrics(allOrders, gamesCount, productsCount);
    renderOrders();
  }

  // Event Filter Chip
  document.querySelectorAll('.filter-chip').forEach(function (chip) {
    chip.addEventListener('click', function () {
      document.querySelectorAll('.filter-chip').forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      currentFilter = chip.getAttribute('data-filter');
      renderOrders();
    });
  });

  // Event Update Status Transaksi ke Supabase
  document.getElementById('order-list').addEventListener('click', async function (e) {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;

    const orderId = btn.getAttribute('data-id');
    const action = btn.getAttribute('data-action');
    const nextStatus = action === 'complete' ? 'berhasil' : 'diproses';

    btn.disabled = true;
    btn.textContent = 'Menyimpan...';

    const { error } = await sb
      .from('orders')
      .update({ status: nextStatus })
      .eq('id', orderId);

    if (error) {
      showStatus('error', 'error', 'Gagal memperbarui status: ' + error.message);
      btn.disabled = false;
      btn.textContent = action === 'complete' ? 'Tandai Berhasil' : 'Proses Ulang';
      return;
    }

    showStatus('success', 'check_circle', 'Status pesanan diperbarui menjadi ' + nextStatus.toUpperCase());
    await loadDashboardData();
  });

  // Inisialisasi Halaman
  (async function init() {
    const adminUser = await guardAdmin();
    if (!adminUser) return;
    await loadDashboardData();
  })();
})();