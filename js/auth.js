(function () {
  const sb = (window.GameIDApi && (window.GameIDApi.client || window.GameIDApi.supabase))
    || (window.supabase && typeof SUPABASE_URL !== 'undefined' && typeof SUPABASE_ANON_KEY !== 'undefined'
      ? window.supabase.createClient(SUPABASE_URL.trim(), SUPABASE_ANON_KEY.trim())
      : null);

  // 1. Pengaturan Tema (Terang / Gelap)
  const root = document.documentElement;
  const themeToggle = document.getElementById('theme-toggle');
  const themeIcon = document.getElementById('theme-icon');

  function applyTheme(theme) {
    if (theme === 'dark') {
      root.setAttribute('data-theme', 'dark');
      if (themeIcon) themeIcon.textContent = 'light_mode';
    } else {
      root.removeAttribute('data-theme');
      if (themeIcon) themeIcon.textContent = 'dark_mode';
    }
  }

  try {
    if (localStorage.getItem('gameid_theme') === 'dark') applyTheme('dark');
  } catch (e) {}

  if (themeToggle) {
    themeToggle.addEventListener('click', function () {
      const next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      applyTheme(next);
      try {
        localStorage.setItem('gameid_theme', next);
      } catch (e) {}
    });
  }

  // 2. Tampilkan / Sembunyikan Kata Sandi
  const passInput = document.getElementById('admin-password');
  const togglePass = document.getElementById('toggle-pass');
  const passIcon = document.getElementById('pass-icon');

  if (togglePass && passInput) {
    togglePass.addEventListener('click', function () {
      const isHidden = passInput.type === 'password';
      passInput.type = isHidden ? 'text' : 'password';
      if (passIcon) passIcon.textContent = isHidden ? 'visibility_off' : 'visibility';
    });
  }

  // 3. Muat Email Tersimpan (Jika Opsi "Ingat email" Pernah Dicentang)
  const emailInput = document.getElementById('admin-email');
  const rememberCheck = document.getElementById('remember-device');

  try {
    const rememberedEmail = localStorage.getItem('gameid_admin_email');
    if (rememberedEmail && emailInput) {
      emailInput.value = rememberedEmail;
    }
  } catch (e) {}

  // 4. Helper Banner Status & Verifikasi Role Admin
  const banner = document.getElementById('status-banner');
  const statusIcon = document.getElementById('status-icon');
  const statusText = document.getElementById('status-text');

  function showStatus(type, icon, message) {
    banner.classList.remove('error', 'success', 'show');
    banner.classList.add(type, 'show');
    statusIcon.textContent = icon;
    statusText.textContent = message;
  }

  async function verifyAdminRole(user) {
    if (!user || !sb) return false;
    if (user.user_metadata && user.user_metadata.role === 'admin') return true;

    const { data, error } = await sb
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single();

    return !error && data && data.role === 'admin';
  }

  // Jika sudah login sebagai admin aktif, langsung arahkan ke dasbor
  if (sb) {
    sb.auth.getUser().then(async function (res) {
      if (res.data && res.data.user && await verifyAdminRole(res.data.user)) {
        window.location.href = 'dasbor.html';
      }
    });
  }

  // 5. Proses Submit Login Admin
  const form = document.getElementById('admin-login-form');
  const submitBtn = document.getElementById('btn-submit');
  const submitText = document.getElementById('btn-submit-text');

  if (form) {
    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      const email = emailInput.value.trim();
      const pass = passInput.value;

      banner.classList.remove('error', 'success', 'show');

      if (!email || !email.includes('@')) {
        showStatus('error', 'error', 'Masukkan alamat email admin yang valid.');
        return;
      }

      if (pass.length < 6) {
        showStatus('error', 'error', 'Kata sandi minimal 6 karakter.');
        return;
      }

      if (!sb) {
        showStatus('error', 'error', 'Koneksi Supabase belum siap. Muat ulang halaman.');
        return;
      }

      submitBtn.disabled = true;
      submitText.textContent = 'Memverifikasi...';

      const { data, error } = await sb.auth.signInWithPassword({
        email: email,
        password: pass
      });

      if (error || !data || !data.user) {
        submitBtn.disabled = false;
        submitText.textContent = 'Masuk ke Dasbor';
        showStatus('error', 'error', 'Email atau kata sandi salah.');
        return;
      }

      const isAdmin = await verifyAdminRole(data.user);
      if (!isAdmin) {
        await sb.auth.signOut();
        submitBtn.disabled = false;
        submitText.textContent = 'Masuk ke Dasbor';
        showStatus('error', 'block', 'Akses ditolak. Akun ini tidak terdaftar sebagai admin.');
        return;
      }

      try {
        if (rememberCheck && rememberCheck.checked) {
          localStorage.setItem('gameid_admin_email', email);
        } else {
          localStorage.removeItem('gameid_admin_email');
        }
      } catch (e) {}

      showStatus('success', 'check_circle', 'Berhasil masuk sebagai ' + email + '. Mengalihkan ke Dasbor...');
      setTimeout(function () {
        window.location.href = 'dasbor.html';
      }, 600);
    });
  }
})();
