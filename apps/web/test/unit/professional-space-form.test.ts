import {expect,it} from "vitest";
import {spaceFormErrors,spaceSnapshot} from "../../src/lib/professional-space-form";
import {accentForTheme} from "../../src/lib/professional-space";
import type {ProfessionalSpace,AccentTheme} from "../../src/lib/types";
const base:ProfessionalSpace={spaceName:null,welcomeMessage:null,publicBio:null,guidance:null,registration:null,showCrp:false,showBio:false,active:false,siteUrl:null,schedulingUrl:null,whatsappUrl:null,instagramUrl:null,accentTheme:"SAGE",slug:null,hostname:null,enabled:true,logoAvailable:false};
it("logo metadata does not acknowledge unsaved edits",()=>{const withLogo={...base,logoAvailable:true};expect(spaceSnapshot(withLogo)).toBe(spaceSnapshot(base));expect(spaceSnapshot({...base,spaceName:"Rascunho"})).not.toBe(spaceSnapshot(base));});
it("uses the same normalization as the write contract",()=>{expect(spaceSnapshot({...base,spaceName:"  Espaço  "})).toBe(spaceSnapshot({...base,spaceName:"Espaço"}));expect(spaceSnapshot({...base,guidance:""})).toBe(spaceSnapshot(base));});
it.each(["javascript:alert(1)","http://example.test","not a URL"])("rejects unsafe URL %s",siteUrl=>expect(spaceFormErrors({...base,siteUrl}).siteUrl).toBeTruthy());
it("allows supported HTTPS contact links and checks bounds",()=>{expect(spaceFormErrors({...base,siteUrl:"https://example.test/path"})).toEqual({});expect(spaceFormErrors({...base,spaceName:"x",guidance:"x".repeat(501),slug:"ana--teste"})).toHaveProperty("slug");});
it.each<AccentTheme>(["SAGE","TEAL","BLUE","PLUM","TERRACOTTA","NEUTRAL"])("%s has accessible white-on-accent contrast",theme=>{const rgb=accentForTheme(theme).slice(1).match(/../g)!.map(v=>parseInt(v,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);const luminance=.2126*rgb[0]!+.7152*rgb[1]!+.0722*rgb[2]!;expect(1.05/(luminance+.05)).toBeGreaterThanOrEqual(4.5);});

it("tracks custom color edits and rejects malformed HEX",()=>{
 expect(spaceSnapshot({...base,accentHex:"#123456"})).not.toBe(spaceSnapshot(base));
 expect(spaceFormErrors({...base,accentHex:"#FFF"})).toHaveProperty("accentHex");
 expect(spaceFormErrors({...base,accentHex:"#aabbcc"})).toEqual({});
 expect(spaceSnapshot({...base,accentHex:""})).toBe(spaceSnapshot(base));
});
