document.addEventListener('DOMContentLoaded', function () {
  // 1. Pencarian Game & Produk Langsung
  const searchInput = document.getElementById('marketplace-search');
  if (searchInput) {
    searchInput.addEventListener('input', function () {
      const q = searchInput.value.trim().toLowerCase();
      const items = document.querySelectorAll('.poster-slot-item, .thematic-card, .product-card');
      items.forEach(function (el) {
        const text = (el.textContent || '').toLowerCase();
        el.style.display = !q || text.indexOf(q) !== -1 ? '' : 'none';
      });
    });
  }

  // 2. Hitung Mundur Promo Tematik
  const countdownEl = document.querySelector('.countdown-pill');
  if (countdownEl) {
    let totalSeconds = 2 * 3600 + 14 * 60 + 50;
    setInterval(function () {
      if (totalSeconds <= 0) return;
      totalSeconds -= 1;
      const h = String(Math.floor(totalSeconds / 3600)).padStart(2, '0');
      const m = String(Math.floor((totalSeconds % 3600) / 60)).padStart(2, '0');
      const s = String(totalSeconds % 60).padStart(2, '0');
      countdownEl.textContent = h + ':' + m + ':' + s;
    }, 1000);
  }

  // 3. Buka & Tutup Menu Samping (Hamburger Drawer)
  const drawerBackdrop = document.getElementById('drawer-backdrop');
  const openMenuBtn = document.getElementById('open-menu');
  const closeMenuBtn = document.getElementById('close-menu');

  if (openMenuBtn && drawerBackdrop) {
    openMenuBtn.addEventListener('click', function () {
      drawerBackdrop.classList.add('open');
    });
  }

  if (closeMenuBtn && drawerBackdrop) {
    closeMenuBtn.addEventListener('click', function () {
      drawerBackdrop.classList.remove('open');
    });
    drawerBackdrop.addEventListener('click', function (e) {
      if (e.target === drawerBackdrop) {
        drawerBackdrop.classList.remove('open');
      }
    });
  }

  document.querySelectorAll('.drawer-link').forEach(function (link) {
    link.addEventListener('click', function () {
      if (drawerBackdrop) drawerBackdrop.classList.remove('open');
    });
  });
});