import { configuration } from './conta-config.js';

const { controller, privacyEmail, supabaseUrl, supabasePublishableKey } =
  configuration;

for (const label of document.querySelectorAll('[data-controller]')) {
  if (controller) label.textContent = controller;
}
for (const contact of document.querySelectorAll('[data-contact]')) {
  if (privacyEmail) {
    contact.textContent = privacyEmail;
    contact.href = `mailto:${privacyEmail}`;
  }
}

const login = document.querySelector('#login');
if (login) initializeDeletion();

function base64Url(bytes) {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

async function initializeDeletion() {
  const status = document.querySelector('#status');
  const form = document.querySelector('#delete');
  const verifierKey = 'little-farm-delete-account-pkce';
  const callback = new URL(location.pathname, location.origin);
  let accessToken;

  if (!supabaseUrl || !supabasePublishableKey || !controller || !privacyEmail) {
    status.textContent = 'Página em preparação.';
    return;
  }

  async function request(path, options) {
    const response = await fetch(new URL(path, supabaseUrl), {
      ...options,
      headers: {
        apikey: supabasePublishableKey,
        'Content-Type': 'application/json',
        ...options.headers,
      },
      credentials: 'omit',
    });
    if (!response.ok) throw new Error('Serviço indisponível');
    return response.json();
  }

  login.disabled = false;
  login.addEventListener('click', async () => {
    login.disabled = true;
    try {
      const verifier = base64Url(crypto.getRandomValues(new Uint8Array(32)));
      const digest = await crypto.subtle.digest(
        'SHA-256', new TextEncoder().encode(verifier),
      );
      sessionStorage.setItem(verifierKey, verifier);
      const url = new URL('/auth/v1/authorize', supabaseUrl);
      url.search = new URLSearchParams({
        provider: 'google',
        prompt: 'select_account',
        redirect_to: callback.href,
        code_challenge: base64Url(new Uint8Array(digest)),
        code_challenge_method: 's256',
      });
      location.assign(url);
    } catch {
      status.textContent = 'Não foi possível abrir o Google. Tente novamente.';
      login.disabled = false;
    }
  });

  const params = new URLSearchParams(location.search);
  const code = params.get('code');
  if (code || params.has('error')) {
    history.replaceState(null, '', callback.pathname);
    login.disabled = true;
    try {
      const verifier = sessionStorage.getItem(verifierKey);
      sessionStorage.removeItem(verifierKey);
      if (!code || !verifier) throw new Error('Login incompleto');
      const session = await request('/auth/v1/token?grant_type=pkce', {
        method: 'POST',
        body: JSON.stringify({ auth_code: code, code_verifier: verifier }),
      });
      accessToken = session.access_token;
      const user = session.user;
      if (!accessToken || !user?.id) throw new Error('Sessão inválida');
      document.querySelector('#profile').textContent =
        user.user_metadata?.full_name || user.user_metadata?.name ||
        user.email || 'Conta autenticada';
      login.hidden = true;
      form.hidden = false;
    } catch {
      accessToken = undefined;
      status.textContent = 'Não foi possível confirmar o login. Tente novamente.';
      login.disabled = false;
    }
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!accessToken || !document.querySelector('#confirm').checked) return;
    const button = form.querySelector('button');
    if (button.disabled) return;
    button.disabled = true;
    status.textContent = 'Excluindo a conta…';
    try {
      const deleted = await request('/rest/v1/rpc/farm_delete_my_account', {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}` },
        body: '{}',
      });
      if (deleted !== true) throw new Error('Exclusão não confirmada');
      accessToken = undefined;
      form.hidden = true;
      document.querySelector('#profile').textContent = '';
      status.textContent = 'Sua conta do Little Farm e os dados na nuvem foram excluídos.';
    } catch {
      status.textContent =
        'Não foi possível confirmar a exclusão. Tente novamente ou use o contato de privacidade.';
      button.disabled = false;
    }
  });
}
