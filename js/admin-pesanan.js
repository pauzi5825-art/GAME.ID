(function () {
  const sb = window.GameIDApi && window.GameIDApi.client;
  if (!sb) {
    alert('Koneksi Supabase gagal dimuat. Periksa js/api.js.');
    return;
  }

  const ORDER_FUNCTION_URL =
    'https://tmxgbvvravjjzkjvcwtp.supabase.co/functions/v1/tokovoucher-order';
  const ADMIN_TOKEN_STORAGE_KEY = 'GAMEID_ADMIN_DISPATCH_TOKEN';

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

  // 1. Pastikan tema selalu terang (bersihkan sisa preferensi gelap lama)
  document.documentElement.removeAttribute('data-theme');
  try {
    localStorage.removeItem('gameid_theme');
  } catch (e) {}

  // 2. Helpers
  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(msg) {
    const toast = document.getElementById('admin-toast');
    if (!toast) return;
    toast.textContent = msg;
    toast.hidden = false;
    clearTimeout(window.__toastTimer);
    window.__toastTimer = setTimeout(function () {
      toast.hidden = true;
    }, 3200);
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

  function statusLabel(rawOrNorm) {
    const rawLower = String(rawOrNorm || '').toLowerCase();
    if (rawLower === 'paid') return 'Sudah Bayar';
    const norm = normalizeStatus(rawOrNorm);
    if (norm === 'success') return 'Selesai';
    if (norm === 'processing') return 'Diproses';
    if (norm === 'cancelled') return 'Dibatalkan';
    return 'Menunggu Bayar';
  }

  function getAdminDispatchToken(forcePrompt) {
    let token = '';
    try {
      token = (sessionStorage.getItem(ADMIN_TOKEN_STORAGE_KEY) || '').trim();
    } catch (e) {}

    if (!token || forcePrompt) {
      const entered = window.prompt('Masukkan ADMIN_DISPATCH_TOKEN untuk sesi ini:');
      if (entered === null) return '';
      token = entered.trim();
      if (token) {
        try {
          sessionStorage.setItem(ADMIN_TOKEN_STORAGE_KEY, token);
        } catch (e) {}
      }
    }
    return token;
  }

  function clearAdminDispatchToken() {
    try {
      sessionStorage.removeItem(ADMIN_TOKEN_STORAGE_KEY);
    } catch (e) {}
  }

  async function dispatchToTokovoucher(orderId) {
    let token = getAdminDispatchToken(false);
    if (!token) {
      throw new Error('ADMIN_DISPATCH_TOKEN belum diisi. Dispatch dibatalkan.');
    }

    let res = await fetch(ORDER_FUNCTION_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-admin-token': token
      },
      body: JSON.stringify({ order_id: orderId })
    });

    if (res.status === 401) {
      clearAdminDispatchToken();
      token = getAdminDispatchToken(true);
      if (!token) {
        throw new Error('Token admin tidak valid (401).');
      }
      res = await fetch(ORDER_FUNCTION_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-token': token
        },
        body: JSON.stringify({ order_id: orderId })
      });
    }

    const data = await res.json().catch(function () {
      return {};
    });

    if (!res.ok || data.ok === false) {
      throw new Error(data.error || `Gagal mengirim ke Tokovoucher (HTTP ${res.status})`);
    }
    return data;
  }

  // 3. Cek Sesi Admin
  async function checkAdminSession() {
    const { data: sessionData } = await sb.auth.getSession();
    if (sessionData && sessionData.session && sessionData.session.user) {
      return true;
    }

    const { data, error } = await sb.auth.getUser();
    if (error || !data || !data.user) {
      window.location.href = 'login.html';
      return false;
    }
    return true;
  }

  if (logoutBtn) {
    logoutBtn.addEventListener('click', async function () {
      clearAdminDispatchToken();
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
          <p>Gagal memuat pesanan: ${escapeHtml(error.message)}</p>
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
          o.ref_id,
          o.game_name,
          o.product_name,
          o.target_id,
          o.user_id_game,
          o.zone_id,
          o.whatsapp,
          o.customer_wa,
          o.sn,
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
      const rawStatus = String(o.status || 'pending').toLowerCase();
      const norm = normalizeStatus(rawStatus);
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
      const snVal = o.sn || o.sn_number || o.serial_number || '';
      const proofUrl = o.payment_proof_url || o.proof_url || '';
      const refId = o.ref_id || '';

      const canDispatch = norm !== 'success' && norm !== 'cancelled' && !refId;

      return `
        <article class="order-card" data-id="${escapeHtml(o.id)}">
          <div class="order-card-top">
            <div>
              <div class="invoice-code tabular-nums">${escapeHtml(inv)}</div>
              <div class="order-date">${escapeHtml(formatDate(o.created_at))} • ${escapeHtml(payMethod)}</div>
            </div>
            <span class="status-badge status-${norm}">${escapeHtml(statusLabel(rawStatus))}</span>
          </div>

          <div class="order-card-body">
            <div class="info-block">
              <div class="info-title">${escapeHtml(gameName)} — ${escapeHtml(productName)}</div>
              <div class="target-pill tabular-nums">
                <span>ID: ${escapeHtml(fullTarget)}</span>
                <button type="button" class="btn-mini js-copy-target" data-copy="${escapeHtml(copyTargetRaw)}">Salin ID</button>
              </div>
              <div class="info-sub">WhatsApp Pembeli: <strong>${escapeHtml(waNumber)}</strong></div>
              ${refId ? `<div class="info-sub">Ref ID: <code>${escapeHtml(refId)}</code></div>` : ''}
            </div>

            <div class="info-block" style="justify-content:space-between;">
              <div>
                <div class="info-sub">Total Pembayaran</div>
                <div class="info-title tabular-nums" style="color:var(--primary,#2563eb);">${escapeHtml(totalAmount)}</div>
              </div>
              ${snVal ? `<div class="sn-tag">SN: ${escapeHtml(snVal)}</div>` : ''}
              ${proofUrl ? `<a href="${escapeHtml(proofUrl)}" target="_blank" rel="noopener" class="btn-mini" style="width:fit-content;">Lihat Bukti Bayar</a>` : ''}
            </div>
          </div>

          <div class="order-card-actions">
            ${canDispatch ? `
              <button type="button" class="btn outline sm js-dispatch-tv" data-id="${escapeHtml(o.id)}" data-current-status="${escapeHtml(rawStatus)}">
                ${norm === 'pending' ? 'Konfirmasi &amp; Kirim TV' : 'Kirim ke Tokovoucher'}
              </button>
            ` : ''}
            ${norm !== 'success' && norm !== 'cancelled' ? `
              <button type="button" class="btn success-btn sm js-open-modal" data-id="${escapeHtml(o.id)}" data-default-status="success">Input SN &amp; Selesai</button>
            ` : `
              <button type="button" class="btn outline sm js-open-modal" data-id="${escapeHtml(o.id)}" data-default-status="${norm}">Edit Status / SN</button>
            `}
            ${norm !== 'cancelled' && norm !== 'success' ? `
              <button type="button" class="btn danger-outline sm js-quick-cancel" data-id="${escapeHtml(o.id)}">Batalkan</button>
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

    const dispatchBtn = e.target.closest('.js-dispatch-tv');
    if (dispatchBtn) {
      const id = dispatchBtn.getAttribute('data-id');
      const currentStatus = dispatchBtn.getAttribute('data-current-status');
      dispatchBtn.disabled = true;
      const prevText = dispatchBtn.textContent;
      dispatchBtn.textContent = 'Mengirim...';

      try {
        if (currentStatus === 'pending') {
          const paidOk = await updateOrderRecord(
            id,
            { status: 'paid', paid_at: new Date().toISOString() },
            { silentRefresh: true, silentToast: true }
          );
          if (!paidOk) return;
        }

        const result = await dispatchToTokovoucher(id);
        showToast('Order terkirim ke Tokovoucher. Ref: ' + (result.ref_id || id));
        await fetchOrders();
      } catch (err) {
        alert(err.message || 'Gagal memproses dispatch Tokovoucher.');
        await fetchOrders();
      } finally {
        dispatchBtn.disabled = false;
        dispatchBtn.textContent = prevText;
      }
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
    modalSnInput.value = order.sn || order.sn_number || order.serial_number || '';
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
      sn: snVal || null,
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

  async function updateOrderRecord(id, payload, opts) {
    const options = opts || {};
    const { error } = await sb
      .from('orders')
      .update(payload)
      .eq('id', id);

    if (error) {
      alert('Gagal memperbarui pesanan: ' + error.message);
      return false;
    }

    if (!options.silentToast) {
      showToast('Status pesanan berhasil diperbarui.');
    }
    if (!options.silentRefresh) {
      await fetchOrders();
    }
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

    sb.channel('admin-orders-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, function () {
        fetchOrders();
      })
      .subscribe();
  })();
})();
