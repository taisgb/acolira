import { describe, expect, it } from 'vitest';
import { permittedPath, publicPath } from '../../src/lib/gateway';

describe('patient psychoeducation gateway',()=>{
 it('allows the exact catalog and explanations endpoints',()=>{
  expect(permittedPath('/emotions')).toBe(true);
  expect(permittedPath('/emotions/history')).toBe(true);
  expect(publicPath('/emotions/history')).toBe(false);
  expect(permittedPath('/emotions/history/extra')).toBe(false);
  expect(permittedPath('/emotions/psychoeducation')).toBe(true);
 });
 it('keeps explanations authenticated and rejects unlisted subroutes',()=>{
  expect(publicPath('/emotions/psychoeducation')).toBe(false);
  for(const path of ['/emotions/private','/emotions/psychoeducation/extra','/emotions/psychoeducation-preview','/emotions/../me','/emotions%2fpsychoeducation'])
   expect(permittedPath(path)).toBe(false);
 });
});

