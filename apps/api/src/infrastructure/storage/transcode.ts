import {spawn} from 'node:child_process';
import {mkdtemp,readFile,rm,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {z} from 'zod';
import {AppError} from '../../shared/errors.js';

/** The old WAV path remains the default until the additive database migration is applied. */
export type AudioEncodingConfig={outputFormat:'wav'|'m4a';ffmpegPath:string};
export function loadAudioEncodingConfig(env:NodeJS.ProcessEnv=process.env):AudioEncodingConfig {
 const value=z.object({
  AUDIO_OUTPUT_FORMAT:z.enum(['wav','m4a']).default('wav'),
  AUDIO_FFMPEG_PATH:z.string().min(1).max(512).default('ffmpeg')
 }).parse(env);
 return {outputFormat:value.AUDIO_OUTPUT_FORMAT,ffmpegPath:value.AUDIO_FFMPEG_PATH};
}

async function runEncoder(binary:string,args:string[],bytes?:Buffer,timeoutMs=15000):Promise<boolean> {
 return new Promise(resolve=>{
  let finished=false,timedOut=false;
  const child=spawn(binary,args,{stdio:[bytes?'pipe':'ignore','ignore','ignore'],windowsHide:true,shell:false});
  const timer=setTimeout(()=>{timedOut=true;child.kill('SIGKILL');},timeoutMs);
  const done=(success:boolean)=>{if(finished)return;finished=true;clearTimeout(timer);resolve(success);};
  child.once('error',()=>done(false));
  child.once('close',code=>done(!timedOut && code===0));
  if(bytes && child.stdin){
   // FFmpeg may exit before reading; the resulting EPIPE must not crash the API.
   child.stdin.on('error',()=>{});
   child.stdin.end(bytes);
  }
 });
}

/** Fail closed on startup when AAC is enabled but the host does not have FFmpeg. */
export async function assertAudioEncoderReady(config:AudioEncodingConfig):Promise<void> {
 if(config.outputFormat==='m4a' && !await runEncoder(config.ffmpegPath,['-hide_banner','-version'],undefined,5000)) {
  throw new Error('AUDIO_ENCODER_UNAVAILABLE');
 }
}

/** A small ISO BMFF/M4A signature check; decoder itself is FFmpeg or the OS media stack. */
export function hasM4aSignature(bytes:Uint8Array):boolean {
 if(bytes.length<16 || bytes[0]!==0 || bytes[1]!==0 || bytes[2]!==0 || bytes[3]!<16)return false;
 return String.fromCharCode(...bytes.subarray(4,8))==='ftyp';
}

/**
 * Validated PCM WAV -> processed AAC-LC 64 kbps, mono, 24 kHz, M4A.
 * Keep the output sample rate unchanged: the Mobile currently captures at 16 kHz;
 * upsampling the output does not recover frequencies absent from the source.
 * Processing: gentle rumble filtering, light compression and EBU R128 loudness normalization.
 * This is a starting profile to validate on real Android recordings, not a guarantee
 * of identical loudness for every voice/environment.
 *
 * Source is supplied on stdin, and only the encoded output uses a temporary private directory.
 * Never log FFmpeg stdout/stderr or the audio bytes (clinical content).
 */
const VOICE_FILTERS = [
 'highpass=f=80',
 'acompressor=threshold=0.125:ratio=2:attack=10:release=150',
 'loudnorm=I=-19:TP=-2:LRA=7',
].join(',');

/**
 * DB-004: a codificacao ocorre dentro da transacao do upload, e o pool encerra sessoes ociosas em transacao
 * apos 10 s (idle_in_transaction_session_timeout). O teto do encoder fica abaixo disso para falhar de forma
 * limpa (503 AUDIO_PROCESSING_UNAVAILABLE, nada gravado) em vez de perder a conexao no meio da operacao.
 * Medicao (WAV maximo de 5 MiB, 2 vCPU): ~4,2 s isolado e ~4,4 s com 2 conversoes simultaneas.
 */
export const ENCODER_TIMEOUT_MS=8000;
let activeConversions=0;
const MAX_CONCURRENT_CONVERSIONS=2;
export async function transcodeWavToM4a(wav:Buffer,ffmpegPath='ffmpeg'):Promise<Buffer> {
 if(activeConversions>=MAX_CONCURRENT_CONVERSIONS)throw new AppError('AUDIO_PROCESSING_UNAVAILABLE',503);
 activeConversions++;
 try {return await convert(wav,ffmpegPath);} finally {activeConversions--;}
}
async function convert(wav:Buffer,ffmpegPath:string):Promise<Buffer> {
 let directory:string;
 try {directory=await mkdtemp(join(tmpdir(),'acolira-audio-'));}
 catch {throw new AppError('AUDIO_PROCESSING_UNAVAILABLE',503);}
 try {
  const output=join(directory,'encoded.m4a');
  const ok=await runEncoder(ffmpegPath,[
   '-hide_banner','-loglevel','error','-nostdin','-y',
   '-f','wav','-i','pipe:0','-map','0:a:0','-vn','-sn','-dn',
   '-map_metadata','-1','-af',VOICE_FILTERS,
   '-ac','1','-ar','24000',
   '-c:a','aac','-profile:a','aac_low','-b:a','64k',
   '-movflags','+faststart','-f','ipod',output
  ],wav,ENCODER_TIMEOUT_MS);
  if(!ok)throw new AppError('AUDIO_PROCESSING_UNAVAILABLE',503);
  const size=(await stat(output)).size;
  // AAC 64 kbps for <= 60 seconds remains below 1 MiB. Fail closed on anomalous output.
  if(size<44 || size>1048576)throw new AppError('AUDIO_PROCESSING_UNAVAILABLE',503);
  const encoded=await readFile(output);
  if(!hasM4aSignature(encoded))throw new AppError('AUDIO_PROCESSING_UNAVAILABLE',503);
  return encoded;
 } catch {
  throw new AppError('AUDIO_PROCESSING_UNAVAILABLE',503);
 } finally {
  await rm(directory,{recursive:true,force:true}).catch(()=>{});
 }
}
