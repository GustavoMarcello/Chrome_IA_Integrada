import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSavedConversation, normalizeSavedMessage, hasStaleGenerationState } from '../services/conversationState.js';
import { StorageService } from '../services/storageService.js';

test('resposta concluída salva antes do finally não restaura spinner nem progresso', () => {
  const old = {
    id:'c1', title:'Teste', messages: [
      { id:'u1', role:'user', text:'Olá' },
      { id:'a1', role:'assistant', text:'Olá! Tudo bem?', modelLanguage:'en',
        streaming:true, progress:'Traduzindo português → inglês…' }
    ]
  };
  const clean = normalizeSavedConversation(old);
  assert.equal(hasStaleGenerationState(old), true);
  assert.equal(hasStaleGenerationState(clean), false);
  assert.equal(clean.messages[1].text, 'Olá! Tudo bem?');
  assert.equal(clean.messages[1].modelLanguage, 'en');
  assert.equal(clean.messages[1].streaming, undefined);
  assert.equal(clean.messages[1].progress, undefined);
  assert.equal(old.messages[1].streaming, true, 'não mexe nos dados da geração em memória');
});

test('erro existente permanece como erro estático sem animação', () => {
  const old = {role:'assistant',text:'Erro: Other generic failures occurred.',
    error:true,streaming:true,progress:'Gerando resposta…'};
  const clean = normalizeSavedMessage(old);
  assert.equal(clean.error, true);
  assert.equal(clean.text, old.text);
  assert.equal(clean.streaming, undefined);
  assert.equal(clean.progress, undefined);
});

test('geração sem resposta no momento da recarga é marcada como interrompida', () => {
  const clean = normalizeSavedMessage({role:'assistant',streaming:true,progress:'Preparando resposta…',text:''});
  assert.equal(clean.partial,true);
  assert.equal(clean.text,'Resposta interrompida.');
});

test('storage remove campos de UI tanto na escrita quanto na leitura de histórico legado', async () => {
  const database = new Map();
  const store = new StorageService();
  store.getAll = async () => [...database.values()];
  store.put = async (_table, record) => { database.set(record.id, record); return record; };
  const conversation = {
    id:'123',messages:[{id:'a1',role:'assistant',text:'Resposta anterior',
      streaming:true,progress:'Traduzindo português → inglês…'}]
  };
  await store.saveConversation(conversation);
  assert.equal(database.get('123').messages[0].streaming,undefined);
  assert.equal(conversation.messages[0].streaming,true);
  database.set('123',conversation); // Simula banco gravado por versão antiga.
  const loaded = await store.getConversations();
  assert.equal(loaded[0].messages[0].progress,undefined);
  assert.equal(database.get('123').messages[0].streaming,undefined,'corrige registro legado no banco');
});

test('imagens e flags de erros são preservadas intactas', () => {
  const blob = new Blob(['abc'], {type:'image/png'});
  const clean = normalizeSavedMessage({role:'assistant',text:'Exemplo',images:[{blob,name:'img.png'}],
    streaming:true,partial:true});
  assert.equal(clean.images[0].blob,blob);
  assert.equal(clean.partial,true);
});
