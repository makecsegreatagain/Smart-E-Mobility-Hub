export function createRouter({ pages, userPages, operatorPages, getRole, document, window, onPageEnter = {} }) {
  function showPage(id) {
    const allowed = getRole() === 'Operator' ? operatorPages : userPages;
    if (!pages[id] || !allowed.includes(id)) return false;
    document.querySelectorAll('.page').forEach(page => page.classList.toggle('active', page.id === id));
    document.querySelectorAll('.nav button[data-page], .mobile-nav button[data-page]').forEach(button => button.classList.toggle('active', button.dataset.page === id));
    document.getElementById('crumb').textContent = pages[id];
    onPageEnter[id]?.();
    document.getElementById('sidebar').classList.remove('open');
    window.scrollTo(0, 0);
    return true;
  }

  document.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.page || button.dataset.go) showPage(button.dataset.page || button.dataset.go);
    else if (button.id === 'menu' || button.id === 'mobileMore') document.getElementById('sidebar').classList.toggle('open');
    else if (button.id === 'notif') showPage(getRole() === 'User' ? 'notifications' : 'alerts');
    else return;
    event.stopImmediatePropagation();
  });

  return { showPage };
}
