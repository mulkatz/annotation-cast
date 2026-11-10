const buttons = document.querySelectorAll('[data-preview]');
for (const button of buttons) {
  button.addEventListener('click', () => {
    for (const candidate of buttons) {
      const selected = candidate === button;
      candidate.setAttribute('aria-pressed', String(selected));
      candidate.classList.toggle('active', selected);
      const panel = document.getElementById(
        `preview-${candidate.dataset.preview}`,
      );
      if (panel) panel.hidden = !selected;
    }
  });
}
