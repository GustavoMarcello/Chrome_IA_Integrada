import test from 'node:test';
import assert from 'node:assert/strict';
import { createSettingsPanelController } from '../app/settingsPanel.js';

function node() {
  const callbacks=new Map();
  return {
    hidden:false,
    attributes:{},
    focused:false,
    children:new Set(),
    addEventListener(type,fn){callbacks.set(type,fn);},
    dispatch(type,event={}){callbacks.get(type)?.(event);},
    contains(target){return target===this || this.children.has(target);},
    setAttribute(name,value){this.attributes[name]=value;},
    focus(){this.focused=true;}
  };
}

function setup() {
  const panel=node(), toggle=node(), changeHint=node(), doc=node();
  panel.hidden=true;
  changeHint.hidden=true;
  let generating=false;
  const controller=createSettingsPanelController({
    panel,toggle,changeHint,doc,isGenerating:()=>generating
  });
  return {panel,toggle,changeHint,doc,controller,
    setGenerating(value){generating=value;}
  };
}

test('botão abre e fecha painel sincronizando aria-expanded',()=>{
  const ui=setup();
  ui.toggle.dispatch('click');
  assert.equal(ui.panel.hidden,false);
  assert.equal(ui.toggle.attributes['aria-expanded'],'true');
  ui.toggle.dispatch('click');
  assert.equal(ui.panel.hidden,true);
  assert.equal(ui.toggle.attributes['aria-expanded'],'false');
});

test('clique dentro do painel ou no botão mantém painel aberto',()=>{
  const ui=setup();
  const slider={};
  ui.panel.children.add(slider);
  ui.toggle.dispatch('click');
  ui.doc.dispatch('pointerdown',{target:slider});
  assert.equal(ui.panel.hidden,false);
  ui.doc.dispatch('pointerdown',{target:ui.toggle});
  assert.equal(ui.panel.hidden,false);
});

test('clique fora do painel fecha e limpa o aviso sem disparar geração',()=>{
  const ui=setup();
  ui.setGenerating(true);
  ui.toggle.dispatch('click');
  ui.controller.notifySettingsChanged();
  assert.equal(ui.changeHint.hidden,false);
  ui.doc.dispatch('pointerdown',{target:{}});
  assert.equal(ui.panel.hidden,true);
  assert.equal(ui.changeHint.hidden,true);
  assert.equal(ui.toggle.attributes['aria-expanded'],'false');
});

test('Escape fecha painel e devolve foco ao botão',()=>{
  const ui=setup();
  ui.toggle.dispatch('click');
  ui.doc.dispatch('keydown',{key:'Escape'});
  assert.equal(ui.panel.hidden,true);
  assert.equal(ui.toggle.focused,true);
  assert.equal(ui.toggle.attributes['aria-expanded'],'false');
});

test('aviso aparece somente após alteração durante geração',()=>{
  const ui=setup();
  ui.toggle.dispatch('click');
  ui.controller.notifySettingsChanged();
  assert.equal(ui.changeHint.hidden,true);
  ui.setGenerating(true);
  ui.controller.notifySettingsChanged();
  assert.equal(ui.changeHint.hidden,false);
  ui.setGenerating(false);
  ui.controller.notifySettingsChanged();
  assert.equal(ui.changeHint.hidden,true);
});

test('aviso diferencia preferência persistida de falha de armazenamento',()=>{
  const ui=setup();
  ui.setGenerating(true);
  ui.toggle.dispatch('click');
  ui.controller.notifySettingsChanged({persisted:false});
  assert.match(ui.changeHint.textContent,/não pôde ser salva/);
  ui.controller.notifySettingsChanged({persisted:true});
  assert.match(ui.changeHint.textContent,/Configurações salvas/);
});
