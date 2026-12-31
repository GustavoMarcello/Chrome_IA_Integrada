


const PT_MARKERS = new Set([
  'sou','homem','mano','virada','roupa','fim','ano','preciso','encontrar',
  'voce','voces','quero','nao','estou','obrigado','obrigada','minha','meu',
  'isso','aqui','falando','gostaria','tambem','poderia','explicar','ajudar',
  'calca','camisa','vestimenta','festa','reveillon','natal','entao','legal',
  'beleza','valeu','pra','cara','entender','qual','quais','explique','responda',
  'faca','escreva','sobre','hoje','ola','oi'
]);
const ES_MARKERS = new Set([
  'soy','hombre','hola','quiero','necesito','ropa','fiesta','puedes','gracias',
  'usted','estoy','buenas','pantalones','vestido','falda','encuentres','pero',
  'muchas','puedo','tienes','bueno','busco','navidad','celebracion',
  'dime','cuentame','explica','escribe','cual','donde'
]);
const EN_MARKERS = new Set([
  'how','what','why','when','where','can','you','your','please','hello','thanks',
  'want','need','better','engineer','am','the','looking','for','become','help',
  'is','are','does','do','tell','write','explain','describe','today','it',
  'make','could','would','should','summarize','improve','about','this','that',
  'with','give','me','some','joke','question','answer','simple','hi','hey',
  'difference','between','generate','create','programming',
  'who','whose','which','has','have','had','was','were','will','did','my',
  'know','invented','founded','history','computing','machine','learn','science'
]);
const FR_MARKERS = new Set([
  'bonjour','merci','pourquoi','comment','pouvez','vous','expliquer','expliquez',
  'ecrivez','francais','voudrais','quelle','quelles','quoi'
]);
const DE_MARKERS = new Set([
  'hallo','danke','bitte','warum','kannst','erklare','erklaere','beschreibung',
  'deutsch','welche','welcher','welches','guten','morgen','ich','mochte'
]);
const IT_MARKERS = new Set([
  'ciao','grazie','perche','spiegami','scrivi','italiano','vorrei','puoi',
  'buongiorno','quale','quali','descrivi','questo'
]);
export function languageHint(text) {
  const raw = String(text || '').toLowerCase();
  const normalized = raw.normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  const words = normalized.match(/[a-z]+/g) || [];
  const counts = { pt: 0, es: 0, en: 0, fr: 0, de: 0, it: 0 };
  for(const word of words) {
    if (PT_MARKERS.has(word)) counts.pt++;
    if (ES_MARKERS.has(word)) counts.es++;
    if (EN_MARKERS.has(word)) counts.en++;
    if (FR_MARKERS.has(word)) counts.fr++;
    if (DE_MARKERS.has(word)) counts.de++;
    if (IT_MARKERS.has(word)) counts.it++;
  }
  if (/\baño\b/i.test(raw)) counts.es += 3;
  if (/\b(sou homem|virada de ano|preciso encontrar|fim de ano)\b/i.test(normalized)) counts.pt += 3;
  if (/\b(soy hombre|fin de año|me gustaría)\b/i.test(raw)) counts.es += 3;
  if (/\b(i am|how can i|i need|tell me|what is|how does|explain how|write a|give me)\b/i.test(normalized)) counts.en += 3;
  if (/\b(qual e|me explique|o que e|como funciona|me diga)\b/i.test(normalized)) counts.pt += 3;
  if (/^(?:explain|describe|summarize|compare|analyze|write|tell|help)\b/i.test(normalized)) counts.en += 2;
  if (/^(?:pourquoi|comment|pouvez|expliquez)\b/i.test(normalized)) counts.fr += 2;
  if (/^(?:warum|kannst|erklare|erklaere)\b/i.test(normalized)) counts.de += 2;
  if (/^(?:perche|spiegami|descrivi)\b/i.test(normalized)) counts.it += 2;
  if (/^(?:quien|dime|cuentame)\b/i.test(normalized)) counts.es += 2;
  if (/^(?:hi|hello|hey|thanks|thank you)[!.? ]*$/i.test(raw.trim())) counts.en += 2;
  if (/^(?:oi|ola|obrigad[oa])[!.? ]*$/i.test(normalized.trim())) counts.pt += 2;
  if (/^(?:hola|gracias)[!.? ]*$/i.test(normalized.trim())) counts.es += 2;
  if (/^(?:bonjour|merci|salut)[!.? ]*$/i.test(normalized.trim())) counts.fr += 3;
  if (/^(?:hallo|danke|guten morgen)[!.? ]*$/i.test(normalized.trim())) counts.de += 3;
  if (/^(?:ciao|grazie|buongiorno)[!.? ]*$/i.test(normalized.trim())) counts.it += 3;
  if (/[ãõç]/i.test(raw)) counts.pt += 2;
  if (/\b(?:qué|cómo|estás|también|señor)\b/i.test(raw)) counts.es += 2;
  const sorted = Object.entries(counts).sort((a,b)=>b[1]-a[1]);
  if (sorted[0][1] < 2 || sorted[0][1] <= sorted[1][1]) return null;
  return {language: sorted[0][0], strength: sorted[0][1], wordCount: words.length};
}
export function scriptLanguageHint(text) {
  const input = String(text ?? '');
  if (/[\u3040-\u30ff]/u.test(input)) return 'ja';
  if (/[\uac00-\ud7af]/u.test(input)) return 'ko';
  if (/[\u0600-\u06ff]/u.test(input)) return 'ar';
  if (/[\u0400-\u04ff]/u.test(input)) return 'ru';
  if (/[\u4e00-\u9fff]/u.test(input)) return 'zh';
  if (/[\u0900-\u097f]/u.test(input)) return 'hi';
  return null;
}
export function detectedLanguage(value) {
  if (!value || value === 'und') return null;
  return value.toLowerCase().split('-')[0];
}

