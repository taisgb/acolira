import { expect, it } from "vitest";
import { readBoundedBody } from "../../src/lib/request-body";
function streamed(chunks: string[], headers: Record<string,string> = {}) {
 return new Request("http://localhost", { method:"POST",headers,duplex:"half",body:new ReadableStream({start(c){for(const chunk of chunks)c.enqueue(new TextEncoder().encode(chunk));c.close();}})} as RequestInit);
}
it("accepts bounded chunks and counts UTF-8 bytes",async()=>{expect(new TextDecoder().decode(await readBoundedBody(streamed(["á","b"]),3))).toBe("áb");});
it.each([{}, {"content-length":"2"}, {"transfer-encoding":"chunked"}] as Record<string,string>[])("rejects oversize real bytes despite headers %o",async headers=>{await expect(readBoundedBody(streamed(["ab","cd"],headers),3)).rejects.toMatchObject({status:413});});
it("rejects announced oversize before reading",async()=>{await expect(readBoundedBody(streamed([],{"content-length":"9"}),3)).rejects.toMatchObject({status:413});});
it("bounds a stalled stream",async()=>{const request=new Request("http://localhost",{method:"POST",duplex:"half",body:new ReadableStream({start(){}})} as RequestInit);await expect(readBoundedBody(request,10,10)).rejects.toMatchObject({status:408});});
it("handles interrupted input",async()=>{const request=new Request("http://localhost",{method:"POST",duplex:"half",body:new ReadableStream({start(c){c.error(new Error("interrupted"));}})} as RequestInit);await expect(readBoundedBody(request,10)).rejects.toMatchObject({status:400});});
