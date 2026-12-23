/**
 * ZK AUTOHUB — SUPABASE AUTHENTICATION CONTROLLER
 * Modal Form (Login / Sign-Up / 6-Digit OTP / Password Reset) • Google OAuth
 * Strict Password Rules • Exact Duplicate Email Message ("Email already used")
 * Preserves server-side Admin Login verification against .env (/api/admin/login)
 */

(function () {
  'use strict';

  /* ==========================================================================
     1. UNIVERSAL PASSWORD VISIBILITY TOGGLE
     ========================================================================== */
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('.toggle-pw-btn');
    if (!btn) return;

    e.preventDefault();
    const targetId = btn.getAttribute('data-target');
    const input = document.getElementById(targetId);
    if (!input) return;

    const isPassword = input.type === 'password';
    input.type = isPassword ? 'text' : 'password';

    const eyeIcon = btn.querySelector('svg');
    if (eyeIcon) {
      eyeIcon.innerHTML = isPassword
        ? `<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l18 18"/>`
        : `<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/>`;
    }
  });

  /* ==========================================================================
     2. AUTH MODAL OVERLAY & VIEW SWITCHER
     ========================================================================== */
  const pageWrapper = document.querySelector('.page-wrapper');
  const authModalOverlay = document.getElementById('auth-modal-overlay');
  const authModalCard = document.getElementById('auth-modal-card');
  const authModalCloseBtn = document.getElementById('auth-modal-close');

  const modalTabLogin = document.getElementById('modal-tab-login');
  const modalTabSignup = document.getElementById('modal-tab-signup');
  const modalLoginView = document.getElementById('modal-login-view');
  const modalSignupView = document.getElementById('modal-signup-view');
  const modalForgotView = document.getElementById('modal-forgot-view');
  const modalForgotTrigger = document.getElementById('modal-forgot-trigger');

  function openAuthModal(mode = 'login') {
    if (!authModalOverlay) return;
    if (pageWrapper) pageWrapper.classList.add('is-blurred');
    document.body.classList.add('modal-open');
    authModalOverlay.classList.add('active');
    authModalOverlay.setAttribute('aria-hidden', 'false');
    switchModalView(mode);

    setTimeout(() => {
      const activeInput = authModalCard
        ? authModalCard.querySelector('.auth-view.active input:not([type="hidden"])')
        : null;
      if (activeInput) activeInput.focus();
    }, 150);
  }

  function closeAuthModal() {
    if (!authModalOverlay) return;
    authModalOverlay.classList.remove('active');
    authModalOverlay.setAttribute('aria-hidden', 'true');
    if (pageWrapper) pageWrapper.classList.remove('is-blurred');
    document.body.classList.remove('modal-open');
  }

  function switchModalView(mode) {
    if (!modalLoginView || !modalSignupView) return;
    modalLoginView.classList.remove('active');
    modalSignupView.classList.remove('active');
    if (modalForgotView) modalForgotView.classList.remove('active');
    if (modalTabLogin) modalTabLogin.classList.remove('active');
    if (modalTabSignup) modalTabSignup.classList.remove('active');

    if (mode === 'signup') {
      modalSignupView.classList.add('active');
      if (modalTabSignup) modalTabSignup.classList.add('active');
    } else if (mode === 'forgot') {
      if (modalForgotView) modalForgotView.classList.add('active');
    } else {
      modalLoginView.classList.add('active');
      if (modalTabLogin) modalTabLogin.classList.add('active');
    }
  }

  document.querySelectorAll('.auth-modal-trigger').forEach(trigger => {
    trigger.addEventListener('click', (e) => {
      if (!authModalOverlay) return;
      e.preventDefault();
      openAuthModal(trigger.getAttribute('data-mode') || 'login');
    });
  });

  // Auto-open Login/Sign-Up modal via ?auth=login or ?auth=signup
  if (authModalOverlay) {
    const params = new URLSearchParams(window.location.search);
    const requestedAuth = params.get('auth');
    if (requestedAuth === 'login' || requestedAuth === 'signup') {
      openAuthModal(requestedAuth);
      if (history.replaceState) {
        params.delete('auth');
        const nextQuery = params.toString();
        const cleanUrl = window.location.pathname + (nextQuery ? `?${nextQuery}` : '') + window.location.hash;
        history.replaceState(null, '', cleanUrl);
      }
    }
  }

  if (authModalCloseBtn) authModalCloseBtn.addEventListener('click', closeAuthModal);

  if (authModalOverlay) {
    authModalOverlay.addEventListener('click', (e) => {
      if (e.target === authModalOverlay) closeAuthModal();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && authModalOverlay.classList.contains('active')) closeAuthModal();
    });
  }

  if (modalTabLogin) modalTabLogin.addEventListener('click', () => switchModalView('login'));
  if (modalTabSignup) modalTabSignup.addEventListener('click', () => switchModalView('signup'));

  document.querySelectorAll('.switch-to-signup').forEach(link => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      switchModalView('signup');
    });
  });

  document.querySelectorAll('.switch-to-login').forEach(link => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      switchModalView('login');
    });
  });

  if (modalForgotTrigger) {
    modalForgotTrigger.addEventListener('click', (e) => {
      e.preventDefault();
      switchModalView('forgot');
    });
  }

  /* ==========================================================================
     3. VALIDATION & ALERT HELPERS
     ========================================================================== */
  const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  const PASSWORD_RULES = {
    length: pw => pw.length >= 8,
    upper: pw => /[A-Z]/.test(pw),
    lower: pw => /[a-z]/.test(pw),
    number: pw => /[0-9]/.test(pw),
    special: pw => /[^A-Za-z0-9]/.test(pw)
  };

  function evaluatePassword(pw) {
    const results = {};
    let allValid = true;
    Object.keys(PASSWORD_RULES).forEach(rule => {
      const passed = PASSWORD_RULES[rule](pw);
      results[rule] = passed;
      if (!passed) allValid = false;
    });
    return { results, allValid };
  }

  function updatePasswordChecklist(pw, showFailState) {
    const list = document.getElementById('m-signup-pw-checklist');
    if (!list) return false;
    const { results, allValid } = evaluatePassword(pw);

    list.querySelectorAll('li[data-rule]').forEach(li => {
      const rule = li.getAttribute('data-rule');
      li.classList.remove('pass', 'fail');
      if (results[rule]) {
        li.classList.add('pass');
      } else if (showFailState || pw.length > 0) {
        li.classList.add('fail');
      }
    });
    return allValid;
  }

  function showInlineAlert(id, message) {
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = message;
    el.style.display = 'block';
  }

  function hideInlineAlert(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = '';
    el.style.display = 'none';
  }

  function showFieldError(inputEl, message) {
    if (!inputEl) return;
    const group = inputEl.closest('.form-group');
    if (!group) return;
    group.classList.add('has-error');
    const errEl = group.querySelector('.form-error');
    if (errEl && message) errEl.textContent = message;
  }

  function isDuplicateEmailError(error) {
    if (!error) return false;
    const code = String(error.code || '').toLowerCase();
    const msg = String(error.message || '').toLowerCase();
    return (
      code === 'user_already_exists' ||
      code === 'email_exists' ||
      /already registered|already exists|already in use|user_already_exists|email.*taken/.test(msg)
    );
  }

  function friendlyAuthError(error, context) {
    if (!error) return 'Something went wrong. Please try again.';
    if (error.isServerConfigError) return error.message;
    const code = String(error.code || '').toLowerCase();
    const msg = String(error.message || '').toLowerCase();

    if (isDuplicateEmailError(error)) {
      return 'Email already used';
    }
    if (code === 'user_not_found' || /user not found|email not found|no user found/.test(msg)) {
      return 'Email does not exist';
    }
    if (code === 'invalid_credentials' || /invalid login credentials|invalid email or password/.test(msg)) {
      return 'Wrong email or password';
    }
    if (code === 'email_not_confirmed' || /email not confirmed/.test(msg)) {
      return 'Please verify your email first';
    }
    if (code === 'weak_password' || /password.*weak|password should be/.test(msg)) {
      return 'Password is too weak. Use uppercase, lowercase, a number, and a symbol.';
    }
    if (code === 'otp_expired' || /expired|invalid.*token|token.*invalid|invalid.*otp/.test(msg)) {
      return 'Wrong or expired code. Please try again.';
    }
    if (code === 'over_email_send_rate_limit' || code === 'over_request_rate_limit' || /rate limit|too many requests/.test(msg)) {
      return 'Too many attempts. Please wait a minute and try again.';
    }
    if (/error sending.*email|sending confirmation email/.test(msg)) {
      return 'Could not send verification email. Please try again later.';
    }
    if (/failed to fetch|network|unable to reach/.test(msg)) {
      return 'Could not connect. Please check your internet and try again.';
    }
    if (/invalid.*email|unable to validate email/.test(msg)) {
      return 'Please enter a valid email address.';
    }
    if (context === 'login') return 'Wrong email or password';
    if (context === 'signup') return 'Could not create your account. Please try again.';
    if (context === 'otp') return 'Wrong or expired code. Please try again.';
    if (context === 'resend') return 'Could not resend code. Please wait a moment and try again.';
    if (context === 'forgot') return 'Could not send reset link. Please try again.';
    if (context === 'google') return 'Google sign-in failed. Please try again.';
    return 'Something went wrong. Please try again.';
  }

  async function tryServerAdminLogin(email, password) {
    try {
      const resp = await fetch('/api/admin/login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify({ email, password })
      });
      return resp.ok;
    } catch (e) {
      return false;
    }
  }

  /* ==========================================================================
     4. LIVE PASSWORD CHECKLIST ON SIGN-UP
     ========================================================================== */
  const signupPwInput = document.getElementById('m-signup-password');
  if (signupPwInput) {
    signupPwInput.addEventListener('input', () => {
      updatePasswordChecklist(signupPwInput.value, false);
    });
  }

  /* ==========================================================================
     5. GOOGLE OAUTH (Supabase signInWithOAuth)
     ========================================================================== */
  document.querySelectorAll('.btn-google-oauth').forEach(btn => {
    btn.addEventListener('click', async () => {
      hideInlineAlert('m-login-error');
      hideInlineAlert('m-signup-error');

      const originalHtml = btn.innerHTML;
      btn.disabled = true;
      btn.querySelector('span').textContent = 'Redirecting to Google...';

      try {
        const supabase = await window.zkSupabase.getClient();
        const { error } = await supabase.auth.signInWithOAuth({
          provider: 'google',
          options: {
            redirectTo: `${window.location.origin}/auth/callback`
          }
        });
        if (error) throw error;
      } catch (err) {
        const targetAlert = modalSignupView && modalSignupView.classList.contains('active')
          ? 'm-signup-error'
          : 'm-login-error';
        console.error('[ZK Auth Google OAuth Error]', err);
        showInlineAlert(targetAlert, friendlyAuthError(err, 'google'));
        btn.disabled = false;
        btn.innerHTML = originalHtml;
      }
    });
  });

  /* ==========================================================================
     6. LOGIN FORM (Server Admin Check + Supabase signInWithPassword)
     ========================================================================== */
  const modalLoginForm = document.getElementById('modal-login-form');
  if (modalLoginForm) {
    modalLoginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      hideInlineAlert('m-login-error');
      modalLoginForm.querySelectorAll('.form-group').forEach(fg => fg.classList.remove('has-error'));

      const emailInput = document.getElementById('m-login-email');
      const pwInput = document.getElementById('m-login-password');
      const email = emailInput ? emailInput.value.trim() : '';
      const password = pwInput ? pwInput.value : '';

      let isValid = true;
      if (!EMAIL_REGEX.test(email)) {
        showFieldError(emailInput, 'Please enter a valid email address');
        isValid = false;
      }
      if (!password) {
        showFieldError(pwInput, 'Password is required');
        isValid = false;
      }
      if (!isValid) return;

      const submitBtn = modalLoginForm.querySelector('button[type="submit"]');
      const originalHtml = submitBtn.innerHTML;
      submitBtn.disabled = true;
      submitBtn.innerHTML = `
        <span class="loader-spinner" style="width:16px;height:16px;border-width:2px;display:inline-block;margin-right:8px;"></span>
        SIGNING IN...
      `;

      try {
        // 1. Verify against server-side .env Admin credentials first
        const isAdmin = await tryServerAdminLogin(email, password);
        if (isAdmin) {
          // Also sign in to Supabase if user exists there (best-effort, never blocks admin login)
          try {
            const supabase = await window.zkSupabase.getClient();
            await supabase.auth.signInWithPassword({ email, password });
          } catch (e) {}
          submitBtn.innerHTML = 'ADMIN ACCESS GRANTED ✓';
          window.location.href = 'admin.html';
          return;
        }

        // 2. Authenticate regular user via Supabase
        const supabase = await window.zkSupabase.getClient();
        const { data, error } = await supabase.auth.signInWithPassword({ email, password });

        if (error || !data || !data.session) {
          if (error) console.error('[ZK Auth Login Error]', error);
          showInlineAlert('m-login-error', friendlyAuthError(error || { message: 'Invalid email or password' }, 'login'));
          return;
        }

        submitBtn.innerHTML = 'SIGNED IN ✓';
        window.location.href = 'dashboard.html';
      } catch (err) {
        console.error('[ZK Auth Login Exception]', err);
        showInlineAlert('m-login-error', friendlyAuthError(err, 'login'));
      } finally {
        submitBtn.disabled = false;
        if (submitBtn.innerHTML.includes('SIGNING IN')) {
          submitBtn.innerHTML = originalHtml;
        }
      }
    });
  }

  /* ==========================================================================
     7. SIGN-UP FORM (Strict Password + Duplicate Email + 6-Digit OTP Flow)
     ========================================================================== */
  const modalSignupForm = document.getElementById('modal-signup-form');
  const modalOtpContainer = document.getElementById('modal-otp-container');
  const modalSignupFieldsContainer = document.getElementById('modal-signup-fields-container');

  let otpBound = false;
  let pendingSignupEmail = '';
  let countdownInterval = null;

  function startOtpTimer(timerEl, resendBtn) {
    if (countdownInterval) clearInterval(countdownInterval);
    let timeLeft = 60;
    if (resendBtn) resendBtn.disabled = true;
    if (timerEl) timerEl.textContent = '01:00';

    countdownInterval = setInterval(() => {
      timeLeft -= 1;
      const mins = String(Math.floor(Math.max(timeLeft, 0) / 60)).padStart(2, '0');
      const secs = String(Math.max(timeLeft, 0) % 60).padStart(2, '0');
      if (timerEl) timerEl.textContent = `${mins}:${secs}`;

      if (timeLeft <= 0) {
        clearInterval(countdownInterval);
        if (resendBtn) resendBtn.disabled = false;
      }
    }, 1000);
  }

  function showOtpStep(email) {
    pendingSignupEmail = email;
    if (modalSignupFieldsContainer) modalSignupFieldsContainer.style.display = 'none';
    if (modalOtpContainer) modalOtpContainer.classList.add('active');

    const targetEmail = document.getElementById('m-otp-target-email');
    if (targetEmail) targetEmail.textContent = email;

    const inputs = document.querySelectorAll('.modal-otp-digit');
    const verifyBtn = document.getElementById('m-btn-verify-otp');
    const resendBtn = document.getElementById('m-btn-resend-otp');
    const timerEl = document.getElementById('m-otp-timer');

    inputs.forEach(i => { i.value = ''; });
    if (inputs[0]) inputs[0].focus();
    hideInlineAlert('m-otp-error');
    startOtpTimer(timerEl, resendBtn);

    if (otpBound) return;
    otpBound = true;

    inputs.forEach((input, index) => {
      input.addEventListener('input', (e) => {
        const val = e.target.value.replace(/[^0-9]/g, '');
        e.target.value = val ? val[val.length - 1] : '';
        if (e.target.value && index < inputs.length - 1) inputs[index + 1].focus();
      });

      input.addEventListener('keydown', (e) => {
        if (e.key === 'Backspace' && !input.value && index > 0) inputs[index - 1].focus();
      });

      input.addEventListener('paste', (e) => {
        e.preventDefault();
        const pasted = (e.clipboardData || window.clipboardData).getData('text').replace(/[^0-9]/g, '');
        if (!pasted) return;
        for (let i = 0; i < inputs.length; i++) {
          inputs[i].value = pasted[i] || '';
        }
        inputs[Math.min(pasted.length, inputs.length - 1)].focus();
      });
    });

    if (verifyBtn) {
      verifyBtn.addEventListener('click', async () => {
        hideInlineAlert('m-otp-error');
        const token = Array.from(inputs).map(i => i.value.trim()).join('');
        if (token.length !== 6) {
          showInlineAlert('m-otp-error', 'Please enter all 6 verification digits.');
          return;
        }

        const originalHtml = verifyBtn.innerHTML;
        verifyBtn.disabled = true;
        verifyBtn.innerHTML = `
          <span class="loader-spinner" style="width:16px;height:16px;border-width:2px;display:inline-block;margin-right:8px;"></span>
          VERIFYING...
        `;

        try {
          const supabase = await window.zkSupabase.getClient();
          const { data, error } = await supabase.auth.verifyOtp({
            email: pendingSignupEmail,
            token,
            type: 'signup'
          });

          if (error) {
            console.error('[ZK Auth OTP Verify Error]', error);
            showInlineAlert('m-otp-error', friendlyAuthError(error, 'otp'));
            verifyBtn.disabled = false;
            verifyBtn.innerHTML = originalHtml;
            return;
          }

          if (countdownInterval) clearInterval(countdownInterval);
          const successBanner = document.getElementById('m-otp-success-banner');
          if (successBanner) successBanner.classList.add('visible');
          verifyBtn.style.display = 'none';

          if (data && data.session) {
            setTimeout(() => {
              window.location.href = 'dashboard.html';
            }, 700);
          }
        } catch (err) {
          console.error('[ZK Auth OTP Verify Exception]', err);
          showInlineAlert('m-otp-error', friendlyAuthError(err, 'otp'));
          verifyBtn.disabled = false;
          verifyBtn.innerHTML = originalHtml;
        }
      });
    }

    if (resendBtn) {
      resendBtn.addEventListener('click', async () => {
        hideInlineAlert('m-otp-error');
        resendBtn.disabled = true;
        try {
          const supabase = await window.zkSupabase.getClient();
          const { error } = await supabase.auth.resend({
            type: 'signup',
            email: pendingSignupEmail
          });
          if (error) {
            showInlineAlert('m-otp-error', friendlyAuthError(error, 'resend'));
            resendBtn.disabled = false;
            return;
          }
          inputs.forEach(i => { i.value = ''; });
          if (inputs[0]) inputs[0].focus();
          startOtpTimer(timerEl, resendBtn);
        } catch (err) {
          showInlineAlert('m-otp-error', friendlyAuthError(err, 'resend'));
          resendBtn.disabled = false;
        }
      });
    }
  }

  if (modalSignupForm) {
    modalSignupForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      hideInlineAlert('m-signup-error');
      modalSignupForm.querySelectorAll('.form-group').forEach(fg => fg.classList.remove('has-error'));

      const nameEl = document.getElementById('m-signup-name');
      const emailEl = document.getElementById('m-signup-email');
      const phoneEl = document.getElementById('m-signup-phone');
      const pwEl = document.getElementById('m-signup-password');
      const confirmEl = document.getElementById('m-signup-confirm');
      const termsEl = document.getElementById('m-signup-terms');

      const fullName = nameEl ? nameEl.value.trim() : '';
      const email = emailEl ? emailEl.value.trim() : '';
      const phone = phoneEl ? phoneEl.value.trim() : '';
      const password = pwEl ? pwEl.value : '';
      const confirmPw = confirmEl ? confirmEl.value : '';

      let isValid = true;
      if (!fullName) {
        showFieldError(nameEl, 'Full name is required');
        isValid = false;
      }
      if (!EMAIL_REGEX.test(email)) {
        showFieldError(emailEl, 'Enter a valid email address');
        isValid = false;
      }
      const pwOk = updatePasswordChecklist(password, true);
      if (!pwOk) {
        showFieldError(pwEl, 'Password must meet all 5 requirements above');
        isValid = false;
      }
      if (!confirmPw || password !== confirmPw) {
        showFieldError(confirmEl, 'Passwords do not match');
        isValid = false;
      }
      if (!termsEl || !termsEl.checked) {
        showFieldError(termsEl, 'You must agree to the Terms of Service');
        isValid = false;
      }
      if (!isValid) return;

      const submitBtn = modalSignupForm.querySelector('button[type="submit"]');
      const originalHtml = submitBtn.innerHTML;
      submitBtn.disabled = true;
      submitBtn.innerHTML = `
        <span class="loader-spinner" style="width:16px;height:16px;border-width:2px;display:inline-block;margin-right:8px;"></span>
        CREATING ACCOUNT...
      `;

      try {
        const supabase = await window.zkSupabase.getClient();
        const metadata = { full_name: fullName };
        if (phone) metadata.phone = phone;

        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { data: metadata }
        });

        // Duplicate email check (Supabase error OR empty identities array when confirm email is enabled)
        const emptyIdentities = Boolean(
          data && data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0
        );

        if (isDuplicateEmailError(error) || emptyIdentities) {
          showInlineAlert('m-signup-error', 'Email already used');
          return;
        }

        if (error) {
          console.error('[ZK Auth SignUp Error]', error);
          showInlineAlert('m-signup-error', friendlyAuthError(error, 'signup'));
          return;
        }

        // If Supabase returned an active session immediately (email confirm disabled), open dashboard
        if (data && data.session) {
          window.location.href = 'dashboard.html';
          return;
        }

        // Otherwise prompt for the 6-digit email OTP
        showOtpStep(email);
      } catch (err) {
        console.error('[ZK Auth SignUp Exception]', err);
        showInlineAlert('m-signup-error', friendlyAuthError(err, 'signup'));
      } finally {
        submitBtn.disabled = false;
        submitBtn.innerHTML = originalHtml;
      }
    });
  }

  /* ==========================================================================
     8. FORGOT PASSWORD (Supabase resetPasswordForEmail)
     ========================================================================== */
  const modalForgotForm = document.getElementById('modal-forgot-form');
  if (modalForgotForm) {
    modalForgotForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      hideInlineAlert('m-forgot-error');
      const successMsg = document.getElementById('m-reset-success-msg');
      if (successMsg) successMsg.style.display = 'none';

      const emailInput = document.getElementById('m-reset-email');
      const email = emailInput ? emailInput.value.trim() : '';
      if (!EMAIL_REGEX.test(email)) {
        showInlineAlert('m-forgot-error', 'Please enter a valid registered email address.');
        return;
      }

      const submitBtn = modalForgotForm.querySelector('button[type="submit"]');
      const originalText = submitBtn.textContent;
      submitBtn.disabled = true;
      submitBtn.textContent = 'SENDING...';

      try {
        const supabase = await window.zkSupabase.getClient();
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/index.html?auth=login`
        });
        if (error) {
          showInlineAlert('m-forgot-error', friendlyAuthError(error, 'forgot'));
          return;
        }
        if (successMsg) successMsg.style.display = 'block';
      } catch (err) {
        showInlineAlert('m-forgot-error', friendlyAuthError(err, 'forgot'));
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = originalText;
      }
    });
  }
})();
