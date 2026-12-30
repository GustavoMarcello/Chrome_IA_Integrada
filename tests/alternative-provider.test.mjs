import test from 'node:test';
import assert from 'node:assert/strict';
import { AIProvider } from '../providers/AIProvider.js';
import { AIService } from '../services/aiService.js';
import { collectModelResponse } from '../services/responsePipeline.js';
import { buildInitialHistory } from '../services/conversationContext.js';

class PortugueseProvider extends AIProvider {
  constructor() {
    super({id:'pt-native-model',label:'Modelo PT simulado',languages:['pt']});
    this.created=0;
    this.disposed=0;
    this.prompts=0;
  }
  isAvailable() { return true; }
  async availability() { return 'available'; }
  async createSession() { this.created++; return { destroy:()=>this.disposed++ }; }
  async *stream(_session,_messages,{signal}={}) {
    if (signal?.aborted) throw new DOMException('Cancelado','AbortError');
    this.prompts++;
    yield 'Olá';
    yield ', tudo bem?';
  }
}

function request({messages=[],conversationId='conversa-1',assistantMessageId='a1'}={}) {
  return {
    conversationId,assistantMessageId,conversationLanguage:'pt',
    priorMessages:messages,
    userMessage:{role:'user',text:'sou homem',images:[]},
    settings:{temperature:.7,topK:8,answerLength:'short'},
    signal:new AbortController().signal,
    onToken() {},onStatus() {}
  };
}

test('modelo não-Chrome, nativo em português, gera sem Translator API',async()=>{
  const provider=new PortugueseProvider();
  let translated=false;
  const languageService={
    detect:async()=>'pt',
    label:()=> 'português',
    translate:async()=>{translated=true;throw new Error('A tradução não deveria acontecer.');},
    translateHistoricalMessage:async (message)=>message.text
  };
  const service=new AIService(languageService,{provider});
  const first=await service.generate(request());
  assert.equal(first.text,'Olá, tudo bem?');
  assert.equal(first.modelLanguage,'pt');
  assert.equal(translated,false);
  assert.equal(provider.created,1);
  const history=[
    {id:'u1',role:'user',text:'sou homem'},
    {id:'a1',role:'assistant',text:'Olá, tudo bem?'}
  ];
  const second=await service.generate(request({messages:history,assistantMessageId:'a2'}));
  assert.equal(second.text,'Olá, tudo bem?');
  assert.equal(provider.created,1,'reutiliza sessão do provedor alternativo');
  assert.equal(provider.prompts,2);
  service.releaseSession();
  assert.equal(provider.disposed,1);
});

test('pipeline não repete snapshots de streaming e preserva texto final', async()=>{
  const text=[];
  async function* stream() { yield 'Olá'; yield 'Olá, tudo'; yield 'Olá, tudo bem'; }
  const result=await collectModelResponse({
    stream:stream(),
    languageService:{}, original:'hello',targetLanguage:'en',detectedLanguage:'en',
    signal:{aborted:false},onToken:(value)=>text.push(value),onStatus:()=>{}
  });
  assert.equal(result.finalText,'Olá, tudo bem');
  assert.equal(text[text.length-1],'Olá, tudo bem');
});

test('contexto histórico com uma tradução quebrada preserva pares completos',async()=>{
  const messages=[
    {id:'u1',role:'user',text:'um',modelLanguage:'pt'},
    {id:'a1',role:'assistant',text:'dois',modelLanguage:'pt'},
    {id:'u2',role:'user',text:'bad',modelLanguage:'es'},
    {id:'a2',role:'assistant',text:'bad',modelLanguage:'es'},
    {id:'u3',role:'user',text:'três',modelLanguage:'pt'},
    {id:'a3',role:'assistant',text:'quatro',modelLanguage:'pt'}
  ];
  const result=await buildInitialHistory({
    priorMessages:messages,compactHistory:false,targetLanguage:'en',
    signal:{aborted:false},onStatus:()=>{},
    languageService:{translateHistoricalMessage:async(m)=>{
      if(m.modelLanguage==='es')throw new Error('não suportado');
      return m.text;
    }}
  });
  assert.deepEqual(result.map(m=>m.content),['um','dois','três','quatro']);
});
