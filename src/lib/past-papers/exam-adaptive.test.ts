import {describe,it,expect} from "vitest";
import {examPhase} from "./study-automation";
import {makePlan} from "./revision-plan";
describe("exam phases",()=>{it("uses foundation for no date or past exams",()=>{expect(examPhase("2026-12-10","")).toBe("foundation");expect(examPhase("2026-12-10","2026-12-09")).toBe("foundation");});it("adapts as exam approaches",()=>{expect(examPhase("2026-12-10","2026-12-30")).toBe("consolidation");expect(examPhase("2026-12-10","2026-12-15")).toBe("exam-review");expect(examPhase("2026-12-10","2026-12-11")).toBe("light-review");});it("keeps selected study duration",()=>expect(makePlan("2026-12-10",15,[],[],[],0,"light-review").minutes).toBe(15));});
