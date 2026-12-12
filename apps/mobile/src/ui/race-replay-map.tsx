import {useLayoutEffect,useMemo,useRef,useState,type ComponentRef,type ReactNode} from "react";
import {Pressable,StyleSheet,View} from "react-native";
import Mapbox,{MapView,Camera,StyleImport,ShapeSource,LineLayer,CircleLayer,MarkerView} from "@rnmapbox/maps";
import {replayCourseBearing,type ReplayCourse,type replayFeatures} from "@fitness-battle/shared";
import {useAppTheme} from "../appearance";
import {mobileEnv} from "../lib/env";
import {AppText} from "./section";
import {MapAttribution} from "./map-attribution";
Mapbox.setAccessToken(mobileEnv.mapboxAccessToken);
type RunnerFeature = ReturnType<typeof replayFeatures>["features"][number];
export type ReplayMapMotion = {
  running: boolean;
  readTime(): number;
  sample(id: number, time: number): RunnerFeature | undefined;
};

function ReplayCameraAndPins({ camera, course, features, bounds, focused, tracked, followId, tilted, ready, gesturing, motion, onSelect, colors }: {
  camera: { current: ComponentRef<typeof Camera> | null };
  course: ReplayCourse;
  features: ReturnType<typeof replayFeatures>;
  bounds: { sw: number[]; ne: number[]; paddingTop: number; paddingBottom: number; paddingLeft: number; paddingRight: number };
  focused: number | null;
  tracked: number[];
  followId: number | null;
  tilted: boolean;
  ready: boolean;
  gesturing: boolean;
  motion?: ReplayMapMotion;
  onSelect(id: number): void;
  colors: ReturnType<typeof useAppTheme>["colors"];
}) {
  const [frame, setFrame] = useState<{ motion: ReplayMapMotion; time: number } | null>(null);
  const lastFollow = useRef<number | null>(null);
  const framedBounds = useRef<typeof bounds | null>(null);
  const ids = useMemo(() => [...new Set([...tracked, ...(focused === null ? [] : [focused])])], [focused, tracked]);
  useLayoutEffect(() => {
    if (!motion?.running || !ready || !ids.length) return;
    let raf = 0;
    let previous = -1;
    const tick = () => {
      const time = motion.readTime();
      if (time !== previous) { previous = time; setFrame({ motion, time }); }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [motion, ready, ids]);
  const time = frame?.motion === motion ? frame?.time : undefined;
  const sample = (id: number) => motion && time !== undefined ? motion.sample(id, time) : features.features.find(feature => feature.id === id);
  const target = followId === null ? undefined : sample(followId);
  const longitude = target?.geometry.coordinates[0];
  const latitude = target?.geometry.coordinates[1];
  const heading = tilted && target ? replayCourseBearing(course, target.properties.distanceM) : 0;
  useLayoutEffect(() => {
    if (!ready || gesturing) return;
    if (followId !== null && longitude !== undefined && latitude !== undefined) {
      camera.current?.setCamera({
        centerCoordinate: [longitude, latitude], heading, pitch: tilted ? 55 : 0,
        ...(lastFollow.current !== followId ? { zoomLevel: 14 } : {}),
        animationMode: "none", animationDuration: 0,
      });
      lastFollow.current = followId;
      framedBounds.current = null;
    } else if (framedBounds.current !== bounds) {
      camera.current?.setCamera({ bounds, heading: 0, pitch: 0, animationMode: "none", animationDuration: 0 });
      lastFollow.current = null;
      framedBounds.current = bounds;
    }
  }, [ready, gesturing, followId, longitude, latitude, heading, tilted, bounds, camera]);
  return motion ? ids.map(id => {
    const feature = sample(id);
    if (!feature) return null;
    const color = id === focused ? "#FFB800" : [colors.actionPrimary, "#4ed1fc", "#fc8d66", "#dba9ff"][tracked.indexOf(id)] ?? colors.actionPrimary;
    return <MarkerView key={id} coordinate={feature.geometry.coordinates} anchor={{ x: 0.5, y: 0.5 }} allowOverlap allowZElevate={false}>
      <Pressable accessibilityRole="button" accessibilityLabel="Focus runner" hitSlop={14} onPress={() => onSelect(id)}
        style={{ width: id === focused ? 17 : 12, height: id === focused ? 17 : 12, borderRadius: 12, borderWidth: 2, borderColor: "#fff", backgroundColor: color }} />
    </MarkerView>;
  }) : null;
}

export function ReplayMap({course,features,focused,tracked,followId,tilted,overlayTop,overlayBottom,profileId,profile,motion,onSelect,onError}:{course:ReplayCourse;features:ReturnType<typeof replayFeatures>;focused:number|null;tracked:number[];followId:number|null;tilted:boolean;overlayTop:number;overlayBottom:number;profileId:number|null;profile:ReactNode;motion?:ReplayMapMotion;onSelect:(id:number)=>void;onError:()=>void}) {
  const {mode,colors}=useAppTheme();
  const [gesturing,setGesturing]=useState(false);
  const [layoutSize,setLayoutSize]=useState<{w:number;h:number}|null>(null);
  const [failed,setFailed]=useState(false),[ready,setReady]=useState(false);
  const camera=useRef<ComponentRef<typeof Camera>>(null);
  const profileCoordinate=features.features.find(feature=>feature.id===profileId)?.geometry.coordinates;
  const route=useMemo(()=>({type:"Feature" as const,properties:{},geometry:{type:"LineString" as const,coordinates:course.points.map(p=>[p[0],p[1]])}}),[course]);
  const bounds=useMemo(()=>{
    const sw=[180,85],ne=[-180,-85];for(const p of course.points){sw[0]=Math.min(sw[0],p[0]);sw[1]=Math.min(sw[1],p[1]);ne[0]=Math.max(ne[0],p[0]);ne[1]=Math.max(ne[1],p[1]);}return {sw,ne,paddingTop:overlayTop+24,paddingBottom:overlayBottom+24,paddingLeft:40,paddingRight:40};
  },[course,overlayTop,overlayBottom]);
  if(!mobileEnv.mapboxAccessToken) return <View style={[StyleSheet.absoluteFill,{alignItems:"center",justifyContent:"center",padding:24,backgroundColor:colors.paper}]}><AppText role="caption" secondary>Map access is not configured.</AppText></View>;
  return <View style={StyleSheet.absoluteFill} onLayout={e=>{const {width,height}=e.nativeEvent.layout;if(width>0 && height>0) setLayoutSize({w:width,h:height});}}>{layoutSize ? <MapView style={{width:layoutSize.w,height:layoutSize.h}} zoomEnabled scrollEnabled
    onCameraChanged={event=>{if(event.gestures?.isGestureActive) setGesturing(true);}}
    onMapIdle={()=>{setGesturing(false);}}
    onDidFinishLoadingMap={()=>setReady(true)}
    onDidFinishLoadingStyle={()=>setReady(true)} styleURL="mapbox://styles/mapbox/standard" attributionEnabled={false} logoEnabled logoPosition={{left:12,bottom:overlayBottom+8}} onMapLoadingError={()=>{setFailed(true);onError();}}>
    <Camera ref={camera} defaultSettings={{bounds,animationDuration:0}} />
    <ReplayCameraAndPins camera={camera} course={course} features={features} bounds={bounds}
      followId={followId} focused={focused} tracked={tracked} ready={ready} gesturing={gesturing}
      tilted={tilted} motion={motion} onSelect={onSelect} colors={colors} />
    <StyleImport id="basemap" existing config={{lightPreset:mode==="dark" ? "night" : "day"}} />
    <ShapeSource id="race-course" shape={route}><LineLayer id="race-course-outline" slot="top" style={{lineColor:mode==="dark" ? colors.textOnAction : colors.white,lineWidth:6,lineEmissiveStrength:1}} /><LineLayer id="race-course-line" slot="top" style={{lineColor:mode==="dark" ? colors.actionPrimary : colors.textOnAction,lineWidth:3,lineEmissiveStrength:1}} /></ShapeSource>
    <ShapeSource id="race-runners" shape={features} hitbox={{width:44,height:44}} onPress={event=>{const id=Number(event.features[0]?.properties?.id);if(Number.isSafeInteger(id)) onSelect(id);}}><CircleLayer id="race-runner-points" slot="top" filter={motion ? ["!", ["in", ["get", "id"], ["literal", [...tracked, focused ?? -1]]]] : undefined} style={{circleEmissiveStrength:1,
      circleRadius:["interpolate",["linear"],["zoom"],
        10,["case",["==",["get","id"],focused ?? -1],7,["in",["get","id"],["literal",tracked]],5.5,2.2],
        13,["case",["==",["get","id"],focused ?? -1],7,["in",["get","id"],["literal",tracked]],5.5,3.2],
        15,["case",["==",["get","id"],focused ?? -1],7,["in",["get","id"],["literal",tracked]],5.5,4.5]],
      circleColor:["case",["==",["get","id"],focused ?? -1],"#FFB800",["==",["get","id"],tracked[0] ?? -1],colors.actionPrimary,
        ["==",["get","id"],tracked[1] ?? -1],"#4ed1fc",
        ["==",["get","id"],tracked[2] ?? -1],"#fc8d66",
        ["==",["get","id"],tracked[3] ?? -1],"#dba9ff",mode==="dark" ? "#e2e8f0" : "#1c3547"],
      circleOpacity:["case",["==",["get","id"],focused ?? -1],1,["in",["get","id"],["literal",tracked]],1,0.5],
      circleStrokeColor:"#ffffff",
      circleStrokeWidth:["case",["==",["get","id"],focused ?? -1],2.4,["in",["get","id"],["literal",tracked]],2,0]}} /></ShapeSource>
    {profile && profileCoordinate && <MarkerView coordinate={profileCoordinate} anchor={{x:0.5,y:1}} allowOverlap allowZElevate={false}>
      <View style={{paddingBottom:12}}>{profile}</View>
    </MarkerView>}
  </MapView> : null}<MapAttribution top={overlayTop+8} />{failed && <AppText role="caption">Some map data could not load. Check your connection and Mapbox access.</AppText>}</View>;
}
