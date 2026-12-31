/**
 * Serializa operações que compartilham o mesmo estado WebGPU.
 * Uma falha não bloqueia as operações seguintes.
 */
export function createSerialTaskQueue() {
  let tail = Promise.resolve();
  return function enqueue(task) {
    if (typeof task !== 'function') return Promise.reject(new TypeError('Operação inválida.'));
    const current = tail.then(task);
    tail = current.catch(() => {});
    return current;
  };
}
