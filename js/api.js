const SUPABASE_URL = 'https://tmxgbnvravjjzkjvfcwtp.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRteGdidnZyYXZqanpranZjd3RwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY2NjYwODYsImV4cCI6MjExMjI0MjA4Nn0.a75kzAsBlcsKasalnyifF-9ziFT2gEtdMW32LhskfYM';

(function () {
  if (!window.supabase || typeof window.supabase.createClient !== 'function') {
    alert('Error: SDK Supabase CDN gagal dimuat. Pastikan koneksi internet aktif dan refresh halaman.');
    return;
  }

  let client;
  try {
    client = window.supabase.createClient(SUPABASE_URL.trim(), SUPABASE_ANON_KEY.trim());
  } catch (err) {
    alert('Error konfigurasi Supabase di api.js: ' + err.message);
    return;
  }

  function generateInvoiceCode() {
    const now = new Date();
    const datePart = [
      now.getFullYear(),
      String(now.getMonth() + 1).padStart(2, '0'),
      String(now.getDate()).padStart(2, '0')
    ].join('');
    const randPart = Math.random().toString(36).substring(2, 7).toUpperCase();
    return `INV-${datePart}-${randPart}`;
  }

  window.GameIDApi = {
    client,
    supabase: client,

    async signUp({ email, password, fullName, whatsapp }) {
      const { data, error } = await client.auth.signUp({
        email,
        password,
        options: {
          data: { full_name: fullName, whatsapp }
        }
      });
      if (error) throw error;
      return data;
    },

    async signIn({ email, password }) {
      const { data, error } = await client.auth.signInWithPassword({ email, password });
      if (error) throw error;
      return data;
    },

    async signOut() {
      const { error } = await client.auth.signOut();
      if (error) throw error;
    },

    async resetPassword(email) {
      const basePath = window.location.pathname.startsWith('/GAME.ID') ? '/GAME.ID' : '';
      const redirectTo = `${window.location.origin}${basePath}/masuk.html`;
      const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo });
      if (error) throw error;
    },

    async getCurrentUser() {
      const { data: { user }, error } = await client.auth.getUser();
      if (error || !user) return null;

      const { data: profile } = await client
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .single();

      return { ...user, profile: profile || null };
    },

    async getGames(category = null) {
      let query = client.from('games').select('*').eq('is_active', true).order('name');
      if (category) query = query.eq('category', category);

      const { data, error } = await query;
      if (error) throw error;
      return data || [];
    },

    async getGameBySlug(slug) {
      const { data, error } = await client
        .from('games')
        .select('*, products(*)')
        .eq('slug', slug)
        .eq('is_active', true)
        .single();

      if (error) throw error;
      if (data && Array.isArray(data.products)) {
        data.products = data.products
          .filter((p) => p.is_active)
          .sort((a, b) => a.price - b.price);
      }
      return data;
    },

    async createOrder({ gameId, productId, playerId, playerServer, whatsapp, paymentMethod, totalAmount }) {
      const { data: { user } } = await client.auth.getUser();
      const invoiceCode = generateInvoiceCode();

      const payload = {
        invoice_code: invoiceCode,
        user_id: user ? user.id : null,
        game_id: gameId,
        product_id: productId,
        player_id: playerId,
        player_server: playerServer || null,
        whatsapp,
        payment_method: paymentMethod,
        total_amount: totalAmount,
        status: 'pending'
      };

      const { data, error } = await client
        .from('orders')
        .insert(payload)
        .select('*, games(name, slug), products(name)')
        .single();

      if (error) throw error;
      return data;
    },

    async getOrderByInvoice(invoiceCode) {
      const { data, error } = await client
        .from('orders')
        .select('*, games(name, slug), products(name)')
        .eq('invoice_code', invoiceCode.trim().toUpperCase())
        .single();

      if (error) throw error;
      return data;
    },

    async getMyOrders() {
      const { data: { user } } = await client.auth.getUser();
      if (!user) return [];

      const { data, error } = await client
        .from('orders')
        .select('*, games(name, slug), products(name)')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });

      if (error) throw error;
      return data || [];
    },

    async getAllOrdersAdmin() {
      const { data, error } = await client
        .from('orders')
        .select('*, games(name), products(name)')
        .order('created_at', { ascending: false });

      if (error) throw error;
      return data || [];
    },

    async updateOrderStatus(orderId, status) {
      const { data, error } = await client
        .from('orders')
        .update({ status, updated_at: new Date().toISOString() })
        .eq('id', orderId)
        .select()
        .single();

      if (error) throw error;
      return data;
    },

    async saveGame(gamePayload) {
      const { data, error } = await client
        .from('games')
        .upsert(gamePayload, { onConflict: 'slug' })
        .select()
        .single();

      if (error) throw error;
      return data;
    },

    async saveProduct(productPayload) {
      const { data, error } = await client
        .from('products')
        .upsert(productPayload)
        .select()
        .single();

      if (error) throw error;
      return data;
    }
  };

  /* === SINKRONISASI OTOMATIS BANNER UTAMA & PROMO TEMATIK === */
  function initHomeBannerSync() {
    function formatCountdown(ms) {
      if (ms <= 0) return '00:00:00';
      const sec = Math.floor(ms / 1000);
      const h = String(Math.floor(sec / 3600)).padStart(2, '0');
      const m = String(Math.floor((sec % 3600) / 60)).padStart(2, '0');
      const s = String(sec % 60).padStart(2, '0');
      return `${h}:${m}:${s}`;
    }

    client
      .from('banners')
      .select('*')
      .eq('is_active', true)
      .order('created_at', { ascending: false })
      .then(function ({ data, error }) {
        if (error || !data || !data.length) return;

        // 1. Update Kartu Banner Utama (Hero)
        const heroes = data.filter((r) => (r.section || 'hero') === 'hero');
        const heroCards = document.querySelectorAll('.hero-slider .promo-card, .hero-banners .banner-card, [data-hero-slot]');
        heroes.forEach(function (b, i) {
          const card = heroCards[i];
          if (!card) return;
          if (b.image_url) {
            card.style.backgroundImage = `linear-gradient(180deg, rgba(11,42,91,0.15) 0%, rgba(11,42,91,0.82) 100%), url('${b.image_url}')`;
            card.style.backgroundSize = 'cover';
            card.style.backgroundPosition = 'center';
            const emptyTag = card.querySelector('.banner-empty, [data-banner-placeholder]');
            if (emptyTag) emptyTag.style.display = 'none';
          }
          const badge = card.querySelector('.badge, .promo-badge, [data-hero-badge]');
          if (badge && b.theme_label) badge.textContent = b.theme_label;
          const title = card.querySelector('h2, h3, .promo-title, [data-hero-title]');
          if (title && b.title) title.textContent = b.title;
          const cta = card.querySelector('a, button, .cta-btn, [data-hero-cta]');
          if (cta && b.cta_text) cta.textContent = b.cta_text + ' →';
          if (b.target_url && card.tagName === 'A') card.href = b.target_url;
        });

        // 2. Update Blok Promo Tematik & Countdown
        const thematics = data.filter((r) => r.section === 'thematic');
        const sectionEl = document.getElementById('thematic-promo-section')
          || document.querySelector('.thematic-promo, .flash-sale-section, [data-thematic-section]');
        if (!sectionEl || !thematics.length) return;

        const activeThematic = thematics.find((t) => !t.ends_at || new Date(t.ends_at).getTime() > Date.now()) || thematics[0];
        if (activeThematic.image_url) {
          sectionEl.style.backgroundImage = `linear-gradient(135deg, rgba(11,42,91,0.86) 0%, rgba(37,99,235,0.78) 100%), url('${activeThematic.image_url}')`;
          sectionEl.style.backgroundSize = 'cover';
          sectionEl.style.backgroundPosition = 'center';
        }
        const tBadge = sectionEl.querySelector('#thematic-badge, .thematic-badge, [data-thematic-badge]');
        if (tBadge) tBadge.textContent = activeThematic.theme_label || 'Promo Tematik';
        const tTitle = sectionEl.querySelector('#thematic-title, .thematic-title, h2, h3, [data-thematic-title]');
        if (tTitle) tTitle.textContent = activeThematic.title || 'Promo Spesial';

        const timerEl = sectionEl.querySelector('#thematic-countdown, .countdown-timer, [data-thematic-countdown]');
        if (timerEl && activeThematic.ends_at) {
          const endMs = new Date(activeThematic.ends_at).getTime();
          const updateTimer = () => {
            const diff = endMs - Date.now();
            timerEl.textContent = formatCountdown(diff);
          };
          updateTimer();
          setInterval(updateTimer, 1000);
        }
      });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initHomeBannerSync);
  } else {
    initHomeBannerSync();
  }
})();
