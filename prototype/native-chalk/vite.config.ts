import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";
export default defineConfig({
 root:fileURLToPath(new URL("../..",import.meta.url)),
 resolve:{alias:{"@":fileURLToPath(new URL("../../src",import.meta.url))}},
 build:{outDir:".native-chalk-build",emptyOutDir:true,rollupOptions:{input:fileURLToPath(new URL("index.html",import.meta.url))}},
 server:{host:"127.0.0.1",port:5187,strictPort:true,fs:{strict:true}},
 plugins:[{name:"native-chalk-local-only",configureServer(server){
  server.middlewares.use("/api/native-chalk",(req,res)=>{req.url="/api/native-chalk"+req.url;void server.ssrLoadModule("/prototype/native-chalk/server.ts").then(m=>m.handle(req,res)).catch(()=>{res.statusCode=500;res.end("Pilot module failed to load")})})
 }}]
});
