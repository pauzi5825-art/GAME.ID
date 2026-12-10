(function () {
  const feedbackEl = document.getElementById('auth-feedback');

  function setFeedback(message, isSuccess = false) {
    if (!feedbackEl) return;
    feedbackEl.textContent = message;
    feedbackEl.classList.toggle('success', isSuccess);
  }

  document.querySelectorAll('.toggle-pass-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetId = btn.getAttribute('data-target');
      const input = document.getElementById(targetId);
      const icon = btn.querySelector('.material-symbols-outlined');
      if (!input) return;

      const isPassword = input.type === 'password';
      input.type = isPassword ? 'text' : 'password';
      if (icon) icon.textContent = isPassword ? 'visibility_off' : 'visibility';
    });
  });

  // 1. Form Masuk (masuk.html)
  const formMasuk = document.getElementById('form-masuk');
  if (formMasuk) {
    formMasuk.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = document.getElementById('login-email').value.trim();
      const password = document.getElementById('login-password').value;

      if (!email || !password) {
        setFeedback('Email dan kata sandi wajib diisi.');
        return;
      }

      setFeedback('Memverifikasi akun...', true);
      try {
        await window.GameIDApi.signIn({ email, password });
        window.location.href = 'akun.html';
      } catch (err) {
        setFeedback(err.message || 'Gagal masuk. Periksa email dan kata sandi.');
      }
    });
  }

  // 2. Form Daftar (daftar.html)
  const formDaftar = document.getElementById('form-daftar');
  if (formDaftar) {
    formDaftar.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fullName = document.getElementById('reg-nama').value.trim();
      const email = document.getElementById('reg-email').value.trim();
      const whatsapp = document.getElementById('reg-wa').value.trim();
      const password = document.getElementById('reg-password').value;
      const confirmPassword = document.getElementById('reg-confirm').value;

      if (!fullName || !email || !whatsapp || !password) {
        setFeedback('Semua kolom pendaftaran wajib diisi.');
        return;
      }
      if (password.length < 8) {
        setFeedback('Kata sandi minimal 8 karakter.');
        return;
      }
      if (password !== confirmPassword) {
        setFeedback('Konfirmasi kata sandi tidak cocok.');
        return;
      }

      setFeedback('Mendaftarkan akun...', true);
      try {
        await window.GameIDApi.signUp({ email, password, fullName, whatsapp });
        setFeedback('Pendaftaran berhasil! Cek email untuk verifikasi lalu masuk.', true);
        setTimeout(() => { window.location.href = 'masuk.html'; }, 1200);
      } catch (err) {
        setFeedback(err.message || 'Pendaftaran gagal.');
      }
    });
  }

  // 3. Form Lupa Sandi (lupa.html)
  const formLupa = document.getElementById('form-lupa');
  if (formLupa) {
    formLupa.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = document.getElementById('recover-identity').value.trim();

      if (!email || !email.includes('@')) {
        setFeedback('Masukkan alamat email yang terdaftar.');
        return;
      }

      setFeedback('Mengirim tautan pemulihan...', true);
      try {
        await window.GameIDApi.resetPassword(email);
        setFeedback('Tautan reset kata sandi telah dikirim ke ' + email + '.', true);
      } catch (err) {
        setFeedback(err.message || 'Gagal mengirim email pemulihan.');
      }
    });
  }
})();
