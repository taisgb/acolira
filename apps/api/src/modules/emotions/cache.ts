import { createHash } from 'node:crypto';
/** Canonical response order is defined by SQL. No user data or credentials in the validator. */
export function catalogEtag(catalog:unknown){return `W/"${createHash('sha256').update(JSON.stringify(catalog)).digest('hex')}"`;}
export function matchesEtag(header:string|string[]|undefined,etag:string){
 if(typeof header!=='string')return false;
 const weak=(value:string)=>value.trim().replace(/^W\//,'');
 return header.split(',').some(value=>value.trim()==='*'||weak(value)===weak(etag));
}
