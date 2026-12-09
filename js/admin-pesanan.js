(function () {
  const sb = window.GameIDApi && window.GameIDApi.client;
  if (!sb) {
    alert('Koneksi Supabase gagal dimuat. Periksa js/api.js.');
    return;
  }

  let allOrders = [];
  let activeFilter = 'all';
  let searchKeyword = '';

  const ordersContainer = document.getElementById('orders-container');
  const searchInput = document.getElementById('search-order-input');
  const filterChips = document.querySelectorAll('.filter-chip');
  const refreshBtn = document.getElementById('refresh-orders-btn');
  const logoutBtn = document.getElementById('admin-logout-btn');

  // Modal Elements
  const modal = document.getElementById('process-modal');
  const closeModalBtn = document.getElementById('close-modal-btn');
  const cancelModalBtn = document.getElementById('cancel-modal-btn');
  const processForm = document.getElementById('process-order-form');
  const modalOrderId = document.getElementById('modal-order-id');
  const modalInvoice = document.getElementById('modal-invoice');
  const modalItem = document.getElementById('modal-item');
  const modalTargetId = document.getElementById('modal-target-id');
  const modalTotal = document.getElementById('modal-total');
  const modalStatusSelect = document.getElementById('modal-status-select');
  const modalSnInput = document.getElementById('modal-sn-input');
  const modalNoteInput = document.getElementById('modal-note-input');
  const copyModalTargetBtn = document.getElementById('copy-modal-target');
  const saveOrderBtn = document.getElementById('save-order-btn');

  // 1. Theme Switcher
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

  // 2. Toast & Clipboard Helpers
  function showToast(msg) {
    const toast = document.getElementById('admin-toast');
    if (!toast) return;
    toast.textContent = msg;
    toast.hidden = false;
    clearTimeout(window.__toastTimer);
    window.__toastTimer = setTimeout(function () {
      toast.hidden = true;
    }, 2800);
  }

  async function copyText(text, label) {
    try {
      await navigator.clipboard.writeText(text);
      showToast((label || 'Teks') + ' berhasil disalin!');
    } catch (err) {
      showToast('Gagal menyalin otomatis.');
    }
  }

  function formatRupiah(amount) {
    return 'Rp ' + Number(amount || 0).toLocaleString('id-ID');
  }

  function formatDate(isoStr) {
    if (!isoStr) return '-';
    const d = new Date(isoStr);
    return d.toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  function normalizeStatus(raw) {
    const s = String(raw || 'pending').toLowerCase();
    if (s === 'success' || s === 'completed' || s === 'selesai' || s === 'done') return 'success';
    if (s === 'processing' || s === 'diproses' || s === 'paid') return 'processing';
    if (s === 'cancelled' || s === 'failed' || s === 'batal' || s === 'expired') return 'cancelled';
    return 'pending';
  }

  function statusLabel(norm) {
    if (norm === 'success') return 'Selesai';
    if (norm === 'processing') return 'Diproses';
    if (norm === 'cancelled') return 'Dibatalkan';
    return 'Menunggu Bayar';
  }

  // 3. Cek Sesi Admin
  async function checkAdminSession() {
    const { data, error } = await sb.auth.getUser();
    if (error || !data || !data.user) {
      window.location.href = 'login.html';
      return false;
    }
    return true;
  }

  if (logoutBtn) {
    logoutBtn.addEventListener('click', async function () {
      await sb.auth.signOut();
      window.location.href = 'login.html';
    });
  }

  // 4. Ambil Data Pesanan dari Supabase
  async function fetchOrders() {
    ordersContainer.innerHTML = `
      <div class="empty-state-card">
        <span class="material-symbols-outlined">hourglass_top</span>
        <p>Memuat daftar pesanan...</p>
      </div>
    `;

    const { data, error } = await sb
      .from('orders')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      ordersContainer.innerHTML = `
        <div class="empty-state-card">
          <span class="material-symbols-outlined">error</span>
          <p>Gagal memuat pesanan: ${error.message}</p>
        </div>
      `;
      return;
    }

    allOrders = data || [];
    updateStats();
    renderOrders();
  }

  function updateStats() {
    let pending = 0;
    let processing = 0;
    let success = 0;
    let cancelled = 0;

    allOrders.forEach(function (o) {
      const st = normalizeStatus(o.status);
      if (st === 'pending') pending++;
      else if (st === 'processing') processing++;
      else if (st === 'success') success++;
      else cancelled++;
    });

    document.getElementById('count-pending').textContent = pending;
    document.getElementById('count-processing').textContent = processing;
    document.getElementById('count-success').textContent = success;
    document.getElementById('count-cancelled').textContent = cancelled;
  }

  function renderOrders() {
    const filtered = allOrders.filter(function (o) {
      const normStatus = normalizeStatus(o.status);
      if (activeFilter !== 'all' && normStatus !== activeFilter) return false;

      if (searchKeyword) {
        const haystack = [
          o.invoice_code,
          o.invoice,
          o.game_name,
          o.product_name,
          o.target_id,
          o.user_id_game,
          o.zone_id,
          o.whatsapp,
          o.customer_wa,
          o.sn_number
        ].join(' ').toLowerCase();
        if (!haystack.includes(searchKeyword)) return false;
      }
      return true;
    });

    if (filtered.length === 0) {
      ordersContainer.innerHTML = `
        <div class="empty-state-card">
          <span class="material-symbols-outlined">inbox</span>
          <p>Tidak ada pesanan yang cocok dengan filter saat ini.</p>
        </div>
      `;
      return;
    }

    ordersContainer.innerHTML = filtered.map(function (o) {
      const norm = normalizeStatus(o.status);
      const inv = o.invoice_code || o.invoice || ('ORD-' + o.id);
      const gameName = o.game_name || 'Top Up Game';
      const productName = o.product_name || o.item_name || '-';
      const targetUser = o.target_id || o.user_id_game || '-';
      const targetZone = o.zone_id || o.server_id || '';
      const fullTarget = targetZone ? `${targetUser} (${targetZone})` : targetUser;
      const copyTargetRaw = targetZone ? `${targetUser}${targetZone}` : targetUser;
      const waNumber = o.whatsapp || o.customer_wa || '-';
      const payMethod = o.payment_method || '-';
      const totalAmount = formatRupiah(o.total_amount || o.price || 0);
      const snVal = o.sn_number || o.serial_number || '';
      const proofUrl = o.payment_proof_url || o.proof_url || '';

      return `
        <article class="order-card" data-id="${o.id}">
          <div class="order-card-top">
            <div>
              <div class="invoice-code tabular-nums">${inv}</div>
              <div class="order-date">${formatDate(o.created_at)} • ${payMethod}</div>
            </div>
            <span class="status-badge status-${norm}">${statusLabel(norm)}</span>
          </div>

          <div class="order-card-body">
            <div class="info-block">
              <div class="info-title">${gameName} — ${productName}</div>
              <div class="target-pill tabular-nums">
                <span>ID: ${fullTarget}</span>
                <button type="button" class="btn-mini js-copy-target" data-copy="${copyTargetRaw}">Salin ID</button>
              </div>
              <div class="info-sub">WhatsApp Pembeli: <strong>${waNumber}</strong></div>
            </div>

            <div class="info-block" style="justify-content:space-between;">
              <div>
                <div class="info-sub">Total Pembayaran</div>
                <div class="info-title tabular-nums" style="color:var(--primary,#1d4ed8);">${totalAmount}</div>
              </div>
              ${snVal ? `<div class="sn-tag">SN: ${snVal}</div>` : ''}
              ${proofUrl ? `<a href="${proofUrl}" target="_blank" rel="noopener" class="btn-mini" style="width:fit-content;">Lihat Bukti Bayar</a>` : ''}
            </div>
          </div>

          <div class="order-card-actions">
            ${norm === 'pending' ? `
              <button type="button" class="btn outline sm js-quick-process" data-id="${o.id}">Terima &amp; Proses</button>
            ` : ''}
            ${norm !== 'success' && norm !== 'cancelled' ? `
              <button type="button" class="btn success-btn sm js-open-modal" data-id="${o.id}" data-default-status="success">Input SN &amp; Selesai</button>
            ` : `
              <button type="button" class="btn outline sm js-open-modal" data-id="${o.id}" data-default-status="${norm}">Edit Status / SN</button>
            `}
            ${norm !== 'cancelled' && norm !== 'success' ? `
              <button type="button" class="btn danger-outline sm js-quick-cancel" data-id="${o.id}">Batalkan</button>
            ` : ''}
          </div>
        </article>
      `;
    }).join('');
  }

  // 5. Event Delegation pada Kartu Pesanan
  ordersContainer.addEventListener('click', async function (e) {
    const copyBtn = e.target.closest('.js-copy-target');
    if (copyBtn) {
      copyText(copyBtn.getAttribute('data-copy'), 'ID Tujuan');
      return;
    }

    const quickProcessBtn = e.target.closest('.js-quick-process');
    if (quickProcessBtn) {
      const id = quickProcessBtn.getAttribute('data-id');
      await updateOrderRecord(id, { status: 'processing' });
      return;
    }

    const quickCancelBtn = e.target.closest('.js-quick-cancel');
    if (quickCancelBtn) {
      const id = quickCancelBtn.getAttribute('data-id');
      if (!confirm('Yakin ingin membatalkan pesanan ini?')) return;
      await updateOrderRecord(id, { status: 'cancelled' });
      return;
    }

    const openModalBtn = e.target.closest('.js-open-modal');
    if (openModalBtn) {
      const id = openModalBtn.getAttribute('data-id');
      const defaultStatus = openModalBtn.getAttribute('data-default-status');
      openProcessModal(id, defaultStatus);
    }
  });

  // 6. Modal Handlers
  function openProcessModal(id, defaultStatus) {
    const order = allOrders.find(function (item) {
      return String(item.id) === String(id);
    });
    if (!order) return;

    const targetUser = order.target_id || order.user_id_game || '-';
    const targetZone = order.zone_id || order.server_id || '';
    const fullTarget = targetZone ? `${targetUser} (${targetZone})` : targetUser;

    modalOrderId.value = order.id;
    modalInvoice.textContent = order.invoice_code || order.invoice || ('ORD-' + order.id);
    modalItem.textContent = `${order.game_name || 'Game'} — ${order.product_name || order.item_name || '-'}`;
    modalTargetId.textContent = fullTarget;
    modalTargetId.setAttribute('data-raw', targetZone ? `${targetUser}${targetZone}` : targetUser);
    modalTotal.textContent = formatRupiah(order.total_amount || order.price || 0);

    modalStatusSelect.value = defaultStatus || normalizeStatus(order.status);
    modalSnInput.value = order.sn_number || order.serial_number || '';
    modalNoteInput.value = order.admin_note || '';

    modal.hidden = false;
  }

  function closeProcessModal() {
    modal.hidden = true;
  }

  if (closeModalBtn) closeModalBtn.addEventListener('click', closeProcessModal);
  if (cancelModalBtn) cancelModalBtn.addEventListener('click', closeProcessModal);
  if (copyModalTargetBtn) {
    copyModalTargetBtn.addEventListener('click', function () {
      copyText(modalTargetId.getAttribute('data-raw') || modalTargetId.textContent, 'ID Tujuan');
    });
  }

  processForm.addEventListener('submit', async function (e) {
    e.preventDefault();
    const id = modalOrderId.value;
    const newStatus = modalStatusSelect.value;
    const snVal = modalSnInput.value.trim();
    const noteVal = modalNoteInput.value.trim();

    if (newStatus === 'success' && !snVal) {
      const proceed = confirm('Nomor SN masih kosong. Tetap tandai pesanan sebagai Selesai?');
      if (!proceed) return;
    }

    saveOrderBtn.disabled = true;
    saveOrderBtn.textContent = 'Menyimpan...';

    const payload = {
      status: newStatus,
      sn_number: snVal || null,
      admin_note: noteVal || null
    };

    const ok = await updateOrderRecord(id, payload);
    saveOrderBtn.disabled = false;
    saveOrderBtn.textContent = 'Simpan Perubahan';

    if (ok) {
      closeProcessModal();
    }
  });

  async function updateOrderRecord(id, payload) {
    const { error } = await sb
      .from('orders')
      .update(payload)
      .eq('id', id);

    if (error) {
      alert('Gagal memperbarui pesanan: ' + error.message);
      return false;
    }

    showToast('Status pesanan berhasil diperbarui.');
    await fetchOrders();
    return true;
  }

  // 7. Filter & Search Listeners
  filterChips.forEach(function (chip) {
    chip.addEventListener('click', function () {
      filterChips.forEach(function (c) { c.classList.remove('active'); });
      chip.classList.add('active');
      activeFilter = chip.getAttribute('data-status');
      renderOrders();
    });
  });

  if (searchInput) {
    searchInput.addEventListener('input', function () {
      searchKeyword = searchInput.value.trim().toLowerCase();
      renderOrders();
    });
  }

  if (refreshBtn) {
    refreshBtn.addEventListener('click', fetchOrders);
  }

  // 8. Init & Realtime Subscription
  (async function init() {
    const authed = await checkAdminSession();
    if (!authed) return;

    await fetchOrders();

    // Auto-refresh saat ada pesanan baru masuk dari pembeli
    sb.channel('admin-orders-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, function () {
        fetchOrders();
      })
      .subscribe();
  })();
})();