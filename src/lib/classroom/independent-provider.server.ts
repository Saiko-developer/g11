/** Same server-only credentials for oral teaching and Chalk generation.
 * Report key names, not values; do not fall through to Lovable. */
export type IndependentTeachingProvider = "qwen"|"openrouter"|"kilo";
export function independentTeachingProvider(provider:IndependentTeachingProvider,purpose:"teaching"|"whiteboard",env:NodeJS.ProcessEnv=process.env){
  const value=(name:string)=>env[name]?.trim()||undefined;
  const keys=provider==="qwen"?["QWEN_API_KEY","DASHSCOPE_API_KEY"]:provider==="openrouter"?["OPENROUTER_API_KEY"]:["KILO_API_KEY"];
  const key=keys.map(value).find(Boolean);
  const prefix=provider.toUpperCase();
  const model=(purpose==="whiteboard"?value(prefix+"_WHITEBOARD_MODEL"):undefined)
    ||value(prefix+"_TEACHING_SCRIPT_MODEL")
    ||(provider==="qwen"?value("QWEN_MODEL")||"qwen-plus":provider==="openrouter"?"openrouter/free":"kilo-auto/free");
  const baseURL=provider==="qwen"?value("QWEN_BASE_URL")||"https://dashscope-intl.aliyuncs.com/compatible-mode/v1":provider==="openrouter"?"https://openrouter.ai/api/v1":"https://ai-gateway.kilo.ai/api/v1";
  const freeRouter=model==="openrouter/free"||/^[\w.-]+\/[\w.:-]+:free$/.test(model);
  const blocked=provider==="openrouter"?!freeRouter:provider==="kilo"?model!=="kilo-auto/free"&&(!freeRouter||model==="openrouter/free"):false;
  return {key,keys,model,baseURL,blocked};
}
