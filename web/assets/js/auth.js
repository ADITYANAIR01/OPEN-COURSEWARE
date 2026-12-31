// Sign-in for optional progress sync (Phase ③ UI).
//
// Zero-dependency client for the Cognito JSON API (no SDK bundle): sign-up,
// email confirmation, USER_PASSWORD_AUTH sign-in over TLS, refresh-token
// renewal. Tokens live in localStorage under ocw.sync.* (the keys sync.js
// already used) — this module is the only writer.
//
// NOTE: the pool also allows SRP (see cdk/lib/progress-stack.ts). This client
// uses USER_PASSWORD_AUTH so the hub stays a no-build vanilla app; switch to
// SRP if this ever serves a real multi-user base.

import { toast } from "./ui.js";

const IDT = "ocw.sync.idToken";
const RTK = "ocw.sync.refreshToken";
const EXP = "ocw.sync.expiresAt";
const EMAIL = "ocw.sync.email";

let cfg = null;

async function loadCfg() {
  if (cfg) return cfg;
  try {
    const r = await fetch("/sync-config.json");
    if (r.ok) cfg = await r.json();
  } catch { /* local build: sync not configured */ }
  return cfg;
}
const region = () => String(cfg?.userPoolId || "us-east-1").split("_")[0] || "us-east-1";
const getLS = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const setLS = (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };
const delLS = (k) => { try { localStorage.removeItem(k); } catch { /* ignore */ } };

async function cognito(op, body) {
  const c = await loadCfg();
  if (!c?.clientId) throw new Error("Sync isn't configured on this deployment");
  const r = await fetch(`https://cognito-idp.${region()}.amazonaws.com/`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-amz-json-1.1",
      "X-Amz-Target": `AWSCognitoIdentityProviderService.${op}`,
    },
    body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = j.message || j.__type?.split("#").pop() || `Cognito ${op} → HTTP ${r.status}`;
    throw new Error(msg);
  }
  return j;
}

function storeTokens(auth, email) {
  if (!auth?.IdToken) throw new Error("Sign-in returned no token");
  setLS(IDT, auth.IdToken);
  if (auth.RefreshToken) setLS(RTK, auth.RefreshToken);
  setLS(EXP, String(Date.now() + (Number(auth.ExpiresIn || 3600) - 120) * 1000));
  if (email) setLS(EMAIL, email);
  window.dispatchEvent(new CustomEvent("ocw:auth-changed"));
}

export const isSignedIn = () => Boolean(getLS(IDT));
export const currentEmail = () => getLS(EMAIL) || "";

export async function signIn(email, password) {
  const c = await loadCfg();
  const r = await cognito("InitiateAuth", {
    AuthFlow: "USER_PASSWORD_AUTH",
    ClientId: c.clientId,
    AuthParameters: { USERNAME: email.trim(), PASSWORD: password },
  });
  if (r.ChallengeName) throw new Error(`Additional step required: ${r.ChallengeName}`);
  storeTokens(r.AuthenticationResult, email.trim());
}

export async function signUp(email, password) {
  const c = await loadCfg();
  return cognito("SignUp", {
    ClientId: c.clientId,
    Username: email.trim(),
    Password: password,
  });
}

export const confirmSignUp = async (email, code) => {
  const c = await loadCfg();
  return cognito("ConfirmSignUp", {
    ClientId: c.clientId, Username: email.trim(), ConfirmationCode: code.trim(),
  });
};

export const resendCode = async (email) => {
  const c = await loadCfg();
  return cognito("ResendConfirmationCode", { ClientId: c.clientId, Username: email.trim() });
};

export async function refreshTokens() {
  const rt = getLS(RTK);
  if (!rt) return null;
  const c = await loadCfg();
  const r = await cognito("InitiateAuth", {
    AuthFlow: "REFRESH_TOKEN_AUTH",
    ClientId: c.clientId,
    AuthParameters: { REFRESH_TOKEN: rt },
  });
  storeTokens(r.AuthenticationResult, currentEmail());
  return getLS(IDT);
}

/** Valid ID token, refreshing when expired (or when `force` after a 401). */
export async function getIdToken(force = false) {
  const t = getLS(IDT);
  const exp = Number(getLS(EXP) || 0);
  if (t && !force && exp > Date.now()) return t;
  if (getLS(RTK)) {
    try { return await refreshTokens(); } catch { /* fall through */ }
  }
  return (!force && t) || null;
}

export function signOut() {
  for (const k of [IDT, RTK, EXP, EMAIL]) delLS(k);
  window.dispatchEvent(new CustomEvent("ocw:auth-changed"));
}

