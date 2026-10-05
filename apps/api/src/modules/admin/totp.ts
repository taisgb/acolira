import { createHmac,randomBytes,timingSafeEqual } from 'node:crypto';
const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function encodeBase32(bytes:Buffer):string {
 let bits=0,value=0,result='';
 for(const byte of bytes){value=(value<<8)|byte;bits+=8;while(bits>=5){result+=alphabet[(value>>>(bits-5))&31];bits-=5;}}
 if(bits)result+=alphabet[(value<<(5-bits))&31];return result;
}
export function decodeBase32(secret:string):Buffer {
 if(!/^[A-Z2-7]{32,103}$/.test(secret))throw new Error('Invalid TOTP secret');
 let bits=0,value=0;const out:number[]=[];
 for(const char of secret){value=(value<<5)|alphabet.indexOf(char);bits+=5;if(bits>=8){out.push((value>>>(bits-8))&255);bits-=8;}}
 return Buffer.from(out);
}
export const newTotpSecret=()=>encodeBase32(randomBytes(20));
export function totp(secret:string,counter:number,digits:6|8=6):string {
 if(!Number.isSafeInteger(counter)||counter<0)throw new Error('Invalid TOTP counter');
 const key=decodeBase32(secret),message=Buffer.alloc(8);message.writeBigUInt64BE(BigInt(counter));
 try {const hash=createHmac('sha1',key).update(message).digest();const offset=hash[hash.length-1]!&15;return ((hash.readUInt32BE(offset)&0x7fffffff)%10**digits).toString().padStart(digits,'0');}
 finally{key.fill(0);}
}
export function verifyTotp(secret:string,code:string,now=Date.now()):number|null {
 if(!/^\d{6}$/.test(code))return null;
 const current=Math.floor(now/30000);let matched:number|null=null;
 for(const step of [-1,0,1]) {const counter=current+step;if(counter>=0&&timingSafeEqual(Buffer.from(totp(secret,counter)),Buffer.from(code)))matched=counter;}
 return matched;
}
