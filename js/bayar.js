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

  // 2. Helper Format, Notifikasi & Generator QRIS Dinamis EMVCo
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

  function computeQrisCrc16(str) {
    let crc = 0xFFFF;
    for (let c = 0; c < str.length; c++) {
      crc ^= str.charCodeAt(c) << 8;
      for (let i = 0; i < 8; i++) {
        if (crc & 0x8000) {
          crc = (crc << 1) ^ 0x1021;
        } else {
          crc = crc << 1;
        }
      }
    }
    return (crc & 0xFFFF).toString(16).toUpperCase().padStart(4, '0');
  }

  function buildDynamicQrisPayload(staticPayload, amountRupiah) {
    const clean = String(staticPayload || '').trim();
    const amountStr = String(Math.round(Number(amountRupiah) || 0));
    if (!clean.startsWith('000201') || amountStr === '0') return clean;

    let withoutCrc = clean.slice(0, -4).replace('010211', '010212');
    const tag54 = '54' + String(amountStr.length).padStart(2, '0') + amountStr;

    const parts = withoutCrc.split('5802ID');
    if (parts.length !== 2) return clean;

    const nextPayload = parts[0] + tag54 + '5802ID' + parts[1];
    return nextPayload + computeQrisCrc16(nextPayload);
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

  // 4. Data Tujuan Pembayaran (Fallback + Dinamis dari Supabase payment_methods)
  const WALLET_DESTINATIONS = {
    dana: { type: 'ewallet', number: '0857-0000-0000', holder: 'a.n. GAME.ID (DANA)', logo_url: '', qris_url: '', qris_payload: '' },
    gopay: { type: 'ewallet', number: '0857-0000-0000', holder: 'a.n. GAME.ID (GoPay)', logo_url: '', qris_url: '', qris_payload: '' },
    ovo: { type: 'ewallet', number: '0857-0000-0000', holder: 'a.n. GAME.ID (OVO)', logo_url: '', qris_url: '', qris_payload: '' },
    shopeepay: { type: 'ewallet', number: '0857-0000-0000', holder: 'a.n. GAME.ID (ShopeePay)', logo_url: '', qris_url: '', qris_payload: '' },
    qris: { type: 'qris', number: '-', holder: 'a.n. GAME.ID, Konter', logo_url: '', qris_url: '', qris_payload: '' }
  };

  let currentOrder = null;
  let realtimeChannel = null;
  let pollTimer = null;
  let isPolling = false;
  let dynamicQrisDataUrl = '';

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

  function renderDynamicQrCode(containerEl, payloadText) {
    containerEl.innerHTML = '';
    dynamicQrisDataUrl = '';

    if (typeof window.QRCode !== 'function') return false;

    // 1. Buat QR mentah di elemen sementara
    const tempDiv = document.createElement('div');
    new window.QRCode(tempDiv, {
      text: payloadText,
      width: 260,
      height: 260,
      colorDark: '#000000',
      colorLight: '#ffffff',
      correctLevel: window.QRCode.CorrectLevel.M
    });

    const rawCanvas = tempDiv.querySelector('canvas');
    if (!rawCanvas) return false;

    // 2. Gambar Kartu Resmi QRIS GAME.ID di HTML5 Canvas
    const cardCanvas = document.createElement('canvas');
    cardCanvas.width = 420;
    cardCanvas.height = 540;
    const ctx = cardCanvas.getContext('2d');

    // Latar putih & border kartu
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 420, 540);
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, 416, 536);

    // Aksen segitiga merah khas poster QRIS nasional
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.moveTo(0, 175);
    ctx.lineTo(52, 245);
    ctx.lineTo(0, 315);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(420, 390);
    ctx.lineTo(295, 540);
    ctx.lineTo(420, 540);
    ctx.closePath();
    ctx.fill();

    // Header QRIS & GPN
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 28px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('QRIS', 28, 52);

    ctx.font = '11px sans-serif';
    ctx.fillStyle = '#475569';
    ctx.fillText('QR Code Standar', 102, 40);
    ctx.fillText('Pembayaran Nasional', 102, 54);

    ctx.fillStyle = '#1d4ed8';
    ctx.font = 'bold 20px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('GPN', 392, 50);

    // Identitas Merchant & NMID
    ctx.textAlign = 'center';
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText('GAME.ID, Konter', 210, 102);

    ctx.fillStyle = '#334155';
    ctx.font = '14px sans-serif';
    ctx.fillText('NMID : ID1026661282685', 210, 126);
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText('A01', 210, 148);

    // Tempel Matriks QR Dinamis di Tengah
    ctx.drawImage(rawCanvas, 80, 165, 260, 260);

    // Footer Standar QRIS
    ctx.fillStyle = '#1e293b';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText('SATU QRIS UNTUK SEMUA', 210, 452);

    ctx.fillStyle = '#64748b';
    ctx.font = '11px sans-serif';
    ctx.fillText('Cek aplikasi penyelenggara di: www.aspi-qris.id', 210, 474);
    ctx.fillText('Dicetak oleh: 93600915 (DANA Bisnis)', 210, 496);

    // Ubah ukuran wadah tampilan di halaman bayar.html agar proporsional
    containerEl.style.width = '240px';
    containerEl.style.height = 'auto';
    containerEl.style.padding = '0';
    containerEl.style.overflow = 'hidden';

    dynamicQrisDataUrl = cardCanvas.toDataURL('image/png');
    const previewImg = document.createElement('img');
    previewImg.src = dynamicQrisDataUrl;
    previewImg.alt = 'Kartu QRIS GAME.ID, Konter';
    previewImg.style.width = '100%';
    previewImg.style.display = 'block';
    previewImg.style.borderRadius = '12px';
    containerEl.appendChild(previewImg);

    return true;
  }

  function renderDestinationInfo(methodName, totalAmount) {
    const key = String(methodName || 'DANA').trim().toLowerCase();
    const dest = WALLET_DESTINATIONS[key] || {
      type: key.includes('qris') ? 'qris' : 'ewallet',
      number: '0857-0000-0000',
      holder: 'a.n. GAME.ID',
      logo_url: '',
      qris_url: '',
      qris_payload: ''
    };

    const numRow = document.getElementById('account-number-row');
    const qrisBox = document.getElementById('qris-box');
    const dynamicBox = document.getElementById('dynamic-qris-render');
    const qrisImg = document.getElementById('dest-qris-img');
    const qrisHolder = document.getElementById('qris-holder-text');
    const logoImg = document.getElementById('payment-method-logo');
    const fallbackIcon = document.getElementById('payment-method-fallback-icon');

    document.getElementById('payment-method-name').textContent = methodName || 'DANA';
    document.getElementById('dest-account-number').textContent = dest.number || '-';
    document.getElementById('dest-account-holder').textContent = dest.holder || 'a.n. GAME.ID';

    // Tampilkan logo metode pembayaran bila tersedia
    if (logoImg && fallbackIcon) {
      if (dest.logo_url && dest.logo_url.trim() !== '') {
        logoImg.src = dest.logo_url.trim();
        logoImg.alt = methodName || 'Logo Pembayaran';
        logoImg.style.display = 'block';
        fallbackIcon.style.display = 'none';
      } else {
        logoImg.style.display = 'none';
        fallbackIcon.style.display = 'inline-flex';
        fallbackIcon.textContent = (dest.type === 'qris' || key.includes('qris')) ? 'qr_code_2' : 'account_balance_wallet';
      }
    }

    const rawPayload = String(dest.qris_payload || '').trim()
      || (String(dest.number || '').trim().startsWith('000201') ? String(dest.number).trim() : '');
    const hasStaticImg = Boolean(dest.qris_url && dest.qris_url.trim() !== '');
    const isQrisOnly = dest.type === 'qris' || key.includes('qris') || Boolean(rawPayload) || !dest.number || dest.number === '-';

    if (qrisBox) {
      if (rawPayload) {
        const dynamicPayload = buildDynamicQrisPayload(rawPayload, totalAmount);
        const rendered = dynamicBox ? renderDynamicQrCode(dynamicBox, dynamicPayload) : false;

        if (rendered) {
          dynamicBox.style.display = 'block';
          if (qrisImg) qrisImg.style.display = 'none';
          qrisBox.style.display = 'block';
          if (qrisHolder) {
            qrisHolder.textContent = (dest.holder || 'GAME.ID') + ' — Nominal ' + formatRp(totalAmount) + ' otomatis terisi saat di-scan';
          }
        } else if (hasStaticImg && qrisImg) {
          if (dynamicBox) dynamicBox.style.display = 'none';
          qrisImg.src = dest.qris_url.trim();
          qrisImg.style.display = 'block';
          qrisBox.style.display = 'block';
        }
      } else if (hasStaticImg && qrisImg) {
        if (dynamicBox) dynamicBox.style.display = 'none';
        qrisImg.src = dest.qris_url.trim();
        qrisImg.style.display = 'block';
        qrisBox.style.display = 'block';
        if (qrisHolder && dest.holder) {
          qrisHolder.textContent = dest.holder + ' — Scan atau unduh QRIS di bawah';
        }
      } else {
        qrisBox.style.display = 'none';
      }
    }

    if (numRow) {
      numRow.style.display = isQrisOnly && (Boolean(rawPayload) || hasStaticImg) ? 'none' : 'flex';
    }
  }

  function renderOrderDetails(order) {
    currentOrder = order;
    const method = order.payment_method || 'DANA';
    const totalPrice = order.total_price || order.total_amount || 0;
    const itemName = order.item_name || order.product_name || '-';
    const playerId = order.player_id || (order.zone_id ? `${order.target_id} (${order.zone_id})` : (order.target_id || '-'));

    document.getElementById('invoice-code-text').textContent = order.invoice_code || '-';
    renderDestinationInfo(method, totalPrice);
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
      openStatusPopup('success', 'Pembayaran terverifikasi dan item telah berhasil dikirim ke akun Anda.' + snInfo);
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

  // 6. Tombol Salin Nomor, Nominal & Unduh Gambar QRIS
  document.getElementById('copy-number-btn').addEventListener('click', function () {
    const num = document.getElementById('dest-account-number').textContent.replace(/-/g, '');
    navigator.clipboard.writeText(num).then(function () {
      showToast('Nomor tujuan berhasil disalin.', false);
    });
  });

  document.getElementById('copy-amount-btn').addEventListener('click', function () {
    if (!currentOrder) return;
    const rawAmount = currentOrder.total_price || currentOrder.total_amount || 0;
    navigator.clipboard.writeText(String(rawAmount)).then(function () {
      showToast('Nominal transfer berhasil disalin.', false);
    });
  });

  const downloadQrisBtn = document.getElementById('download-qris-btn');
  if (downloadQrisBtn) {
    downloadQrisBtn.addEventListener('click', async function () {
      const invoiceSuffix = currentOrder && currentOrder.invoice_code ? '-' + currentOrder.invoice_code : '';
      const fileName = 'QRIS-GAMEID' + invoiceSuffix + '.png';

      if (dynamicQrisDataUrl) {
        const link = document.createElement('a');
        link.href = dynamicQrisDataUrl;
        link.download = fileName;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        showToast('Gambar QRIS (nominal otomatis) berhasil diunduh.', false);
        return;
      }

      const qrisImg = document.getElementById('dest-qris-img');
      const imgUrl = qrisImg && qrisImg.src ? qrisImg.src : '';
      if (!imgUrl) {
        showToast('Gambar QRIS belum tersedia untuk diunduh.', true);
        return;
      }

      try {
        const res = await fetch(imgUrl, { mode: 'cors' });
        if (!res.ok) throw new Error('Gagal mengambil file gambar');
        const blob = await res.blob();
        const blobUrl = URL.createObjectURL(blob);

        const link = document.createElement('a');
        link.href = blobUrl;
        link.download = fileName;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(function () {
          URL.revokeObjectURL(blobUrl);
        }, 1500);

        showToast('Gambar QRIS berhasil diunduh.', false);
      } catch (err) {
        window.open(imgUrl, '_blank', 'noopener');
        showToast('Membuka gambar QRIS di tab baru untuk disimpan.', false);
      }
    });
  }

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

  // 9. Muat Konfigurasi Pembayaran & Data Pesanan Berdasarkan ?invoice=...
  async function loadPaymentDestinations() {
    const { data: pmData, error: pmError } = await sb
      .from('payment_methods')
      .select('*')
      .eq('is_active', true);

    if (!pmError && Array.isArray(pmData) && pmData.length > 0) {
      pmData.forEach(function (row) {
        const k = String(row.name || '').trim().toLowerCase();
        if (!k) return;
        const holderText = row.account_name
          ? (row.account_name.toLowerCase().startsWith('a.n.') ? row.account_name : 'a.n. ' + row.account_name)
          : ('a.n. GAME.ID (' + row.name + ')');

        const rawAccNum = String(row.account_number || '').trim();
        const isPayload = rawAccNum.startsWith('000201');

        WALLET_DESTINATIONS[k] = {
          type: String(row.type || (k.includes('qris') ? 'qris' : 'ewallet')).toLowerCase(),
          number: isPayload ? '-' : (rawAccNum || '-'),
          holder: holderText,
          logo_url: row.logo_url || '',
          qris_url: row.qris_image_url || row.qris_url || '',
          qris_payload: isPayload ? rawAccNum : (row.qris_payload || '')
        };
      });
      return;
    }

    const { data: cfgData } = await sb.from('admin_config').select('*').limit(1);
    if (cfgData && cfgData.length > 0 && cfgData[0].payment_number) {
      Object.keys(WALLET_DESTINATIONS).forEach(function (key) {
        if (key !== 'qris') {
          WALLET_DESTINATIONS[key].number = cfgData[0].payment_number;
        }
      });
    }
  }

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

    await loadPaymentDestinations();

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