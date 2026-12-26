// ==UserScript==
// @name         Google Photos – Delete key to Trash
// @namespace    local.google-photos.shortcuts
// @version      1.4.1
// @description  Press Delete to move the current or selected Google Photos to Trash, with optional confirmation. Works in the library and albums.
// @match        https://photos.google.com/*
// @run-at       document-start
// @noframes
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        GM_unregisterMenuCommand
// ==/UserScript==

(() => {
  'use strict';
  const needsConfirmation = () => GM_getValue('confirmTrash', true) !== false;
  if (GM_getValue('confirmTrash') === undefined) GM_setValue('confirmTrash', true);
  let menuId;
  function toggleConfirmation() {
    const enabled = needsConfirmation();
    if (enabled && !confirm('Skip confirmation for Delete in Google Photos? This affects all selected photos across all Google Photos accounts in this browser profile.')) return;
    GM_setValue('confirmTrash', !enabled);
    updateMenu();
  }
  function updateMenu() {
    const enabled = needsConfirmation();
    if (typeof GM_registerMenuCommand !== 'function') return;
    if (menuId != null) GM_unregisterMenuCommand(menuId);
    menuId = GM_registerMenuCommand(
      'Delete key confirmation: ' + (enabled ? 'ON — turn off' : 'OFF — turn on'),
      toggleConfirmation);
  }
  updateMenu();
  window.addEventListener('focus', updateMenu);
  const editors = 'input, textarea, select, [role="textbox"], [role="searchbox"], [role="combobox"]';
  const overlays = 'dialog[open], [role="dialog"], [role="alertdialog"], [aria-modal="true"], [role="menu"]';
  const trash = /^(?:move to (?:the )?(?:trash|bin)|העברה לאשפה|העברה לפח)(?:\s*\(#\))?$/i;

  function visible(el) {
    if (el.closest('[hidden], [inert], [aria-hidden="true"]')) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 &&
      r.left < innerWidth && r.top < innerHeight && getComputedStyle(el).visibility === 'visible';
  }

  function isTrashButton(button) {
    const label = button.getAttribute('aria-label') || button.getAttribute('data-tooltip') ||
      button.title || '';
    return trash.test(label.trim()) && !button.closest(':disabled, [aria-disabled="true"], nav, [role="navigation"]') &&
      visible(button);
  }

  let pending = false;
  function invokeTrash(button, viaMenu = false) {
    const ask = needsConfirmation();
    if (ask && !viaMenu) return button.click();
    // Only follow the dialog opened by this shortcut. Cancel on intervening input.
    const url = location.href;
    const controller = new AbortController();
    const observer = new MutationObserver(inspect);
    const timer = setTimeout(stop, 1800);
    const deadline = performance.now() + 1800;
    function stop() {
      controller.abort();
      observer.disconnect();
      clearTimeout(timer);
      pending = false;
    }
    function inspect() {
      if (controller.signal.aborted || performance.now() >= deadline || location.href !== url ||
          document.hidden || (!ask && needsConfirmation())) return stop();
      const active = [...document.querySelectorAll(overlays)].filter(visible);
      if (viaMenu) {
        if (active.some(el => !el.matches('[role="menu"]'))) return stop();
        const items = [...document.querySelectorAll('[role="menuitem"]')].filter(visible);
        const matches = items.filter(item => !item.closest('[aria-disabled="true"], :disabled') &&
          trash.test((item.getAttribute('aria-label') || item.innerText || item.textContent || '').trim()));
        if (!matches.length) return;
        if (matches.length !== 1 || active.length > 1) return stop();
        viaMenu = false;
        if (ask) stop();
        matches[0].click();
        return;
      }
      if (!active.length) return;
      const dialog = active[0];
      if (active.some(el => el.matches('[role="menu"]'))) return;
      if (active.length !== 1) return stop();
      const actions = [...dialog.querySelectorAll('button, [role="button"]')].filter(visible);
      if (!actions.length) return;
      const targets = actions.filter(el => {
        const name = el.getAttribute('aria-label') || el.textContent || '';
        return trash.test(name.trim()) && !el.closest(':disabled, [aria-disabled="true"]');
      });
      stop();
      if (targets.length === 1) targets[0].click();
    }
    pending = true;
    for (const type of ['pointerdown', 'keydown', 'blur', 'pagehide']) {
      window.addEventListener(type, stop, {capture: type !== 'blur', signal: controller.signal});
    }
    observer.observe(document.documentElement, {childList: true, subtree: true, attributes: true});
    try {
      button.click();
      inspect();
    } catch (error) {
      stop();
      throw error;
    }
  }

  window.addEventListener('keydown', event => {
    if (!event.isTrusted || event.key !== 'Delete' || event.defaultPrevented ||
        event.altKey || event.ctrlKey || event.shiftKey || event.metaKey || event.isComposing) return;
    if (event.composedPath().some(el => el.isContentEditable || el.matches?.(editors))) return;
    if (/^\/(?:u\/\d+\/)?(?:trash|bin|lockedfolder)(?:\/|$)/.test(location.pathname)) return;
    if ([...document.querySelectorAll(overlays)].some(visible)) return;

    // Only act when Photos exposes one unambiguous toolbar action.
    const all = [...document.querySelectorAll('button, [role="button"]')];
    const buttons = all.filter(isTrashButton);
    if (buttons.length > 1) return;
    let target = buttons[0];
    if (!target) {
      const named = pattern => all.filter(el =>
        pattern.test((el.getAttribute('aria-label') || el.getAttribute('data-tooltip') || el.title || '').trim()) &&
        visible(el) && !el.closest('[aria-disabled="true"], :disabled'));
      const clear = named(/^(Clear selection|ניקוי הבחירה)$/i);
      let options = named(/^(More options|אפשרויות נוספות)$/i);
      if (clear.length === 1) {
        // The underlying album toolbar can remain mounted during selection.
        let parent = clear[0].parentElement;
        while (parent) {
          const container = parent;
          if (options.some(el => container.contains(el))) break;
          parent = container.parentElement;
        }
        options = options.filter(el => parent?.contains(el));
      } else if (!/\/photo\/[^/]+/.test(location.pathname)) return;
      if (options.length !== 1) return;
      target = options[0];
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!event.repeat && !pending) invokeTrash(target, !buttons.length);
  }, true);
})();

