export function createSerialQueue() {
  let chain = Promise.resolve();
  return (fn) => {
    const run = chain.then(fn);
    chain = run.catch(() => void 0);
    return run;
  };
}
