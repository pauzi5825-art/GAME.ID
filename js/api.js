const SUPABASE_URL = 'https://tmxgbvvravjjzkjvcwtp.supabase.co';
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

  function resolveStorageUrl(rawUrl) {
    if (!rawUrl) return '';
    let url = String(rawUrl).trim();
    if (url.startsWith('/supabase/')) {
      url = SUPABASE_URL + url.replace(/^\/supabase/, '');
    } else if (/^https?:\/\/[^/]+\/supabase\//i.test(url)) {
      url = url.replace(/^https?:\/\/[^/]+\/supabase/i, SUPABASE_URL);
    }
    return url;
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
    SUPABASE_URL,
    client,
    resolveStorageUrl,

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
      const redirectTo = `${window.location.origin}/masuk.html`;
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
          .sort((a, b) => Number(a.price || 0) - Number(b.price || 0));
      }
      return data;
    },

    async createOrder({
      gameId,
      gameName = null,
      productId = null,
      itemName = null,
      playerId,
      playerServer = null,
      whatsapp = null,
      paymentMethod,
      totalAmount
    }) {
      const { data: { user } } = await client.auth.getUser();
      const invoiceCode = generateInvoiceCode();
      const formattedPlayerId = playerServer ? `${playerId} (${playerServer})` : playerId;

      const payload = {
        invoice_code: invoiceCode,
        user_id: user ? user.id : null,
        game_id: gameId || null,
        product_id: productId || null,
        game_name: gameName,
        item_name: itemName,
        product_name: itemName,
        player_id: formattedPlayerId,
        target_id: playerId,
        zone_id: playerServer || null,
        whatsapp: whatsapp || null,
        payment_method: paymentMethod,
        total_price: totalAmount,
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
})();
