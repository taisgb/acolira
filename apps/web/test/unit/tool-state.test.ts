import { expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { visibleToolSteps,toolMutationAnswers,remainingDraft } from "../../src/lib/tool-state";
import { applicableSteps, mutationAnswerPayload } from "../../../mobile/src/features/tools/model/tool-engine";
import type { ToolDefinition as MobileDefinition } from "../../../mobile/src/lib/types";
import type { ToolSession,ToolDefinition } from "../../src/lib/types";
const catalog=JSON.parse(readFileSync(new URL("../../../api/catalog/library-v03.json",import.meta.url),"utf8")) as ToolDefinition[];
function session(code:string,source:string|null=null):ToolSession {return {definition:catalog.find(x=>x.code===code)!,configuration:{},phase:"MAIN",sourceEmotionalRecordId:source,answers:[]} as unknown as ToolSession;}
it.each([null,"0199ac11-1000-7000-8000-000000000001"])("TCC-001 aligns web and mobile with origin %s",source=>{const s=session("TCC-001",source);const web=visibleToolSteps(s,{}).map(x=>x.key);const mobile=applicableSteps(s.definition as unknown as MobileDefinition,{},s.configuration,s.phase,source).map(x=>x.key);expect(web).toEqual(mobile);expect(web.includes("00A")).toBe(Boolean(source));for(const key of ["00B","00C","00D"])expect(web.includes(key)).toBe(!source);});
it("TCC-002 explicitly removes the hidden persisted 11A answer",()=>{const s=session("TCC-002");s.phase="REVIEW";s.answers=[{stepId:s.definition.steps.find(x=>x.key==="11A")!.id,key:"11A",value:"Motivo"}];const values={"10":"sim","11A":"Motivo"};expect(toolMutationAnswers(s,values)).toContainEqual({stepId:s.answers[0].stepId,value:null});expect(mutationAnswerPayload(s.definition as unknown as MobileDefinition,values,{},s.phase,s.answers)).toContainEqual({stepId:s.answers[0].stepId,value:null});});
it("keeps edits made after the request snapshot, including cleared fields",()=>{const snapshot={a:"before",b:"unchanged"};expect(remainingDraft({a:"after",b:"unchanged",c:undefined},snapshot)).toEqual({a:"after",c:undefined});});
