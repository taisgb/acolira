import {spawnSync} from 'node:child_process';
import {describe,expect,it} from 'vitest';
import {wav} from '../helpers/audio.js';
import {inspectWav} from '../../src/infrastructure/storage/audio.js';
import {ENCODER_TIMEOUT_MS,hasM4aSignature,loadAudioEncodingConfig,transcodeWavToM4a,assertAudioEncoderReady} from '../../src/infrastructure/storage/transcode.js';

const hasFfmpeg=spawnSync('ffmpeg',['-hide_banner','-version'],{timeout:5000,stdio:'ignore'}).status===0;
describe('AAC-LC audio encoding',()=>{
 it('defaults to unchanged WAV until the 0047 migration is approved and applied',()=>{
  expect(loadAudioEncodingConfig({}).outputFormat).toBe('wav');
  expect(loadAudioEncodingConfig({AUDIO_OUTPUT_FORMAT:'m4a'}).outputFormat).toBe('m4a');
  expect(()=>loadAudioEncodingConfig({AUDIO_OUTPUT_FORMAT:'mp3'})).toThrow();
 });
 it('rejects non-M4A signatures and reports a missing encoder without exposing audio',async()=>{
  expect(hasM4aSignature(Buffer.from('RIFF0000WAVE0000'))).toBe(false);
  await expect(assertAudioEncoderReady({outputFormat:'m4a',ffmpegPath:'acolira_ffmpeg_not_installed_123'})).rejects.toThrow('AUDIO_ENCODER_UNAVAILABLE');
  await expect(transcodeWavToM4a(wav(1),'acolira_ffmpeg_not_installed_123')).rejects.toMatchObject({code:'AUDIO_PROCESSING_UNAVAILABLE',statusCode:503});
 });
 it.skipIf(!hasFfmpeg)('produces real AAC/M4A much smaller than PCM WAV without changing input validation',async()=>{
  const original=wav(10);expect(inspectWav(original).duration).toBe(10);
  const encoded=await transcodeWavToM4a(original);
  expect(hasM4aSignature(encoded)).toBe(true);
  expect(encoded.length).toBeLessThan(original.length/3);
  expect(encoded.length).toBeGreaterThan(44);
 });
});

describe('DB-004: teto do encoder dentro da transacao',()=>{
 it('fica abaixo do idle_in_transaction_session_timeout do pool',async()=>{
  const {readFileSync}=await import('node:fs');
  const pool=readFileSync(new URL('../../src/infrastructure/database/pool.ts',import.meta.url),'utf8');
  const idle=Number(/idle_in_transaction_session_timeout:\s*(\d+)/.exec(pool)?.[1]);
  expect(idle).toBeGreaterThan(0);
  expect(ENCODER_TIMEOUT_MS).toBeLessThan(idle);
 });
});
