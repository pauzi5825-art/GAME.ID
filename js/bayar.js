(function () {
  const sb = (window.GameIDApi && (window.GameIDApi.client || window.GameIDApi.supabase))
    || (window.supabase && typeof SUPABASE_URL !== 'undefined' && typeof SUPABASE_ANON_KEY !== 'undefined'
      ? window.supabase.createClient(SUPABASE_URL.trim(), SUPABASE_ANON_KEY.trim())
      : null);

  document.documentElement.removeAttribute('data-theme');
  try {
    localStorage.removeItem('gameid_theme');
  } catch (e) {}

  // 1. Helper Format, Notifikasi & Generator QRIS Dinamis EMVCo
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

  // 2. Kontrol Pop-Up Status (processing | paid_confirm | completed | failed)
  const popupBackdrop = document.getElementById('payment-popup');
  const animProcessing = document.getElementById('anim-processing');
  const animSuccess = document.getElementById('anim-success');
  const animFailed = document.getElementById('anim-failed');
  const popupTitle = document.getElementById('popup-title');
  const popupDesc = document.getElementById('popup-desc');
  const popupActions = document.getElementById('popup-actions');
  const popupCloseBtn = document.getElementById('popup-close-btn');
  const popupBackBtn = document.getElementById('popup-back-btn');
  const popupHistoryBtn = document.getElementById('popup-history-btn');

  function applyHorizontalPopupActions() {
    if (!popupActions) return;
    popupActions.style.display = 'flex';
    popupActions.style.flexDirection = 'row';
    popupActions.style.alignItems = 'center';
    popupActions.style.justifyContent = 'space-between';
    popupActions.style.gap = '8px';

    [popupCloseBtn, popupBackBtn, popupHistoryBtn].forEach(function (btn) {
      if (!btn) return;
      btn.style.display = 'inline-flex';
      btn.style.flex = '1 1 0';
      btn.style.minWidth = '0';
      btn.style.width = 'auto';
      btn.style.justifyContent = 'center';
      btn.style.whiteSpace = 'nowrap';
      btn.style.padding = '10px 8px';
      btn.style.fontSize = '0.82rem';
    });
  }

  function openStatusPopup(state, customDesc) {
    if (!popupBackdrop) return;
    animProcessing.classList.remove('show');
    animSuccess.classList.remove('show');
    animFailed.classList.remove('show');
    popupActions.classList.remove('show');

    applyHorizontalPopupActions();

    if (state === 'processing') {
      animProcessing.classList.add('show');
      popupActions.classList.add('show');
      popupTitle.textContent = 'Pembelian Sedang Diproses';
      popupDesc.textContent = customDesc || 'Sistem sedang memverifikasi pembayaran dan memproses top-up Anda. Mohon tunggu sebentar...';
    } else if (state === 'paid_confirm') {
      animSuccess.classList.add('show');
      popupActions.classList.add('show');
      popupTitle.textContent = 'Pembayaran Dikonfirmasi!';
      popupDesc.textContent = customDesc || 'Pembayaran telah dikonfirmasi admin dan pesanan sedang dikirim ke akun game Anda.';
    } else if (state === 'completed') {
      animSuccess.classList.add('show');
      popupActions.classList.add('show');
      popupTitle.textContent = 'Pesanan Selesai!';
      popupDesc.textContent = customDesc || 'Pembelian sudah selesai dan item telah berhasil dikirim ke akun game Anda.';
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

  if (popupBackBtn) {
    popupBackBtn.addEventListener('click', function (e) {
      e.preventDefault();
      if (window.history.length > 1) {
        window.history.back();
      } else {
        window.location.href = 'index.html';
      }
    });
  }

  // 3. Data Tujuan Pembayaran (Fallback + Dinamis dari Supabase payment_methods)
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
  let lastNotifiedSignature = '';

  function normalizeStatus(rawStatus) {
    const s = String(rawStatus || 'pending').toLowerCase().trim();
    if (['done', 'completed', 'selesai'].includes(s)) return 'completed';
    if (['berhasil', 'paid', 'success', 'terkonfirmasi'].includes(s)) return 'paid';
    if (['gagal', 'failed', 'ditolak', 'batal', 'cancelled', 'expired'].includes(s)) return 'failed';
    if (['diproses', 'processing', 'verifikasi'].includes(s)) return 'processing';
    return 'pending';
  }

  function isFinalOrderStatus(rawStatus) {
    return ['completed', 'failed'].includes(normalizeStatus(rawStatus));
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
    const norm = normalizeStatus(rawStatus);

    if (norm === 'completed') {
      badge.className = 'status-badge success';
      badge.textContent = 'Selesai';
      if (confirmBtn) confirmBtn.disabled = true;
    } else if (norm === 'paid') {
      badge.className = 'status-badge success';
      badge.textContent = 'Pembayaran Dikonfirmasi';
      if (confirmBtn) confirmBtn.disabled = true;
    } else if (norm === 'failed') {
      badge.className = 'status-badge failed';
      badge.textContent = 'Gagal / Ditolak';
      if (confirmBtn) confirmBtn.disabled = true;
    } else if (norm === 'processing') {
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

    const cardCanvas = document.createElement('canvas');
    cardCanvas.width = 420;
    cardCanvas.height = 540;
    const ctx = cardCanvas.getContext('2d');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 420, 540);
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, 416, 536);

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

    ctx.textAlign = 'center';
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText('GAME.ID, Konter', 210, 102);

    ctx.fillStyle = '#334155';
    ctx.font = '14px sans-serif';
    ctx.fillText('NMID : ID1026661282685', 210, 126);
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText('A01', 210, 148);

    ctx.drawImage(rawCanvas, 80, 165, 260, 260);

    ctx.fillStyle = '#1e293b';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText('SATU QRIS UNTUK SEMUA', 210, 452);

    ctx.fillStyle = '#64748b';
    ctx.font = '11px sans-serif';
    ctx.fillText('Cek aplikasi penyelenggara di: www.aspi-qris.id', 210, 474);
    ctx.fillText('Dicetak oleh: 93600915 (DANA Bisnis)', 210, 496);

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

  function triggerPopupByOrder(order, forceShow) {
    const norm = normalizeStatus(order.status);
    const snText = order.sn_number ? ' (SN: ' + order.sn_number + ')' : '';
    const noteText = order.admin_note ? ' Catatan: ' + order.admin_note : '';
    const signature = norm + '|' + String(order.sn_number || '') + '|' + String(order.updated_at || '') + '|' + String(order.admin_note || '');

    if (norm === 'completed') {
      stopAutoPolling();
      if (forceShow || lastNotifiedSignature !== signature) {
        lastNotifiedSignature = signature;
        openStatusPopup('completed', 'Admin telah mengonfirmasi pesanan selesai dan item telah dikirim ke akun Anda.' + snText + noteText);
      }
    } else if (norm === 'paid') {
      if (forceShow || lastNotifiedSignature !== signature) {
        lastNotifiedSignature = signature;
        openStatusPopup('paid_confirm', 'Pembayaran Anda telah dikonfirmasi oleh admin. Pesanan sedang diproses dan akan segera selesai.');
      }
    } else if (norm === 'failed') {
      stopAutoPolling();
      if (forceShow || lastNotifiedSignature !== signature) {
        lastNotifiedSignature = signature;
        openStatusPopup('failed', 'Transaksi dibatalkan atau ditolak oleh admin.' + noteText);
      }
    } else if (norm === 'processing') {
      if (forceShow) {
        openStatusPopup('processing');
      }
    }
  }

  function renderOrderDetails(order, options) {
    const opts = options || {};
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
    triggerPopupByOrder(order, Boolean(opts.forcePopup));
  }

  // 4. Hitung Mundur 30 Menit dari Waktu Pembuatan Pesanan
  function startCountdown(createdAtIso) {
    const countdownEl = document.getElementById('countdown-text');
    const createdMs = createdAtIso ? new Date(createdAtIso).getTime() : Date.now();
    const deadlineMs = createdMs + 30 * 60 * 1000;

    const timer = setInterval(function () {
      const diff = deadlineMs - Date.now();
      if (diff <= 0) {
        clearInterval(timer);
        countdownEl.textContent = '00:00 (Kedaluwarsa)';
        const norm = currentOrder ? normalizeStatus(currentOrder.status) : 'pending';
        if (currentOrder && norm === 'pending') {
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

  // 5. Tombol Salin Nomor, Nominal & Unduh Gambar QRIS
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

  // 6. Aksi Tombol "Saya Sudah Bayar" & "Cek Status Pesanan"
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

      renderOrderDetails(data, { forcePopup: true });
      const norm = normalizeStatus(data.status);
      if (norm === 'pending') {
        openStatusPopup('processing', 'Pembayaran belum dikonfirmasi. Tekan "Saya Sudah Bayar" setelah melakukan transfer.');
      }
    }, 700);
  });

  // 7. Pantau Perubahan Status Admin Secara Real-Time + Auto-Polling Cadangan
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
              renderOrderDetails(payload.new, { forcePopup: true });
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
          const nextSig = normalizeStatus(data.status) + '|' + String(data.sn_number || '') + '|' + String(data.updated_at || '') + '|' + String(data.admin_note || '');
          const statusChanged = normalizeStatus(data.status) !== normalizeStatus(currentOrder.status);

          if (statusChanged || nextSig !== lastNotifiedSignature) {
            renderOrderDetails(data, { forcePopup: true });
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

  // 8. Muat Konfigurasi Pembayaran & Data Pesanan Berdasarkan ?invoice=...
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

    renderOrderDetails(orderData, { forcePopup: false });
    startCountdown(orderData.created_at);
    subscribeOrderUpdates(orderData.id);
  }

  initPaymentPage();
})();
