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

  // 2. Helper Format & Notifikasi
  function formatRp(num) {
    return 'Rp ' + Number(num || 0).toLocaleString('id-ID');
  }

  function showToast(msg, isError) {
    const banner = document.getElementById('status-banner');
    const text = document.getElementById('status-text');
    const icon = document.getElementById('status-icon');
    if (!banner || !text) return;

    banner.className = 'status-banner show' + (isError ? ' error' : '');
    if (icon) icon.textContent = isError ? 'error' : 'check_circle';
    text.textContent = msg;

    setTimeout(function () {
      banner.classList.remove('show');
    }, 3200);
  }

  // 3. Kontrol Pop-Up Status (processing | success | failed)
  const popupBackdrop = document.getElementById('payment-popup');
  const animProcessing = document.getElementById('anim-processing');
  const animSuccess = document.getElementById('anim-success');
  const animFailed = document.getElementById('anim-failed');
  const popupTitle = document.getElementById('popup-title');
  const popupDesc = document.getElementById('popup-desc');
  const popupActions = document.getElementById('popup-actions');
  const popupCloseBtn = document.getElementById('popup-close-btn');

  function openStatusPopup(state, customDesc) {
    if (!popupBackdrop) return;
    animProcessing.classList.remove('show');
    animSuccess.classList.remove('show');
    animFailed.classList.remove('show');
    popupActions.classList.remove('show');

    if (state === 'processing') {
      animProcessing.classList.add('show');
      popupTitle.textContent = 'Pembelian Sedang Diproses';
      popupDesc.textContent = customDesc || 'Sistem sedang memverifikasi pembayaran dan memproses top-up Anda. Mohon tunggu sebentar...';
    } else if (state === 'success') {
      animSuccess.classList.add('show');
      popupActions.classList.add('show');
      popupTitle.textContent = 'Pembelian Berhasil!';
      popupDesc.textContent = customDesc || 'Pembayaran terverifikasi dan item telah berhasil dikirim ke ID akun game Anda.';
    } else if (state === 'failed') {
      animFailed.classList.add('show');
      popupActions.classList.add('show');
      popupTitle.textContent = 'Pembayaran Gagal / Ditolak';
      popupDesc.textContent = customDesc || 'Transaksi dibatalkan, ditolak, atau melewati batas waktu pembayaran.';
    }

    popupBackdrop.classList.add('open');
  }

  if (popupCloseBtn) {
    popupCloseBtn.addEventListener('click', function () {
      popupBackdrop.classList.remove('open');
    });
  }

  // 4. Data Nomor Tujuan E-Wallet
  const WALLET_DESTINATIONS = {
    DANA: { number: '0857-0000-0000', holder: 'a.n. GAME.ID (DANA)' },
    GoPay: { number: '0857-0000-0000', holder: 'a.n. GAME.ID (GoPay)' },
    OVO: { number: '0857-0000-0000', holder: 'a.n. GAME.ID (OVO)' },
    ShopeePay: { number: '0857-0000-0000', holder: 'a.n. GAME.ID (ShopeePay)' }
  };

  let currentOrder = null;
  let realtimeChannel = null;
  let pollTimer = null;
  let isPolling = false;

  function isFinalOrderStatus(rawStatus) {
    const s = String(rawStatus || '').toLowerCase();
    return ['berhasil', 'paid', 'success', 'done', 'completed', 'gagal', 'failed', 'ditolak', 'batal', 'cancelled', 'expired'].includes(s);
  }

  function stopAutoPolling() {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  function applyStatusBadge(rawStatus) {
    const badge = document.getElementById('order-status-badge');
    const confirmBtn = document.getElementById('btn-confirm-paid');
    const s = (rawStatus || 'pending').toLowerCase();

    if (['berhasil', 'paid', 'success', 'done', 'completed'].includes(s)) {
      badge.className = 'status-badge success';
      badge.textContent = 'Berhasil';
      if (confirmBtn) confirmBtn.disabled = true;
    } else if (['gagal', 'failed', 'ditolak', 'batal', 'cancelled', 'expired'].includes(s)) {
      badge.className = 'status-badge failed';
      badge.textContent = 'Gagal / Ditolak';
      if (confirmBtn) confirmBtn.disabled = true;
    } else if (['diproses', 'processing', 'verifikasi'].includes(s)) {
      badge.className = 'status-badge pending';
      badge.textContent = 'Sedang Diproses';
      if (confirmBtn) confirmBtn.disabled = true;
    } else {
      badge.className = 'status-badge pending';
      badge.textContent = 'Menunggu Bayar';
      if (confirmBtn) confirmBtn.disabled = false;
    }
  }

  function renderOrderDetails(order) {
    currentOrder = order;
    const method = order.payment_method || 'DANA';
    const dest = WALLET_DESTINATIONS[method] || { number: '0857-0000-0000', holder: 'a.n. GAME.ID' };
    const totalPrice = order.total_price || order.total_amount || 0;
    const itemName = order.item_name || order.product_name || '-';
    const playerId = order.player_id || (order.zone_id ? `${order.target_id} (${order.zone_id})` : (order.target_id || '-'));

    document.getElementById('invoice-code-text').textContent = order.invoice_code || '-';
    document.getElementById('payment-method-name').textContent = method;
    document.getElementById('dest-account-number').textContent = dest.number;
    document.getElementById('dest-account-holder').textContent = dest.holder;
    document.getElementById('pay-total-amount').textContent = formatRp(totalPrice);

    document.getElementById('detail-game').textContent = order.game_name || '-';
    document.getElementById('detail-item').textContent = itemName;
    document.getElementById('detail-player').textContent = playerId;
    document.getElementById('detail-time').textContent = order.created_at
      ? new Date(order.created_at).toLocaleString('id-ID', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit'
        }) + ' WIB'
      : '-';

    applyStatusBadge(order.status);

    // Tampilkan pop-up sesuai status terkini di database
    const s = (order.status || '').toLowerCase();
    if (['berhasil', 'paid', 'success', 'done', 'completed'].includes(s)) {
      stopAutoPolling();
      const snInfo = order.sn_number ? ` (Kode SN: ${order.sn_number})` : '';
      openStatusPopup('success', 'Pembayaran terverifikasi dan item telah berhasil dikirim ke akun game Anda.' + snInfo);
    } else if (['gagal', 'failed', 'ditolak', 'batal', 'cancelled', 'expired'].includes(s)) {
      stopAutoPolling();
      const noteInfo = order.admin_note ? ` Alasan: ${order.admin_note}` : '';
      openStatusPopup('failed', 'Transaksi dibatalkan atau ditolak oleh admin.' + noteInfo);
    } else if (['diproses', 'processing', 'verifikasi'].includes(s)) {
      openStatusPopup('processing');
    }
  }

  // 5. Hitung Mundur 30 Menit dari Waktu Pembuatan Pesanan
  function startCountdown(createdAtIso) {
    const countdownEl = document.getElementById('countdown-text');
    const createdMs = createdAtIso ? new Date(createdAtIso).getTime() : Date.now();
    const deadlineMs = createdMs + 30 * 60 * 1000;

    const timer = setInterval(function () {
      const diff = deadlineMs - Date.now();
      if (diff <= 0) {
        clearInterval(timer);
        countdownEl.textContent = '00:00 (Kedaluwarsa)';
        const st = (currentOrder && currentOrder.status || '').toLowerCase();
        if (currentOrder && (st === 'menunggu' || st === 'pending')) {
          stopAutoPolling();
          applyStatusBadge('cancelled');
          openStatusPopup('failed', 'Waktu pembayaran 30 menit telah habis. Silakan buat pesanan ulang.');
        }
        return;
      }
      const mins = Math.floor(diff / 60000);
      const secs = Math.floor((diff % 60000) / 1000);
      countdownEl.textContent = String(mins).padStart(2, '0') + ':' + String(secs).padStart(2, '0');
    }, 1000);
  }

  // 6. Tombol Salin Nomor & Nominal
  document.getElementById('copy-number-btn').addEventListener('click', function () {
    const num = document.getElementById('dest-account-number').textContent.replace(/-/g, '');
    navigator.clipboard.writeText(num).then(function () {
      showToast('Nomor e-wallet berhasil disalin.', false);
    });
  });

  document.getElementById('copy-amount-btn').addEventListener('click', function () {
    if (!currentOrder) return;
    const rawAmount = currentOrder.total_price || currentOrder.total_amount || 0;
    navigator.clipboard.writeText(String(rawAmount)).then(function () {
      showToast('Nominal transfer berhasil disalin.', false);
    });
  });

  // 7. Aksi Tombol "Saya Sudah Bayar" & "Cek Status Pesanan"
  document.getElementById('btn-confirm-paid').addEventListener('click', async function () {
    if (!sb || !currentOrder) return;

    openStatusPopup('processing', 'Konfirmasi pembayaran dikirim. Menunggu verifikasi admin...');

    const { error } = await sb
      .from('orders')
      .update({ status: 'processing' })
      .eq('id', currentOrder.id);

    if (error) {
      openStatusPopup('failed', 'Gagal mengirim konfirmasi: ' + error.message);
      return;
    }

    currentOrder.status = 'processing';
    applyStatusBadge('processing');
  });

  document.getElementById('btn-check-status').addEventListener('click', async function () {
    if (!sb || !currentOrder) return;

    openStatusPopup('processing', 'Memeriksa status terbaru dari server...');

    const { data, error } = await sb
      .from('orders')
      .select('*')
      .eq('id', currentOrder.id)
      .single();

    setTimeout(function () {
      if (error || !data) {
        openStatusPopup('failed', 'Gagal memuat status pesanan. Coba lagi beberapa saat.');
        return;
      }

      renderOrderDetails(data);
      const s = (data.status || '').toLowerCase();
      if (s === 'menunggu' || s === 'pending') {
        openStatusPopup('processing', 'Pembayaran belum dikonfirmasi. Tekan "Saya Sudah Bayar" setelah melakukan transfer.');
      }
    }, 700);
  });

  // 8. Pantau Perubahan Status Admin Secara Real-Time + Auto-Polling Cadangan
  function subscribeOrderUpdates(orderId) {
    if (!sb || !orderId) return;

    // A. Jalur Utama: Supabase Realtime (Instan)
    if (!realtimeChannel) {
      realtimeChannel = sb
        .channel('order-status-' + orderId)
        .on(
          'postgres_changes',
          { event: 'UPDATE', schema: 'public', table: 'orders', filter: 'id=eq.' + orderId },
          function (payload) {
            if (payload && payload.new) {
              renderOrderDetails(payload.new);
            }
          }
        )
        .subscribe();
    }

    // B. Jalur Cadangan: Auto-polling setiap 4 detik jika status belum final
    if (currentOrder && isFinalOrderStatus(currentOrder.status)) return;

    stopAutoPolling();
    pollTimer = setInterval(async function () {
      if (!currentOrder || isPolling) return;

      if (isFinalOrderStatus(currentOrder.status)) {
        stopAutoPolling();
        return;
      }

      isPolling = true;
      try {
        const { data, error } = await sb
          .from('orders')
          .select('*')
          .eq('id', orderId)
          .single();

        if (!error && data) {
          const statusChanged = data.status !== currentOrder.status;
          const snChanged = (data.sn_number || '') !== (currentOrder.sn_number || '');
          const noteChanged = (data.admin_note || '') !== (currentOrder.admin_note || '');

          if (statusChanged || snChanged || noteChanged) {
            renderOrderDetails(data);
          }
        }
      } catch (err) {
        // Abaikan error jaringan sementara; siklus polling berikutnya akan mencoba lagi
      } finally {
        isPolling = false;
      }
    }, 4000);
  }

  window.addEventListener('beforeunload', function () {
    stopAutoPolling();
    if (sb && realtimeChannel) {
      sb.removeChannel(realtimeChannel);
    }
  });

  // 9. Muat Data Pesanan Berdasarkan ?invoice=...
  async function initPaymentPage() {
    if (!sb) {
      showToast('Koneksi Supabase belum siap.', true);
      return;
    }

    const params = new URLSearchParams(window.location.search);
    const invoiceParam = params.get('invoice');

    if (!invoiceParam) {
      showToast('Kode invoice tidak ditemukan. Mengalihkan ke riwayat akun...', true);
      setTimeout(function () {
        window.location.href = 'akun.html';
      }, 1800);
      return;
    }

    const { data: cfgData } = await sb.from('admin_config').select('*').limit(1);
    if (cfgData && cfgData.length > 0 && cfgData[0].payment_number) {
      Object.keys(WALLET_DESTINATIONS).forEach(function (key) {
        WALLET_DESTINATIONS[key].number = cfgData[0].payment_number;
      });
    }

    const { data: orderData, error } = await sb
      .from('orders')
      .select('*')
      .eq('invoice_code', invoiceParam)
      .single();

    if (error || !orderData) {
      showToast('Pesanan dengan invoice ' + invoiceParam + ' tidak ditemukan.', true);
      return;
    }

    renderOrderDetails(orderData);
    startCountdown(orderData.created_at);
    subscribeOrderUpdates(orderData.id);
  }

  initPaymentPage();
})();
