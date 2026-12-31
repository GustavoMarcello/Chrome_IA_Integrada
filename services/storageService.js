/**
 * Cada conversa e projeto fica no IndexedDB da origem atual (localhost ou chrome-extension://).
 * Blobs de imagens são persistidos sem conversão para base64.
 */
import { normalizeSavedConversation, hasStaleGenerationState } from './conversationState.js';

export class StorageService {
  constructor() {
    this.dbPromise = null;
  }

  open() {
    if (this.dbPromise) return this.dbPromise;
    this.dbPromise = new Promise((resolve, reject) => {
      if (!globalThis.indexedDB) {
        reject(new Error('Este navegador não disponibiliza IndexedDB.'));
        return;
      }
      let blocked = false;
      const request = indexedDB.open('chrome-ia-integrada-local', 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains('conversations')) {
          const store = db.createObjectStore('conversations', { keyPath: 'id' });
          store.createIndex('byProject', 'projectId', { unique: false });
        }
        if (!db.objectStoreNames.contains('projects')) {
          db.createObjectStore('projects', { keyPath: 'id' });
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        // Uma abertura que já foi rejeitada não pode manter conexão oculta.
        if (blocked) {
          db.close();
          return;
        }
        db.onversionchange = () => {
          // Libera outras abas que precisam atualizar o esquema local.
          db.close();
          this.dbPromise = null;
        };
        resolve(db);
      };
      request.onerror = () => reject(request.error || new Error('Falha ao abrir histórico local.'));
      request.onblocked = () => {
        blocked = true;
        reject(new Error('Feche outras abas antigas deste aplicativo e tente novamente.'));
      };
    }).catch((error) => {
      this.dbPromise = null;
      throw error;
    });
    return this.dbPromise;
  }

  async getAll(storeName) {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const request = db.transaction(storeName, 'readonly').objectStore(storeName).getAll();
      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => reject(request.error);
    });
  }

  async put(storeName, value) {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(value);
      tx.oncomplete = () => resolve(value);
      tx.onerror = () => reject(tx.error || new Error('Não foi possível salvar no navegador.'));
      tx.onabort = () => reject(tx.error || new Error('Armazenamento local interrompido.'));
    });
  }

  async delete(storeName, id) {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).delete(id);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  }

  async getConversations() {
    const conversations = await this.getAll('conversations');
    // Dados antigos já salvos com "streaming: true" são recuperados como
    // mensagens estáticas. A migração não remove mensagens, fotos ou erros.
    const normalized = conversations.map(normalizeSavedConversation);
    const legacy = conversations.filter(hasStaleGenerationState);
    if (legacy.length) {
      // Persistência de uma única vez para corrigir conversas antigas.
      await Promise.all(legacy.map((chat) =>
        this.put('conversations', normalizeSavedConversation(chat))
      ));
    }
    return normalized;
  }
  getProjects() { return this.getAll('projects'); }
  saveConversation(data) {
    // O app pode estar gerando enquanto salva outra informação; preservamos
    // o estado visual em memória, mas nunca gravamos flag de spinner no banco.
    return this.put('conversations', normalizeSavedConversation(data));
  }
  saveProject(data) { return this.put('projects', data); }
  deleteConversation(id) { return this.delete('conversations', id); }
  deleteProject(id) { return this.delete('projects', id); }

  // Either all project conversations are removed, or none are.
  async deleteProjectCascade(projectId) {
    const db = await this.open();
    return new Promise((resolve,reject) => {
      const tx = db.transaction(['conversations','projects'],'readwrite');
      const conversations = tx.objectStore('conversations');
      const index = conversations.index('byProject');
      const request = index.openCursor(IDBKeyRange.only(projectId));
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) {
          tx.objectStore('projects').delete(projectId);
          return;
        }
        cursor.delete();
        cursor.continue();
      };
      request.onerror = () => tx.abort();
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error || new Error('Exclusão não concluída; histórico preservado.'));
      tx.onerror = () => reject(tx.error || new Error('Falha ao excluir projeto.'));
    });
  }

  async requestPersistence() {
    if (!globalThis.navigator?.storage?.persist) return false;
    return globalThis.navigator.storage.persist();
  }

  async exportBackup(conversations, projects) {
    const serializeMessage = async (message) => ({
      ...message,
      images: await Promise.all((message.images || []).map(async (image) => ({
        name: image.name,
        type: image.type,
        dataUrl: await this.blobAsDataUrl(image.blob)
      })))
    });
    const chats = await Promise.all(conversations.map(async (chat) => ({
      ...chat,
      messages: await Promise.all(chat.messages.map(serializeMessage))
    })));
    return JSON.stringify({
      format: 'chrome-ia-integrada-backup',
      version: 1,
      exportedAt: new Date().toISOString(),
      projects,
      conversations: chats
    }, null, 2);
  }

  blobAsDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }
}
