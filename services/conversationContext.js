/** Apenas turnos completos devem integrar initialPrompts e a sessão em cache. */
export function selectCompletedTurns(messages) {
  const completed = [];
  let pending = null;
  for (const item of messages || []) {
    if (item.role === 'user') {
      pending = item;
    } else if (item.role === 'assistant' && pending) {
      if (!item.error && !item.partial && typeof item.text === 'string' && item.text.trim()) {
        completed.push(pending, item);
      }
      pending = null;
    }
  }
  return completed;
}

export function selectRecentContext(messages, maxCharacters = 14000, maxMessages = 24) {
  const chosen = [];
  let characters = 0;
  for (let i = messages.length - 1; i >= 0 && chosen.length < maxMessages; i--) {
    const item = messages[i];
    if (!item?.text && !item?.images?.length) continue;
    const cost = (item.modelText || item.text || '').length + 50;
    if (characters + cost > maxCharacters && chosen.length) break;
    chosen.unshift(item);
    characters += cost;
  }
  // Um histórico válido começa por uma mensagem do usuário, não por uma resposta isolada.
  while (chosen.length && chosen[0].role === 'assistant') chosen.shift();
  // O histórico completo continua salvo; somente a parte recente cabe no contexto do modelo.
  return chosen;
}


export async function buildInitialHistory({priorMessages,compactHistory,targetLanguage,languageService,signal,onStatus}) {
  const recent=selectRecentContext(
    selectCompletedTurns(priorMessages),
    compactHistory ? 5000 : 14000,
    compactHistory ? 8 : 24
  );
  const history=[];
  let historicImages=0;
  for(let index=0; index+1<recent.length;index+=2){
    const entries=[];
    let imagesInPair=0;
    try {
      for(const message of recent.slice(index,index+2)){
        if(signal.aborted)throw new DOMException('Cancelado','AbortError');
        const text=await languageService.translateHistoricalMessage(
          message,targetLanguage,onStatus,signal
        );
        if(!text && !message.images?.length)throw new Error('Turno sem texto ou imagem');
        const parts=[{type:'text',value:text || 'Image attached.'}];
        if(message.role==='user' && historicImages+imagesInPair<2){
          for(const image of message.images || []){
            if(historicImages+imagesInPair>=2)break;
            parts.push({type:'image',value:image.blob});
            imagesInPair++;
          }
        }
        entries.push({role:message.role,content:parts.length===1?parts[0].value:parts});
      }
      history.push(...entries);
      historicImages+=imagesInPair;
    }catch(error){
      if(signal.aborted || error.name==='AbortError')throw error;
      // Um turno incompatível não impede que o usuário continue a conversa.
      console.warn('Um turno de histórico não pôde ser recuperado:',error.name);
      onStatus('Recuperando contexto: uma mensagem antiga foi ignorada…');
    }
  }
  return history;
}