// ---------- UI (masthead button + modal, mounted by app.js) ----------
export function mountAuth(btn) {
  if (!btn) return;
  const paint = () => {
    const email = currentEmail();
    btn.textContent = isSignedIn() ? (email ? email[0].toUpperCase() : "●") : "👤";
    btn.title = isSignedIn()
      ? `Signed in as ${email} — progress syncs across devices. Click for options.`
      : "Sign in (optional) — syncs watch progress across your devices";
  };
  paint();
  window.addEventListener("ocw:auth-changed", paint);

  btn.addEventListener("click", () => {
    if (isSignedIn()) {
      if (confirm(`Signed in as ${currentEmail()}.\n\nSign out? (Progress stays on this device; cloud copy remains.)`)) {
        signOut(); toast("Signed out — local-only mode");
      }
      return;
    }
    openModal();
  });
}

function openModal() {
  document.querySelector(".modal-backdrop")?.remove();
  const wrap = document.createElement("div");
  wrap.className = "modal-backdrop";
  wrap.innerHTML = `
    <form class="modal-card" id="authForm">
      <h2 style="font-size:20px">Sync your progress</h2>
      <p class="muted small mt1">Sign in to sync watch progress across devices.
        Optional — the hub works fully signed-out, and nothing else needs an account.</p>
      <label for="authEmail">Email</label>
      <input id="authEmail" type="email" autocomplete="email" required>
      <label for="authPassword">Password (12+ chars)</label>
      <input id="authPassword" type="password" autocomplete="current-password" required>
      <div id="confirmRow" class="hidden">
        <label for="authCode">Confirmation code (from your email)</label>
        <input id="authCode" type="text" inputmode="numeric" autocomplete="one-time-code">
      </div>
      <p id="authMsg" class="small mt2" role="alert"></p>
      <div class="row wrap mt3">
        <button type="submit" class="btn btn-primary btn-sm" id="authPrimary">Sign in</button>
        <button type="button" class="btn btn-sm btn-ghost" id="authToggle">Create account</button>
        <button type="button" class="btn btn-sm btn-ghost" id="authCancel">Cancel</button>
      </div>
    </form>`;
  document.body.appendChild(wrap);
  const $ = (s) => wrap.querySelector(s);
  const msg = (t, err) => { const m = $("#authMsg"); m.textContent = t; m.style.color = err ? "var(--bad)" : "var(--good)"; };
  let mode = "signin"; // signin | signup | confirm

  const setMode = (m) => {
    mode = m;
    $("#confirmRow").classList.toggle("hidden", m !== "confirm");
    $("#authPrimary").textContent = m === "signin" ? "Sign in" : m === "signup" ? "Send confirmation code" : "Confirm + sign in";
    $("#authToggle").textContent = m === "signin" ? "Create account" : "Back to sign in";
  };
  setMode("signin");
  $("#authToggle").addEventListener("click", () => { setMode(mode === "signin" ? "signup" : "signin"); msg(""); });
  $("#authCancel").addEventListener("click", () => wrap.remove());
  wrap.addEventListener("click", (e) => { if (e.target === wrap) wrap.remove(); });

  $("#authForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = $("#authEmail").value.trim(), pw = $("#authPassword").value, code = $("#authCode").value;
    const btn = $("#authPrimary");
    btn.disabled = true;
    try {
      if (mode === "signup") {
        await signUp(email, pw);
        setMode("confirm");
        msg(`Code sent to ${email}. Enter it to finish creating your account.`);
      } else if (mode === "confirm") {
        await confirmSignUp(email, code);
        await signIn(email, pw);
        wrap.remove();
        toast("Account created + signed in — syncing progress");
        window.dispatchEvent(new CustomEvent("ocw:signed-in"));
      } else {
        await signIn(email, pw);
        wrap.remove();
        toast("Signed in — syncing progress");
        window.dispatchEvent(new CustomEvent("ocw:signed-in"));
      }
    } catch (err) {
      if (/UserNotConfirmed/.test(err.message)) { setMode("confirm"); msg("Account not confirmed yet — enter the code from your email (or resend below).", true); }
      else if (/code/i.test(err.message) && mode === "confirm") msg(`Code problem: ${err.message}. `, false);
      else msg(err.message, true);
      if (mode === "confirm" && /expired|Invalid/i.test(err.message)) {
        msg(err.message + " — requesting a new code…", true);
        resendCode(email).then(() => msg("New code sent to " + email, false)).catch(() => {});
      }
    } finally {
      btn.disabled = false;
    }
  });
  $("#authEmail").focus();
}
