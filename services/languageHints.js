const DIRECT_LANGUAGES = new Set(['en', 'es', 'ja', 'de', 'fr']);
const NAMES = { en: 'inglês', pt: 'português', es: 'espanhol', ja: 'japonês', de: 'alemão', fr: 'francês' };


const PT_MARKERS = new Set([
  'sou','homem','mano','virada','roupa','fim','ano','preciso','encontrar',
  'voce','voces','quero','nao','estou','obrigado','obrigada','minha','meu',
  'isso','aqui','falando','gostaria','tambem','poderia','explicar','ajudar',
  'calca','camisa','vestimenta','festa','reveillon','natal','entao','legal',
  'beleza','valeu','pra','cara','entender'
]);
const ES_MARKERS = new Set([
  'soy','hombre','hola','quiero','necesito','ropa','fiesta','puedes','gracias',
  'usted','estoy','buenas','pantalones','vestido','falda','encuentres','pero',
  'muchas','puedo','tienes','bueno','busco','navidad','celebracion'
]);
const EN_MARKERS = new Set([
  'how','what','why','when','where','can','you','your','please','hello','thanks',
  'want','need','better','engineer','am','the','looking','for','become','help'
]);
export function languageHint(text) {
  const raw = String(text || '').toLowerCase();
  const normalized = raw.normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  const words = normalized.match(/[a-z]+/g) || [];
  const counts = { pt: 0, es: 0, en: 0 };
  for(const word of words) {
    if (PT_MARKERS.has(word)) counts.pt++;
    if (ES_MARKERS.has(word)) counts.es++;
    if (EN_MARKERS.has(word)) counts.en++;
  }
  if (/\baño\b/i.test(raw)) counts.es += 3;
  if (/\b(sou homem|virada de ano|preciso encontrar|fim de ano)\b/i.test(normalized)) counts.pt += 3;
  if (/\b(soy hombre|fin de año|me gustaría)\b/i.test(raw)) counts.es += 3;
  if (/\b(i am|how can i|i need)\b/i.test(normalized)) counts.en += 3;
  if (/[ãõç]/i.test(raw)) counts.pt += 2;
  if (/\b(?:qué|cómo|estás|también|señor)\b/i.test(raw)) counts.es += 2;
  const sorted = Object.entries(counts).sort((a,b)=>b[1]-a[1]);
  if (sorted[0][1] < 2 || sorted[0][1] <= sorted[1][1]) return null;
  return {language: sorted[0][0], strength: sorted[0][1], wordCount: words.length};
}
export function detectedLanguage(value) {
  if (!value || value === 'und') return null;
  return value.toLowerCase().split('-')[0];
}

