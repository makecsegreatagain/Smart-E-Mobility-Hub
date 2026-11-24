export async function initializeAuth({ apiRequest, document, location, readFormValues, onError = () => {}, sessionStorage = globalThis.sessionStorage }) {
  let currentAccount = null;
  try { currentAccount = await apiRequest('/api/session'); } catch {}
  if (currentAccount) sessionStorage?.setItem('mobility-role', currentAccount.role);
  document.getElementById('authGate').hidden = Boolean(currentAccount);

  const form = document.getElementById('authForm'), submit = document.getElementById('authSubmit'), error = document.getElementById('authError');
  form.addEventListener('submit', async event => {
    event.preventDefault();
    submit.disabled = true;
    error.textContent = '';
    try {
      const account = await apiRequest(form.dataset.mode === 'register' ? '/api/register' : '/api/login', { method: 'POST', body: JSON.stringify(readFormValues(form)) });
      sessionStorage?.setItem('mobility-role', account.role);
      location.reload();
    } catch (problem) { error.textContent = problem.message; }
    finally { submit.disabled = false; }
  });
  document.getElementById('authSwitch').addEventListener('click', () => {
    const register = form.dataset.mode !== 'register';
    form.dataset.mode = register ? 'register' : 'login';
    document.getElementById('authTitle').textContent = register ? 'Create account' : 'Sign in';
    document.getElementById('authDescription').textContent = register ? 'Create your mobility account.' : 'Access your mobility account.';
    submit.textContent = register ? 'Create account' : 'Sign in';
    document.getElementById('authSwitch').textContent = register ? 'Already have an account? Sign in' : 'Create account';
    document.querySelector('#authForm [name=password]').autocomplete = register ? 'new-password' : 'current-password';
    error.textContent = '';
  });
  document.getElementById('logoutBtn').addEventListener('click', async () => {
    try { await apiRequest('/api/logout', { method: 'POST' }); sessionStorage?.removeItem('mobility-role'); location.reload(); }
    catch { onError('Could not sign out.'); }
  });
  return currentAccount;
}
