export class AIProvider {
  constructor({ id, label, languages = [], images = false } = {}) {
    if (!id || !label) throw new TypeError('Provedor precisa de id e label.');
    Object.assign(this, { id, label, images });
    this.languages = new Set(languages);
    this.defaultLanguage = languages[0] || 'en';
  }
  supportsLanguage(language) { return this.languages.has(language); }
  supportsImages() { return this.images; }
  isAvailable() { return false; }
  async availability() { throw new Error('availability() não implementado.'); }
  async createSession() { throw new Error('createSession() não implementado.'); }
  stream() { throw new Error('stream() não implementado.'); }
  destroySession(session) { session?.destroy?.(); }
  async numericParameters() { return null; }
  samplingOptions() { return {}; }
}
