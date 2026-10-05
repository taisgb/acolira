/** One task at a time per process. Durable ownership belongs to the DB lease. */
export function startPollingWorker(run:()=>Promise<void>,intervalMs:number,onFailure:()=>void) {
  let stopped=false,timer:ReturnType<typeof setTimeout>|undefined,running=Promise.resolve();
  const tick=()=>{
    running=(async()=>{try{await run();}catch{onFailure();}finally{if(!stopped)timer=setTimeout(tick,intervalMs).unref();}})();
  };
  timer=setTimeout(tick,intervalMs).unref();
  return async()=>{stopped=true;if(timer)clearTimeout(timer);await running;};
}
