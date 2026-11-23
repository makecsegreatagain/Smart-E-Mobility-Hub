export function initializeViewMode({ document, window, onChange = () => {} }) {
  let mode = 'auto';
  const compact = () => window.matchMedia('(max-width: 720px)').matches;
  const button = document.getElementById('viewToggle');
  function render() {
    const mobile = mode === 'mobile' || (mode === 'auto' && compact());
    document.body.classList.toggle('view-mobile', mode === 'mobile');
    document.body.classList.toggle('view-desktop', mode === 'desktop');
    button.querySelector('.view-label').textContent = `${mobile ? 'Desktop' : 'Mobile'} view`;
    button.setAttribute('aria-label', `Switch to ${mobile ? 'desktop' : 'mobile'} view`);
  }
  button.addEventListener('click', () => { mode = mode === 'auto' ? (compact() ? 'desktop' : 'mobile') : mode === 'mobile' ? 'desktop' : 'mobile'; render(); onChange(); });
  window.matchMedia('(max-width: 720px)').addEventListener('change', () => { if (mode === 'auto') render(); });
  render();
}
