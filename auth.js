(function () {
  const feedbackEl = document.getElementById('auth-feedback');

  function setFeedback(message, isSuccess = false) {
    if (!feedbackEl) return;
    feedbackEl.textContent = message;
    feedbackEl.classList.toggle('success', isSuccess);
  }

  // 1. Toggle Tampilkan / Sembunyikan Kata Sandi
  document.querySelectorAll('.toggle-pass-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetId = btn.getAttribute('data-target');
      const input = document.getElementById(targetId);
      const icon = btn.querySelector('.material-symbols-outlined');
      if (!input) return;

      const isPassword = input.type === 'password';
      input.type = isPassword ? 'text' : 'password';
      if (icon) {
        icon.textContent = isPassword ? 'visibility_off' : 'visibility';
      }
    });
  });

  // 2. Penanganan Form Masuk (masuk.html)
  const formMasuk = document.getElementById('form-masuk');
  if (formMasuk) {
    formMasuk.addEventListener('submit', (e) => {
      e.preventDefault();
      const identity = document.getElementById('login-email').value.trim();
      const password = document.getElementById('login-password').value;

      if (!identity || !password) {
        setFeedback('Email/WhatsApp dan kata sandi wajib diisi.');
        return;
      }

      setFeedback('Memverifikasi akun...', true);
      try {
        localStorage.setItem('gameid_session', JSON.stringify({
          identity,
          loggedInAt: Date.now()
        }));
      } catch (err) {}

      setTimeout(() => {
        window.location.href = 'akun.html';
      }, 600);
    });
  }

  // 3. Penanganan Form Daftar (daftar.html)
  const formDaftar = document.getElementById('form-daftar');
  if (formDaftar) {
    formDaftar.addEventListener('submit', (e) => {
      e.preventDefault();
      const nama = document.getElementById('reg-nama').value.trim();
      const email = document.getElementById('reg-email').value.trim();
      const whatsapp = document.getElementById('reg-wa').value.trim();
      const password = document.getElementById('reg-password').value;
      const confirmPassword = document.getElementById('reg-confirm').value;

      if (!nama || !email || !whatsapp || !password) {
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

      setFeedback('Pendaftaran berhasil! Mengalihkan ke halaman masuk...', true);
      setTimeout(() => {
        window.location.href = 'masuk.html';
      }, 800);
    });
  }

  // 4. Penanganan Form Lupa Akun / Sandi (lupa.html)
  const formLupa = document.getElementById('form-lupa');
  if (formLupa) {
    let codeSent = false;
    const identityInput = document.getElementById('recover-identity');
    const otpStep = document.getElementById('otp-step');
    const newpassStep = document.getElementById('newpass-step');
    const submitBtn = document.getElementById('btn-submit-lupa');

    formLupa.addEventListener('submit', (e) => {
      e.preventDefault();
      const identity = identityInput.value.trim();

      if (!codeSent) {
        if (!identity) {
          setFeedback('Masukkan email atau nomor WhatsApp yang terdaftar.');
          return;
        }
        codeSent = true;
        identityInput.readOnly = true;
        otpStep.style.display = 'flex';
        newpassStep.style.display = 'flex';
        submitBtn.textContent = 'Simpan Kata Sandi Baru';
        setFeedback('Kode verifikasi 6 digit telah dikirim ke ' + identity + '.', true);
        return;
      }

      const otp = document.getElementById('recover-otp').value.trim();
      const newPass = document.getElementById('recover-newpass').value;

      if (otp.length !== 6) {
        setFeedback('Masukkan 6 digit kode verifikasi yang dikirim.');
        return;
      }
      if (newPass.length < 8) {
        setFeedback('Kata sandi baru minimal 8 karakter.');
        return;
      }

      setFeedback('Akun berhasil dipulihkan! Mengalihkan ke halaman masuk...', true);
      setTimeout(() => {
        window.location.href = 'masuk.html';
      }, 800);
    });
  }
})();