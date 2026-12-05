/**
 * Shared Desktop Stealth UI Helpers
 * 1) Masks the OS hardware mouse arrow (`cursor: none !important`) across desktop UI
 *    while rendering an in-DOM stealth reticle strictly inside the content-protected
 *    Electron BrowserWindow (invisible to interviewer screen share & recordings).
 * 2) Replaces native OS `<select>` and `<input list>` popups with in-DOM custom menus
 *    so language lists and option menus never render in unprotected OS popup HWNDs.
 */
(function () {
  'use strict';

  function installStealthCursor() {
    if (typeof document === 'undefined' || !document.body) return;
    if (document.getElementById('medha-stealth-cursor')) return;

    const style = document.createElement('style');
    style.id = 'medha-stealth-cursor-style';
    style.textContent = `
      html, body, *, *::before, *::after,
      button, a, select, option, input, textarea, label, summary, [role="button"], .command-item, .btn {
        cursor: none !important;
      }
      #medha-stealth-cursor {
        position: fixed;
        top: 0;
        left: 0;
        width: 10px;
        height: 10px;
        margin-left: -5px;
        margin-top: -5px;
        border-radius: 50%;
        border: 1.5px solid rgba(255, 255, 255, 0.92);
        background: rgba(255, 255, 255, 0.22);
        box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.45);
        pointer-events: none;
        z-index: 2147483647;
        opacity: 0;
        transform: translate3d(-100px, -100px, 0);
        transition: opacity 90ms ease, width 90ms ease, height 90ms ease, margin 90ms ease, background 90ms ease;
        will-change: transform, opacity;
      }
      #medha-stealth-cursor.is-visible {
        opacity: 1;
      }
      #medha-stealth-cursor.is-interactive {
        width: 12px;
        height: 12px;
        margin-left: -6px;
        margin-top: -6px;
        background: rgba(96, 165, 250, 0.35);
        border-color: rgba(255, 255, 255, 0.98);
      }
      #medha-stealth-cursor.is-pressed {
        width: 8px;
        height: 8px;
        margin-left: -4px;
        margin-top: -4px;
        background: rgba(74, 222, 128, 0.75);
      }
      .stealth-select-native {
        position: absolute !important;
        width: 1px !important;
        height: 1px !important;
        opacity: 0 !important;
        pointer-events: none !important;
        overflow: hidden !important;
        margin: 0 !important;
        padding: 0 !important;
        border: 0 !important;
      }
      .stealth-select {
        position: relative;
        display: inline-flex;
        align-items: center;
        -webkit-app-region: no-drag;
      }
      .stealth-select.is-disabled {
        opacity: 0.45;
        pointer-events: none;
      }
      .stealth-select-trigger {
        display: inline-flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        width: 100%;
        background: rgba(255, 255, 255, 0.10);
        border: 1px solid rgba(255, 255, 255, 0.22);
        border-radius: 6px;
        color: rgba(255, 255, 255, 0.95);
        font-family: inherit;
        font-size: 11.5px;
        font-weight: 600;
        padding: 5px 9px;
        text-align: left;
        transition: background 0.15s ease, border-color 0.15s ease;
        -webkit-app-region: no-drag;
      }
      .stealth-select-trigger:hover,
      .stealth-select.is-open .stealth-select-trigger {
        background: rgba(255, 255, 255, 0.16);
        border-color: rgba(255, 255, 255, 0.36);
      }
      .stealth-select-caret {
        font-size: 9px;
        opacity: 0.78;
        transition: transform 0.15s ease;
        flex-shrink: 0;
      }
      .stealth-select.is-open .stealth-select-caret {
        transform: rotate(180deg);
      }
      .stealth-select-menu {
        position: absolute;
        top: calc(100% + 5px);
        right: 0;
        min-width: 100%;
        width: max-content;
        max-height: 220px;
        overflow-y: auto;
        background: rgba(14, 16, 22, 0.94);
        backdrop-filter: blur(20px) saturate(140%);
        border: 1px solid rgba(255, 255, 255, 0.20);
        border-radius: 8px;
        box-shadow: 0 12px 28px rgba(0, 0, 0, 0.50);
        padding: 4px;
        z-index: 2500;
        display: none;
        flex-direction: column;
        gap: 2px;
        -webkit-app-region: no-drag;
      }
      .stealth-select.is-open .stealth-select-menu {
        display: flex;
      }
      .stealth-select.open-up .stealth-select-menu {
        top: auto;
        bottom: calc(100% + 5px);
      }
      .stealth-select-option {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        width: 100%;
        padding: 6px 10px;
        border: 0;
        border-radius: 5px;
        background: transparent;
        color: rgba(255, 255, 255, 0.88);
        font-family: inherit;
        font-size: 11.5px;
        font-weight: 500;
        text-align: left;
        white-space: nowrap;
        transition: background 0.12s ease, color 0.12s ease;
      }
      .stealth-select-option:hover {
        background: rgba(255, 255, 255, 0.12);
        color: #ffffff;
      }
      .stealth-select-option.is-selected {
        background: rgba(74, 222, 128, 0.20);
        color: #86efac;
        font-weight: 600;
      }
    `;
    document.head.appendChild(style);

    const cursorEl = document.createElement('div');
    cursorEl.id = 'medha-stealth-cursor';
    cursorEl.setAttribute('aria-hidden', 'true');
    document.body.appendChild(cursorEl);

    const interactiveSelector = 'button, a, select, input, textarea, summary, label, [role="button"], .command-item, .stealth-select-trigger, .stealth-select-option, .icon-option, .choice-card, .btn';

    const moveCursor = (e) => {
      cursorEl.style.transform = `translate3d(${e.clientX}px, ${e.clientY}px, 0)`;
      cursorEl.classList.add('is-visible');
      const overInteractive = !!(e.target && e.target.closest && e.target.closest(interactiveSelector));
      cursorEl.classList.toggle('is-interactive', overInteractive);
    };

    const hideCursor = () => {
      cursorEl.classList.remove('is-visible', 'is-pressed');
    };

    document.addEventListener('mousemove', moveCursor, { passive: true });
    document.addEventListener('mousedown', () => cursorEl.classList.add('is-pressed'), { passive: true });
    document.addEventListener('mouseup', () => cursorEl.classList.remove('is-pressed'), { passive: true });
    document.addEventListener('mouseleave', hideCursor, { passive: true });
    window.addEventListener('blur', hideCursor, { passive: true });
  }

  function enhanceStealthSelects(root = document, options = {}) {
    if (typeof document === 'undefined') return [];
    const { onToggle, compactTrigger = false } = options;
    const selects = Array.from(root.querySelectorAll('select:not([data-stealth-enhanced="1"])'));
    const wrappers = [];

    const closeAll = (exceptWrapper = null) => {
      document.querySelectorAll('.stealth-select.is-open').forEach((w) => {
        if (w !== exceptWrapper) {
          w.classList.remove('is-open');
          const btn = w.querySelector('.stealth-select-trigger');
          if (btn) btn.setAttribute('aria-expanded', 'false');
          if (typeof w._onToggle === 'function') {
            w._onToggle(false, w);
          }
        }
      });
    };

    if (!window.__medhaStealthSelectGlobalBound) {
      window.__medhaStealthSelectGlobalBound = true;
      document.addEventListener('click', (e) => {
        if (!e.target || !e.target.closest || !e.target.closest('.stealth-select')) {
          closeAll(null);
        }
      });
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          closeAll(null);
        }
      });
      window.addEventListener('blur', () => closeAll(null));
    }

    selects.forEach((selectEl) => {
      selectEl.dataset.stealthEnhanced = '1';
      selectEl.classList.add('stealth-select-native');
      selectEl.tabIndex = -1;

      const wrapper = document.createElement('div');
      wrapper.className = 'stealth-select';
      if (selectEl.classList.contains('input-field')) {
        wrapper.style.minWidth = '155px';
      }
      wrapper._onToggle = onToggle;

      const trigger = document.createElement('button');
      trigger.type = 'button';
      trigger.className = 'stealth-select-trigger';
      trigger.id = `${selectEl.id || 'select'}Trigger`;
      trigger.setAttribute('aria-haspopup', 'listbox');
      trigger.setAttribute('aria-expanded', 'false');

      const labelSpan = document.createElement('span');
      labelSpan.className = 'stealth-select-label';
      const caret = document.createElement('span');
      caret.className = 'stealth-select-caret';
      caret.textContent = '▾';
      trigger.appendChild(labelSpan);
      trigger.appendChild(caret);

      const menu = document.createElement('div');
      menu.className = 'stealth-select-menu';
      menu.setAttribute('role', 'listbox');
      menu.id = `${selectEl.id || 'select'}Menu`;

      const syncFromNative = () => {
        const selectedOpt = selectEl.options[selectEl.selectedIndex] || selectEl.options[0];
        const text = selectedOpt ? selectedOpt.textContent.trim() : '';
        labelSpan.textContent = compactTrigger && selectedOpt && selectedOpt.dataset.short
          ? selectedOpt.dataset.short
          : text;
        wrapper.classList.toggle('is-disabled', !!selectEl.disabled);
        trigger.disabled = !!selectEl.disabled;

        Array.from(menu.querySelectorAll('.stealth-select-option')).forEach((btn) => {
          const active = btn.dataset.value === selectEl.value;
          btn.classList.toggle('is-selected', active);
          btn.setAttribute('aria-selected', active ? 'true' : 'false');
        });
      };

      const rebuildOptions = () => {
        menu.innerHTML = '';
        Array.from(selectEl.options).forEach((opt) => {
          const item = document.createElement('button');
          item.type = 'button';
          item.className = 'stealth-select-option';
          item.setAttribute('role', 'option');
          item.dataset.value = opt.value;
          item.textContent = opt.textContent.trim();
          item.addEventListener('click', (e) => {
            e.stopPropagation();
            if (selectEl.value !== opt.value) {
              selectEl.value = opt.value;
              selectEl.dispatchEvent(new Event('change', { bubbles: true }));
            } else {
              syncFromNative();
            }
            wrapper.classList.remove('is-open');
            trigger.setAttribute('aria-expanded', 'false');
            if (typeof onToggle === 'function') {
              onToggle(false, wrapper);
            }
          });
          menu.appendChild(item);
        });
        syncFromNative();
      };

      // Intercept programmatic `selectEl.value = ...` & `selectEl.disabled = ...`
      const protoDesc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
      if (protoDesc && protoDesc.get && protoDesc.set) {
        Object.defineProperty(selectEl, 'value', {
          configurable: true,
          get() {
            return protoDesc.get.call(selectEl);
          },
          set(val) {
            protoDesc.set.call(selectEl, val);
            syncFromNative();
          }
        });
      }

      const disabledDesc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'disabled');
      if (disabledDesc && disabledDesc.get && disabledDesc.set) {
        Object.defineProperty(selectEl, 'disabled', {
          configurable: true,
          get() {
            return disabledDesc.get.call(selectEl);
          },
          set(val) {
            disabledDesc.set.call(selectEl, val);
            syncFromNative();
          }
        });
      }

      selectEl.addEventListener('change', syncFromNative);

      trigger.addEventListener('click', (e) => {
        e.stopPropagation();
        const willOpen = !wrapper.classList.contains('is-open');
        closeAll(willOpen ? wrapper : null);
        wrapper.classList.remove('open-up');
        wrapper.classList.toggle('is-open', willOpen);
        trigger.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
        if (willOpen && typeof onToggle !== 'function') {
          const rect = wrapper.getBoundingClientRect();
          const menuRect = menu.getBoundingClientRect();
          if (rect.bottom + menuRect.height + 12 > window.innerHeight && rect.top > menuRect.height + 12) {
            wrapper.classList.add('open-up');
          }
        }
        if (typeof onToggle === 'function') {
          onToggle(willOpen, wrapper);
        }
      });

      wrapper.appendChild(trigger);
      wrapper.appendChild(menu);
      selectEl.parentNode.insertBefore(wrapper, selectEl.nextSibling);
      rebuildOptions();
      wrappers.push(wrapper);
    });

    return wrappers;
  }

  function enhanceStealthDatalists(root = document) {
    if (typeof document === 'undefined') return [];
    const inputs = Array.from(root.querySelectorAll('input[list]:not([data-stealth-datalist="1"])'));
    const wrappers = [];

    inputs.forEach((inputEl) => {
      const listId = inputEl.getAttribute('list');
      const datalistEl = listId ? document.getElementById(listId) : null;
      if (!datalistEl) return;

      inputEl.dataset.stealthDatalist = '1';
      inputEl.removeAttribute('list');
      datalistEl.style.display = 'none';

      const wrapper = document.createElement('div');
      wrapper.className = 'stealth-select';
      wrapper.style.width = '100%';
      wrapper.style.display = 'block';

      inputEl.parentNode.insertBefore(wrapper, inputEl);
      wrapper.appendChild(inputEl);

      const menu = document.createElement('div');
      menu.className = 'stealth-select-menu';
      menu.style.left = '0';
      menu.style.right = '0';
      menu.style.width = '100%';

      const options = Array.from(datalistEl.querySelectorAll('option')).map((opt) => ({
        value: opt.value,
        label: opt.textContent.trim() || opt.value
      }));

      options.forEach((opt) => {
        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'stealth-select-option';
        item.textContent = opt.label;
        item.addEventListener('mousedown', (e) => {
          e.preventDefault();
          inputEl.value = opt.value;
          inputEl.dispatchEvent(new Event('change', { bubbles: true }));
          wrapper.classList.remove('is-open');
        });
        menu.appendChild(item);
      });

      const syncActive = () => {
        const cur = inputEl.value.trim();
        Array.from(menu.querySelectorAll('.stealth-select-option')).forEach((btn, idx) => {
          btn.classList.toggle('is-selected', options[idx] && options[idx].value === cur);
        });
      };

      inputEl.addEventListener('focus', () => {
        syncActive();
        wrapper.classList.add('is-open');
      });
      inputEl.addEventListener('click', () => {
        syncActive();
        wrapper.classList.add('is-open');
      });
      inputEl.addEventListener('input', syncActive);
      inputEl.addEventListener('blur', () => {
        setTimeout(() => wrapper.classList.remove('is-open'), 120);
      });

      wrapper.appendChild(menu);
      wrappers.push(wrapper);
    });

    return wrappers;
  }

  function enableStealthDrag(selectors = ['.command-tab', '.drag-handle', '.chat-header', '.settings-header', '.header']) {
    if (typeof document === 'undefined') return;
    if (!window.electronAPI || typeof window.electronAPI.moveWindow !== 'function') return;

    const matchSel = Array.isArray(selectors) ? selectors.join(', ') : String(selectors);
    if (!matchSel) return;

    const styleId = 'medha-stealth-nodrag-style';
    if (!document.getElementById(styleId)) {
      const noDragStyle = document.createElement('style');
      noDragStyle.id = styleId;
      noDragStyle.textContent = `${matchSel} { -webkit-app-region: no-drag !important; }`;
      document.head.appendChild(noDragStyle);
    }

    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    const interactiveBlock = 'button, a, select, input, textarea, summary, label, [role="button"], .command-item, .stealth-select, .win-btn, .bar-win-btn, .btn, [data-no-drag]';

    document.addEventListener('mousedown', (e) => {
      if (e.button !== 0 || !e.target || !e.target.closest) return;
      if (e.target.closest(interactiveBlock)) return;
      const handle = e.target.closest(matchSel);
      if (!handle) return;
      dragging = true;
      lastX = e.screenX;
      lastY = e.screenY;
    });

    window.addEventListener('mousemove', (e) => {
      if (!dragging) return;
      const dx = e.screenX - lastX;
      const dy = e.screenY - lastY;
      if (dx !== 0 || dy !== 0) {
        lastX = e.screenX;
        lastY = e.screenY;
        window.electronAPI.moveWindow(dx, dy).catch(() => {});
      }
    });

    const stopDrag = () => {
      dragging = false;
    };
    window.addEventListener('mouseup', stopDrag);
    window.addEventListener('blur', stopDrag);
  }

  window.MedhaStealthUI = {
    installStealthCursor,
    enhanceStealthSelects,
    enhanceStealthDatalists,
    enableStealthDrag
  };

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', installStealthCursor);
    } else {
      installStealthCursor();
    }
  }
})();
