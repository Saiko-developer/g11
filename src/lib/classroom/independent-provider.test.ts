import {expect,it} from "vitest";
import {independentTeachingProvider} from "./independent-provider.server";
it("shares the same Qwen credential aliases and endpoint for teaching and chalk, while respecting model overrides",()=>{
 const env={DASHSCOPE_API_KEY:" secret ",QWEN_BASE_URL:"https://example.test/v1",QWEN_TEACHING_SCRIPT_MODEL:"qwen/test",QWEN_WHITEBOARD_MODEL:"qwen/board"};
 const oral=independentTeachingProvider("qwen","teaching",env),chalk=independentTeachingProvider("qwen","whiteboard",env);
 expect(oral).toMatchObject({key:"secret",model:"qwen/test",baseURL:chalk.baseURL});
 expect(chalk).toMatchObject({key:"secret",model:"qwen/board"});
 expect(independentTeachingProvider("qwen","whiteboard",{}).keys).toEqual(["QWEN_API_KEY","DASHSCOPE_API_KEY"]);
});
it("rejects non-free router routes",()=>{
 expect(independentTeachingProvider("openrouter","whiteboard",{OPENROUTER_WHITEBOARD_MODEL:"provider/paid"}).blocked).toBe(true);
 expect(independentTeachingProvider("kilo","whiteboard",{KILO_WHITEBOARD_MODEL:"openrouter/free"}).blocked).toBe(true);
 expect(independentTeachingProvider("kilo","teaching",{}).blocked).toBe(false);
});
