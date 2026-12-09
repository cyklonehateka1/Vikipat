import { toast } from './toast';

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

/**
 * Marks every field that fails its rules when a form is submitted, so nobody has to guess
 * which one the browser is complaining about. Cleared as soon as the field is valid again.
 */
export function installFieldValidation() {
  let burst = 0;
  document.addEventListener('invalid', (event) => {
    const el = event.target as Control;
    // The browser would only bubble on the first bad field; we mark them all instead.
    event.preventDefault();
    el.setAttribute('data-invalid', 'true');
    const label = el.closest('label, [data-field]');
    if (label) { label.setAttribute('data-invalid', 'true'); label.setAttribute('data-error', el.dataset.msg || el.validationMessage); }
    if (!burst) {
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      el.focus({ preventScroll: true });
      toast('Some fields are missing or not valid. They are marked in red.');
    }
    window.clearTimeout(burst);
    burst = window.setTimeout(() => { burst = 0; }, 400);
  }, true);

  const recheck = (event: Event) => {
    const el = event.target as Control;
    if (!el?.hasAttribute?.('data-invalid')) return;
    if (el.checkValidity()) {
      el.removeAttribute('data-invalid');
      const label = el.closest('label, [data-field]');
      label?.removeAttribute('data-invalid');
      label?.removeAttribute('data-error');
    } else {
      el.closest('label, [data-field]')?.setAttribute('data-error', el.dataset.msg || el.validationMessage);
    }
  };
  document.addEventListener('input', recheck, true);
  document.addEventListener('change', recheck, true);
}
