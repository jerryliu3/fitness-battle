import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { freshState, reduceCompete, readAccountEffort, startAccountEffort, type Activity, type CompeteState } from "@fitness-battle/shared";
const mock=vi.hoisted(()=>({state:null as CompeteState|null,account:"one",navigate:vi.fn()}));
vi.mock("react-native",()=>({useColorScheme: () => "light",
 useWindowDimensions:()=>({width:390,height:844,fontScale:1}),
 Modal:"Modal",Pressable:"Pressable",ScrollView:"ScrollView",Text:"Text",View:"View",Image:"Image",StyleSheet:{create:(value:unknown)=>value},
 Animated:{View:"AnimatedView",Value:class{constructor(public value:number){}setValue(value:number){this.value=value;}interpolate(){return 0;}},timing:()=>({start(){},stop(){}})},
}));
vi.mock("../ui/chart-scrubber",()=>({ChartScrubber:({children}:{children:unknown})=>children}));
vi.mock("react-native-reanimated",()=>({default:{View:"AnimatedView",Text:"AnimatedText"},useAnimatedStyle:()=>({}),interpolateColor:(_v:number,_i:number[],o:string[])=>o[0]}));
vi.mock("react-native-svg",()=>({default:"Svg",G:"G",Path:"Path",Text:"SvgText",Circle:"Circle",Line:"Line",Rect:"Rect",Defs:"Defs",ClipPath:"ClipPath",LinearGradient:"LinearGradient",Stop:"Stop"}));
vi.mock("expo-router",()=>({useRouter:()=>({navigate:mock.navigate})}));
vi.mock("../lib/compete-store",()=>({useCompeteStore:()=>({state:mock.state,accountKey:mock.account,canWrite:true,saveError:null})}));
vi.mock("../ui/focus",()=>((()=>{const mock={FocusButton:"FocusButton",FocusDisclosure:"Disclosure",FocusSegments:({label,options,value,onChange}:{label:string;options:readonly{value:string;label:string;accessibilityLabel?:string}[];value:string;onChange:(v:string)=>void})=>createElement("View",{accessibilityRole:"tablist",accessibilityLabel:label},options.map(o=>createElement("Pressable",{key:o.value,accessibilityRole:"tab",accessibilityLabel:o.accessibilityLabel??o.label,accessibilityState:{selected:value===o.value},onPress:()=>onChange(o.value)},o.label))),FocusSheet:"FocusSheet",f:{chip:{},chipActive:{},row:{}}};return {...mock,useFocusStyles:()=>("f" in mock ? mock.f : {})};})()));
vi.mock("../ui/mascot/animated-ember",()=>({AnimatedEmber:"Ember"}));
vi.mock("../ui/use-reduced-motion",()=>({useReducedMotion:()=>true}));
vi.mock("../ui/field-course",()=>({drawFieldNode:()=>null}));
vi.mock("../ui/activity-icon",()=>({ActivityIcon:"ActivityIcon"}));
vi.mock("../ui/activity-route",()=>({ActivityRoute:()=>null}));
vi.mock("../lib/haptics",()=>({playCue:vi.fn()}));
vi.mock("../ui/anchored-menu",()=>({
  AnchoredMenu:({open,children}:{open:boolean;children:unknown})=>open?createElement("View",{testID:"boost-popup"},children as never):null,
  useAnchoredMenu:()=>{const [open,setOpen]=require("react").useState(false);return{open,close:()=>setOpen(false),toggle:()=>setOpen((v:boolean)=>!v),anchorRef:{current:null},menuLayout:{x:0,y:0,width:180}};},
}));
vi.mock("../lib/env", () => ({ mobileEnv: { previewEffortBoost: false } }));
import { EffortRail } from "./effort-rail";
import { SessionStage } from "./session-stage";
import { TrainingAtlas } from "./training-atlas";
import { BenchmarkChart } from "../ui/benchmark-chart";
import { ChartScrubber } from "../ui/chart-scrubber";
import { CrewRelay } from "./crew-relay";
let renderer:ReactTestRenderer;
const text=()=>renderer.root.findAllByType("Text" as never).map(n=>n.children.filter(c=>typeof c==="string").join("")).join(" ");
const now=new Date("2026-10-21T12:00:00Z");
const recorded=(id:string,movingSec:number,sport:Activity["sport"]="running"):Activity=>({id,movingSec,sport,startedAt:now.toISOString(),distanceM:5000,avgHr:null,verified:true,source:"strava",provenance:"recorded",disposition:"counted"});
beforeEach(()=>{vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT",true);vi.useFakeTimers();vi.setSystemTime(now);mock.account="one";mock.state=reduceCompete(freshState(now),{type:"opt-in",sport:"running",now:"2026-10-21T09:00:00Z"});});
afterEach(async()=>{if(renderer)await act(async()=>renderer.unmount());vi.useRealTimers();vi.unstubAllGlobals();vi.clearAllMocks();});
describe("native earned progress flows",()=>{
 it("shows score changes once after hydration, keeps reduced motion still and resets across accounts",async()=>{
  await act(async()=>{renderer=create(createElement(EffortRail));});
  expect(JSON.stringify(renderer.toJSON())).not.toContain("✦");
  mock.state={...mock.state!,activities:[recorded("new-run",1800)]};
  const gain=readAccountEffort(mock.state,"running",now)!.liveScore;
  await act(async()=>renderer.update(createElement(EffortRail)));
  expect(text()).toContain(`+${gain}`);expect(JSON.stringify(renderer.toJSON())).not.toContain("✦");
  mock.account="two";await act(async()=>renderer.update(createElement(EffortRail)));expect(renderer.root.findAllByType("Text" as never).some(n=>n.children.join("")===`+${gain}`)).toBe(false);
  await act(async()=>renderer.root.findByType("Pressable" as never).props.onPress());expect(mock.navigate).toHaveBeenCalledWith("/you?view=effort");
 });
 it("keeps the compact multiplier pill independently clickable from the Progress tap target",async()=>{
  mock.state=startAccountEffort(mock.state!,{multiplier:3,startsAt:"2026-10-21T09:00:00Z",boostEndsAt:"2026-11-18T00:00:00Z"});
  await act(async()=>{renderer=create(createElement(EffortRail,{compact:true}));});
  const boostBtn=renderer.root.findAllByType("Pressable" as never).find(n=>n.props.accessibilityLabel==="3× Effort Boost")!;
  await act(async()=>boostBtn.props.onPress());
  expect(mock.navigate).not.toHaveBeenCalled();
  expect(boostBtn.findByType("Text" as never).children.join("")).toBe("3x boost");
  const popup = renderer.root.findByProps({ testID: "boost-popup" });
  expect(popup.findByType("Text" as never).children.join("")).toBe("28 days left");
 });
 it("lets a multi-session day select a session and requires confirmation before removal",async()=>{
  const remove=vi.fn();await act(async()=>{renderer=create(createElement(SessionStage,{state:mock.state!,activities:[recorded("run",3600),recorded("strength",1800,"strength")],onRemove:remove}));});
  expect(text()).toContain("1.5 hr total");expect(text()).toContain("2 recorded sessions");
  await act(async()=>renderer.root.findAllByType("Pressable" as never)[0]!.props.onPress());
  const removal=renderer.root.findAllByType("Pressable" as never).find(n=>n.props.accessibilityLabel==="Delete session")!;
  await act(async()=>removal.props.onPress());expect(remove).not.toHaveBeenCalled();
  const confirmBtn=renderer.root.findAllByType("Pressable" as never).filter(n=>n.props.accessibilityLabel==="Delete session").at(-1)!;
  await act(async()=>confirmBtn.props.onPress());expect(remove).toHaveBeenCalledWith("run");
 });
 it("keeps an unrecorded suggestion separate from completion",async()=>{
  await act(async()=>{renderer=create(createElement(SessionStage,{state:mock.state!,activities:[],suggestion:{title:"Easy movement",minutes:30,detail:"Keep it comfortable."},onRemove:vi.fn()}));});
  const json=JSON.stringify(renderer.toJSON());expect(json).toContain("Suggested time");expect(json).toContain('"30"');expect(json).not.toContain("recorded session");
 });
 it("shows session history and compact comparisons when enough history exists",async()=>{
  const current=recorded("today",2400);
  const prior=[1,2,3].map((day,index)=>({...recorded(`prior-${day}`,1800+index*300),startedAt:new Date(now.getTime()-day*86400000).toISOString()}));
  const state={...mock.state!,activities:[current,...prior]};
  await act(async()=>{renderer=create(createElement(SessionStage,{state,activities:[current],onRemove:vi.fn()}));});
  expect(text()).toContain("Compared with your usual");expect(text()).toContain("Recent trajectory");
  expect(renderer.root.findAllByType("Ember" as never)).toHaveLength(0);
 });
 it("switches the chart between week, month and year without manufacturing future sessions",async()=>{
  const state={...mock.state!,activities:[recorded("today",3600)]};
  await act(async()=>{renderer=create(createElement(TrainingAtlas,{state,createdAt:"2026-01-01T05:00:00Z"}));});
  const range=(label:string)=>renderer.root.findAllByType("Pressable" as never).find(n=>n.props.accessibilityLabel===label)!;
  await act(async()=>range("One year").props.onPress());
  const months=renderer.root.findByType(BenchmarkChart).props.buckets;
  expect(months).toHaveLength(12);
  expect(Date.parse(months[10]!.start)).toBeGreaterThan(now.getTime());
  const inspectable=renderer.root.findByType(ChartScrubber).props.points;
  expect(inspectable).toHaveLength(10);
  expect(inspectable.every((point:{id:string})=>Date.parse(point.id)<=now.getTime())).toBe(true);
  await act(async()=>range("One week").props.onPress());
  expect(renderer.root.findByType(BenchmarkChart).props.buckets).toHaveLength(7);
 });
 it("links member cards to the dimensional relay and hides zero-distance contributors",async()=>{
  await act(async()=>{renderer=create(createElement(CrewRelay,{members:[{user_id:"a",display_name:"Maya"},{user_id:"b",display_name:"Leo"}],entries:[{user_id:"a",distance_m:5000,moving_sec:1200,session_count:1}],sport:"running",format:"volume",previousDistanceM:10000,targetSessions:3}));});
  expect(renderer.root.findAllByType("Pressable" as never).some(n=>n.props.accessibilityLabel?.startsWith("Leo,"))).toBe(false);
  const peer=renderer.root.findAllByType("Pressable" as never).find(n=>n.props.accessibilityLabel?.startsWith("Maya,"))!;
  await act(async()=>peer.props.onPress());expect(peer.props.accessibilityState.selected).toBe(true);expect(JSON.stringify(renderer.toJSON())).toContain("Last week’s distance");
 });});
