import test from 'node:test';
import assert from 'node:assert/strict';
import { createAppState } from '../app/state.js';
import { createChatView } from '../ui/chatView.js';

function element() {
  const handlers = new Map();
  return {
    children: [], hidden:false, textContent:'', className:'',
    addEventListener(name, listener) { handlers.set(name, listener); },
    trigger(name) { handlers.get(name)?.(); },
    replaceChildren(...children) { this.children = [...children]; },
    appendChild(child) { this.children.push(child); },
    append(...children) { this.children.push(...children); },
    setAttribute() {}
  };
}

test('Todas as conversas não encerra a sessão durante gravação ou geração', () => {
  const previousDocument = globalThis.document;
  globalThis.document = { createElement: () => element() };
  try {
    const state = createAppState();
    state.currentProjectId = 'projeto-1';
    const dom = {
      'project-list':element(),
      'conversation-list':element(),
      'conversation-count':element(),
      'current-project-label':element()
    };
    let releases = 0;
    let alerts = 0;
    const view = createChatView({
      dom, state,
      ai: { releaseSession() { releases++; } },
      notify() { alerts++; },
      currentConversation: () => null,
      updateSendButton() {},
      closeSidebar() {},
      removeConversation() {},
      removeProject() {}
    });

    view.renderNavigation();
    const all = dom['project-list'].children[0];

    state.submitting = true;
    all.trigger('click');
    assert.equal(state.currentProjectId, 'projeto-1');
    assert.equal(releases, 0);

    state.submitting = false;
    state.generating = true;
    all.trigger('click');
    assert.equal(state.currentProjectId, 'projeto-1');
    assert.equal(releases, 0);
    assert.equal(alerts, 2);

    state.generating = false;
    // O comportamento em repouso não é testado aqui porque requer renderAll,
    // que depende dos demais elementos de tela.
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
});
