import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useAutosave } from '@/hooks/use-autosave';
const mocks=vi.hoisted(()=>({rpc:vi.fn(),maybeSingle:vi.fn()}));
vi.mock('@tanstack/react-router',()=>({useBlocker:vi.fn()}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{auth:{getUser:async()=>({data:{user:{id:'u'}}})},from:()=>({select:()=>({eq:()=>({eq:()=>({eq:()=>({maybeSingle:mocks.maybeSingle})})})})}),rpc:mocks.rpc}}));
describe('Private form progress',()=>{
 beforeEach(()=>{mocks.rpc.mockReset().mockResolvedValue({error:null});mocks.maybeSingle.mockResolvedValue({data:null});});
 it('clears progress after a save and stops a pending autosave recreating it',async()=>{
  const {result,rerender}=renderHook(({value})=>useAutosave('invoice:org:entity:new',value,true),{initialProps:{value:{name:''}}});
  await waitFor(()=>expect(mocks.maybeSingle).toHaveBeenCalled());
  act(()=>rerender({value:{name:'Filled invoice'}}));
  expect(result.current.dirty).toBe(true);
  act(()=>result.current.clear({name:'Filled invoice'}));
  expect(mocks.rpc).toHaveBeenCalledWith('save_books_form_progress',{p_org:'org',p_key:'invoice:org:entity:new',p_payload:null});
 });
 it('restores only progress returned for the current signed-in member',async()=>{
  mocks.maybeSingle.mockResolvedValue({data:{payload:{name:'Unfinished invoice'}}});
  const {result}=renderHook(()=>useAutosave('invoice:org:entity:new',{name:''},true));
  await waitFor(()=>expect(result.current.restored).toEqual({name:'Unfinished invoice'}));
 });
});
