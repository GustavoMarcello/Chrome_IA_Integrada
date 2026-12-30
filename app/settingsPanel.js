/**
 * Controle do painel de parâmetros. Mantém o estado visual e aria-expanded
 * sincronizados, sem interferir com uma resposta do modelo em andamento.
 */
export function createSettingsPanelController({
  panel, toggle, changeHint, doc, isGenerating
}) {
  const setOpen = (open) => {
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    if (!open) changeHint.hidden = true;
  };

  const handleOutsidePointer = (event) => {
    if (panel.hidden || panel.contains(event.target) || toggle.contains(event.target)) return;
    setOpen(false);
  };

  const handleEscape = (event) => {
    if (event.key !== 'Escape' || panel.hidden) return;
    setOpen(false);
    toggle.focus();
  };

  toggle.addEventListener('click', () => setOpen(panel.hidden));
  doc.addEventListener('pointerdown', handleOutsidePointer);
  doc.addEventListener('keydown', handleEscape);

  return {
    notifySettingsChanged({ persisted = true } = {}) {
      changeHint.hidden = !isGenerating();
      if (!changeHint.hidden) {
        changeHint.textContent = persisted
          ? 'Configurações salvas. As alterações serão aplicadas à próxima resposta.'
          : 'Alteração aplicada à próxima resposta, mas não pôde ser salva neste navegador.';
      }
    },
    setOpen
  };
}
