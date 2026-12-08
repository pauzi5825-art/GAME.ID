(function () {
  // 1. Live Search Filter
  const searchInput = document.getElementById('marketplace-search');
  if (searchInput) {
    searchInput.addEventListener('input', () => {
      const q = searchInput.value.trim().toLowerCase();
      const items = document.querySelectorAll('.poster-slot-item, .thematic-card, .product-card');
      items.forEach((el) => {
        const text = (el.textContent || '').toLowerCase();
        el.style.display = !q || text.includes(q) ? '' : 'none';
      });
    });
  }

  // 2. Promo Tematik Countdown Timer
  const countdownEl = document.querySelector('.countdown-pill');
  if (countdownEl) {
    let totalSeconds = 2 * 3600 + 14 * 60 + 50;
    setInterval(() => {
      if (totalSeconds <= 0) return;
      totalSeconds -= 1;
      const h = String(Math.floor(totalSeconds / 3600)).padStart(2, '0');
      const m = String(Math.floor((totalSeconds % 3600) / 60)).padStart(2, '0');
      const s = String(totalSeconds % 60).padStart(2, '0');
      countdownEl.textContent = `${h}:${m}:${s}`;
    }, 1000);
  }

  // 3. Reviews Carousel Pagination Dots
  const reviewsCarousel = document.querySelector('.reviews-carousel');
  const dots = document.querySelectorAll('.pagination-dots span');
  if (reviewsCarousel && dots.length) {
    reviewsCarousel.addEventListener('scroll', () => {
      const maxScroll = reviewsCarousel.scrollWidth - reviewsCarousel.clientWidth;
      const ratio = maxScroll > 0 ? reviewsCarousel.scrollLeft / maxScroll : 0;
      const activeIdx = Math.min(dots.length - 1, Math.round(ratio * (dots.length - 1)));
      dots.forEach((dot, idx) => {
        dot.className = idx === activeIdx ? 'dot-active' : 'dot';
      });
    });
  }

  // 4. Hamburger Menu Drawer
  const drawerBackdrop = document.getElementById('drawer-backdrop');
  const openMenuBtn = document.getElementById('open-menu');
  const closeMenuBtn = document.getElementById('close-menu');

  if (openMenuBtn && drawerBackdrop) {
    openMenuBtn.addEventListener('click', () => drawerBackdrop.classList.add('open'));
  }
  if (closeMenuBtn && drawerBackdrop) {
    closeMenuBtn.addEventListener('click', () => drawerBackdrop.classList.remove('open'));
    drawerBackdrop.addEventListener('click', (e) => {
      if (e.target === drawerBackdrop) drawerBackdrop.classList.remove('open');
    });
  }
  document.querySelectorAll('.drawer-link').forEach((link) => {
    link.addEventListener('click', () => {
      if (drawerBackdrop) drawerBackdrop.classList.remove('open');
    });
  });
  // 5. Cek Status Login Pengguna di Header Beranda
  async function syncHeaderAuth() {
    if (!window.GameIDApi) return;
    const authBtn = document.getElementById('header-auth-btn');
    if (!authBtn) return;

    const user = await window.GameIDApi.getCurrentUser();
    if (user) {
      authBtn.textContent = 'Akun Saya';
      authBtn.href = 'akun.html';
    }
  }
  syncHeaderAuth();
})();
