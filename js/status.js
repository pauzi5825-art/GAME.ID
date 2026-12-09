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

  // 2. Elemen DOM & Helper
  const form = document.getElementById('track-order-form');
  const queryInput = document.getElementById('track-query-input');
  const clearBtn = document.getElementById('clear-query-btn');
  const submitBtn = document.getElementById('track-submit-btn');
  const alertBox = document.getElementById('track-alert');
  const resultsBox = document.getElementById('track-results');

  let activeOrders = [];
  let pollTimer = null;
  let isPolling = false;
  let lastQuery = '';

  function showToast(msg) {
    const toast = document.getElementById('copy-toast');
    if (!toast) return;
    toast.textContent = msg;
    toast.hidden = false;
    clearTimeout(window.__statusToastTimer);
    window.__statusToastTimer = setTimeout(function () {
      toast.hidden = true;
    }, 2600);
  }

  function showAlert(msg, isError) {
    alertBox.textContent = msg;
    alertBox.className = 'track-alert' + (isError ? ' error' : '');
    alertBox.hidden = false;
  }

  function hideAlert() {
    alertBox.hidden = true;
  }

  function formatRp(num) {
    return 'Rp ' + Number(num || 0).toLocaleString('id-ID');
  }

  function formatDate(isoStr) {
    if (!isoStr) return '-';
    return new Date(isoStr).toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    }) + ' WIB';
  }

  function normalizeStatus(raw) {
    const s = String(raw || 'pending').toLowerCase();
    if (['berhasil', 'paid', 'success', 'done', 'completed'].includes(s)) return 'success';
    if (['diproses', 'processing', 'verifikasi'].includes(s)) return 'processing';
    if (['gagal', 'failed', 'ditolak', 'batal', 'cancelled', 'expired'].includes(s)) return 'cancelled';
    return 'pending';
  }

  function statusBadgeText(norm) {
    if (norm === 'success') return 'Berhasil';
    if (norm === 'processing') return 'Sedang Diproses';
    if (norm === 'cancelled') return 'Dibatalkan / Gagal';
    return 'Menunggu Bayar';
  }

  function stopPolling() {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  // 3. Render Kartu Hasil Pelacakan
  function renderResults(orders) {
    activeOrders = orders || [];

    if (activeOrders.length === 0) {
      resultsBox.innerHTML = `
        <div class="empty-tracker">
          <span class="material-symbols-outlined">search_off</span>
          <p>Pesanan tidak ditemukan. Periksa kembali kode invoice atau nomor WhatsApp kamu.</p>
        </div>
      `;
      return;
    }

    resultsBox.innerHTML = activeOrders.map(function (o) {
      const norm = normalizeStatus(o.status);
      const inv = o.invoice_code || ('ORD-' + o.id);
      const gameName = o.game_name || 'Top Up Game';
      const itemName = o.item_name || o.product_name || '-';
      const playerId = o.player_id || (o.zone_id ? `${o.target_id} (${o.zone_id})` : (o.target_id || '-'));
      const total = formatRp(o.total_price || o.total_amount || 0);
      const method = o.payment_method || '-';
      const sn = o.sn_number || '';
      const note = o.admin_note || '';

      // Status langkah progress
      const step1Class = norm === 'pending' ? 'active' : 'done';
      const step2Class = norm === 'processing' ? 'active' : (norm === 'success' ? 'done' : '');
      const step3Class = norm === 'success' ? 'done' : '';

      return `
        <article class="result-card">
          <div class="result-header">
            <div>
              <div class="result-invoice tabular-nums">${inv}</div>
              <div class="result-time">${formatDate(o.created_at)}</div>
            </div>
            <span class="status-pill ${norm}">${statusBadgeText(norm)}</span>
          </div>

          ${norm !== 'cancelled' ? `
            <div class="progress-steps" aria-label="Tahapan Pesanan">
              <div class="step-item ${step1Class}">
                <span class="step-dot">1</span>
                <span>Tagihan Dibuat</span>
              </div>
              <div class="step-item ${step2Class}">
                <span class="step-dot">2</span>
                <span>Diproses Admin</span>
              </div>
              <div class="step-item ${step3Class}">
                <span class="step-dot">3</span>
                <span>Item Terkirim</span>
              </div>
            </div>
          ` : ''}

          <div class="detail-rows">
            <div class="detail-row">
              <span class="detail-label">Layanan Game</span>
              <span class="detail-val">${gameName}</span>
            </div>
            <div class="detail-row">
              <span class="detail-label">Nominal Produk</span>
              <span class="detail-val">${itemName}</span>
            </div>
            <div class="detail-row">
              <span class="detail-label">ID Tujuan</span>
              <span class="detail-val tabular-nums">${playerId}</span>
            </div>
            <div class="detail-row">
              <span class="detail-label">Metode Pembayaran</span>
              <span class="detail-val">${method}</span>
            </div>
            <div class="detail-row">
              <span class="detail-label">Total Pembayaran</span>
              <span class="detail-val tabular-nums" style="color:var(--primary,#1d4ed8);">${total}</span>
            </div>
          </div>

          ${sn ? `
            <div class="sn-box">
              <span class="sn-box-label">Nomor Serial (SN) / Referensi Transaksi</span>
              <div class="sn-box-row">
                <span class="sn-code-text">${sn}</span>
                <button type="button" class="btn-copy-sn js-copy-sn" data-sn="${sn}">
                  <span class="material-symbols-outlined">content_copy</span>
                  <span>Salin SN</span>
                </button>
              </div>
            </div>
          ` : ''}

          ${note ? `
            <div class="note-box">
              <strong>Catatan Admin:</strong> ${note}
            </div>
          ` : ''}

          <div class="result-footer-actions">
            ${norm === 'pending' ? `
              <a href="bayar.html?invoice=${encodeURIComponent(inv)}" class="btn primary sm">Lanjutkan Pembayaran</a>
            ` : ''}
            <a href="index.html" class="btn outline sm">Beli Lagi</a>
          </div>
        </article>
      `;
    }).join('');
  }

  // 4. Query Database Berdasarkan Invoice atau WhatsApp
  async function searchOrders(rawInput, silent) {
    if (!sb) {
      showAlert('Koneksi database belum siap. Muat ulang halaman.', true);
      return;
    }

    const keyword = String(rawInput || '').trim();
    if (!keyword) return;

    lastQuery = keyword;
    hideAlert();

    if (!silent) {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Mencari...';
      resultsBox.innerHTML = `
        <div class="empty-tracker">
          <span class="material-symbols-outlined">hourglass_top</span>
          <p>Mencari data transaksi di server...</p>
        </div>
      `;
    }

    try {
      let queryBuilder = sb.from('orders').select('*');

      if (keyword.toUpperCase().startsWith('INV-')) {
        queryBuilder = queryBuilder.ilike('invoice_code', keyword);
      } else {
        // Cocokkan baik invoice tanpa awalan maupun nomor WhatsApp
        const digitsOnly = keyword.replace(/\D/g, '');
        if (digitsOnly.length >= 8) {
          const suffix = digitsOnly.slice(-9);
          queryBuilder = queryBuilder
            .ilike('whatsapp', '%' + suffix + '%')
            .order('created_at', { ascending: false })
            .limit(5);
        } else {
          queryBuilder = queryBuilder.ilike('invoice_code', '%' + keyword + '%').limit(5);
        }
      }

      const { data, error } = await queryBuilder;

      if (error) {
        if (!silent) showAlert('Gagal memeriksa pesanan: ' + error.message, true);
        return;
      }

      renderResults(data || []);
      startAutoRefreshIfNeeded(data || []);
    } finally {
      if (!silent) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = '<span>Lacak Pesanan</span>';
      }
    }
  }

  // 5. Auto-Polling Cadangan Jika Masih Ada Pesanan Pending / Processing
  function startAutoRefreshIfNeeded(orders) {
    const hasActive = (orders || []).some(function (o) {
      const norm = normalizeStatus(o.status);
      return norm === 'pending' || norm === 'processing';
    });

    if (!hasActive) {
      stopPolling();
      return;
    }

    if (pollTimer) return;
    pollTimer = setInterval(async function () {
      if (isPolling || !lastQuery) return;
      isPolling = true;
      try {
        await searchOrders(lastQuery, true);
      } finally {
        isPolling = false;
      }
    }, 5000);
  }

  // 6. Event Listeners
  resultsBox.addEventListener('click', async function (e) {
    const copyBtn = e.target.closest('.js-copy-sn');
    if (!copyBtn) return;

    const snText = copyBtn.getAttribute('data-sn');
    try {
      await navigator.clipboard.writeText(snText);
      showToast('Nomor SN berhasil disalin!');
    } catch (err) {
      showToast('Gagal menyalin otomatis. Salin manual dari kotak SN.');
    }
  });

  queryInput.addEventListener('input', function () {
    clearBtn.hidden = queryInput.value.length === 0;
  });

  clearBtn.addEventListener('click', function () {
    queryInput.value = '';
    clearBtn.hidden = true;
    resultsBox.innerHTML = '';
    hideAlert();
    stopPolling();
    queryInput.focus();
  });

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    const val = queryInput.value.trim();
    if (!val) return;
    stopPolling();
    searchOrders(val, false);
  });

  window.addEventListener('beforeunload', stopPolling);

  // 7. Auto-Load Jika Membuka status.html?invoice=INV-...
  (function initFromUrl() {
    const params = new URLSearchParams(window.location.search);
    const invParam = params.get('invoice') || params.get('q');
    if (invParam) {
      queryInput.value = invParam;
      clearBtn.hidden = false;
      searchOrders(invParam, false);
    }
  })();
})();