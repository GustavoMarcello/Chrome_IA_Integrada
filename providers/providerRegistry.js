import { ChromePromptProvider } from './ChromePromptProvider.js';
const factories = new Map([['chrome-prompt', () => new ChromePromptProvider()]]);
export function registerProvider(id,factory) {
  if (!/^[a-z][a-z0-9-]*$/.test(id) || typeof factory !== 'function') {
    throw new TypeError('ID ou factory do provedor inválidos.');
  }
  if (factories.has(id)) throw new Error('Provedor já registrado: ' + id);
  factories.set(id,factory);
}
export function createProvider(id='chrome-prompt') {
  const factory = factories.get(id);
  if (!factory) throw new Error('Provedor não registrado: ' + id);
  const provider = factory();
  if (provider.id !== id || typeof provider.createSession !== 'function' ||
      typeof provider.stream !== 'function' || typeof provider.availability !== 'function') {
    throw new TypeError('Contrato de provedor inválido: ' + id);
  }
  return provider;
}
export const listProviders = () => [...factories.keys()];
