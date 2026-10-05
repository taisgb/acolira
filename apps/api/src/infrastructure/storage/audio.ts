import { AppError } from '../../shared/errors.js';
// Accept uncompressed PCM WAV only. Compute duration from validated samples, never client metadata.
export function inspectWav(buffer:Buffer):{duration:number;size:number} {
 const invalid=()=>new AppError('INVALID_AUDIO',400);
 if(buffer.length<44 || buffer.length>12582912 || buffer.toString('ascii',0,4)!=='RIFF' || buffer.toString('ascii',8,12)!=='WAVE' || buffer.readUInt32LE(4)!==buffer.length-8)throw invalid();
 let offset=12,format=false,data=false,block=0,rate=0,samples=0,chunks=0;
 while(offset<buffer.length) {
  if(++chunks>128 || offset+8>buffer.length)throw invalid();
  const name=buffer.toString('ascii',offset,offset+4),size=buffer.readUInt32LE(offset+4);offset+=8;
  if(size>buffer.length-offset)throw invalid();
  if(name==='fmt ') {
   if(format || size!==16)throw invalid();format=true;
   const channels=buffer.readUInt16LE(offset+2);rate=buffer.readUInt32LE(offset+4);block=buffer.readUInt16LE(offset+12);
   if(buffer.readUInt16LE(offset)!==1 || ![1,2].includes(channels) || ![8000,16000,22050,24000,44100,48000].includes(rate) || buffer.readUInt16LE(offset+14)!==16 || block!==channels*2 || buffer.readUInt32LE(offset+8)!==rate*block)throw invalid();
  } else if(name==='data') {if(data || !format || size===0 || size%block!==0)throw invalid();data=true;samples=size/block;}
  else throw invalid(); // Strip metadata and alternate/chained streams before uploading from clients.
  offset+=size+(size%2);
 }
 if(!format || !data || offset!==buffer.length)throw invalid();
 const duration=samples/rate;if(duration>60)throw new AppError('AUDIO_TOO_LONG',400);
 return {duration,size:buffer.length};
}
