import {useEffect,useMemo,useRef,useState,type ComponentRef,type ReactNode} from "react";
import {StyleSheet,View} from "react-native";
import Mapbox,{MapView,Camera,StyleImport,ShapeSource,LineLayer,CircleLayer,MarkerView} from "@rnmapbox/maps";
import {replayCourseBearing,type ReplayCourse,type replayFeatures} from "@fitness-battle/shared";
import {useAppTheme} from "../appearance";
import {mobileEnv} from "../lib/env";
import {AppText} from "./section";
import {MapAttribution} from "./map-attribution";
import {useLocalLightPreset} from "./use-local-light-preset";
Mapbox.setAccessToken(mobileEnv.mapboxAccessToken);
export function ReplayMap({course,features,focused,tracked,followId,tilted,overlayTop,overlayBottom,profileId,profile,onSelect,onError}:{course:ReplayCourse;features:ReturnType<typeof replayFeatures>;focused:number|null;tracked:number[];followId:number|null;tilted:boolean;overlayTop:number;overlayBottom:number;profileId:number|null;profile:ReactNode;onSelect:(id:number)=>void;onError:()=>void}) {
  const {mode,colors}=useAppTheme();
  const lightPreset=useLocalLightPreset();
  const gesturingRef=useRef(false);
  const [layoutSize,setLayoutSize]=useState<{w:number;h:number}|null>(null);
  const [failed,setFailed]=useState(false),[ready,setReady]=useState(false);
  const camera=useRef<ComponentRef<typeof Camera>>(null);
  const lastFollow=useRef<number|null>(null);
  const target=followId===null ? undefined : features.features.find(feature=>feature.id===followId);
  const profileCoordinate=features.features.find(feature=>feature.id===profileId)?.geometry.coordinates;
  useEffect(()=>{
    if(!ready || followId===null || !target) { lastFollow.current=null; return; }
    if(gesturingRef.current) return;
    camera.current?.setCamera({
      centerCoordinate:target.geometry.coordinates,
      heading:tilted ? replayCourseBearing(course,target.properties.distanceM) : 0,
      ...(lastFollow.current!==followId ? {zoomLevel:14} : {}),
      animationDuration:0,
    });
    lastFollow.current=followId;
  },[course,followId,ready,target,tilted]);
  useEffect(()=>{
    if(ready) camera.current?.setCamera({pitch:tilted ? 55 : 0,animationDuration:0});
  },[ready,tilted]);
  const route=useMemo(()=>({type:"Feature" as const,properties:{},geometry:{type:"LineString" as const,coordinates:course.points.map(p=>[p[0],p[1]])}}),[course]);
  const bounds=useMemo(()=>{
    const sw=[180,85],ne=[-180,-85];for(const p of course.points){sw[0]=Math.min(sw[0],p[0]);sw[1]=Math.min(sw[1],p[1]);ne[0]=Math.max(ne[0],p[0]);ne[1]=Math.max(ne[1],p[1]);}return {sw,ne,paddingTop:overlayTop+24,paddingBottom:overlayBottom+24,paddingLeft:40,paddingRight:40};
  },[course,overlayTop,overlayBottom]);
  const lastCourse=useRef<ReplayCourse|null>(null);
  const wasFollowing=useRef(false);
  useEffect(()=>{
    if(!ready || followId!==null) {
      if(followId!==null) wasFollowing.current=true;
      return;
    }
    if(lastCourse.current===course && !wasFollowing.current) return;
    lastCourse.current=course;
    wasFollowing.current=false;
    camera.current?.fitBounds(bounds.ne,bounds.sw,[bounds.paddingTop,bounds.paddingRight,bounds.paddingBottom,bounds.paddingLeft],0);
  },[ready,followId,course,bounds]);
  if(!mobileEnv.mapboxAccessToken) return <View style={[StyleSheet.absoluteFill,{alignItems:"center",justifyContent:"center",padding:24,backgroundColor:colors.paper}]}><AppText role="caption" secondary>Map access is not configured.</AppText></View>;
  return <View style={StyleSheet.absoluteFill} onLayout={e=>{const {width,height}=e.nativeEvent.layout;if(width>0 && height>0) setLayoutSize({w:width,h:height});}}>{layoutSize ? <MapView style={{width:layoutSize.w,height:layoutSize.h}} zoomEnabled scrollEnabled
    onCameraChanged={event=>{gesturingRef.current=Boolean(event.gestures?.isGestureActive);}}
    onMapIdle={()=>{gesturingRef.current=false;}}
    onDidFinishLoadingMap={()=>setReady(true)}
    onDidFinishLoadingStyle={()=>setReady(true)} styleURL="mapbox://styles/mapbox/standard" attributionEnabled={false} logoEnabled logoPosition={{left:12,bottom:overlayBottom+8}} onMapLoadingError={()=>{setFailed(true);onError();}}>
    <Camera ref={camera} defaultSettings={{bounds,animationDuration:0}} />
    <StyleImport id="basemap" existing config={{lightPreset}} />
    <ShapeSource id="race-course" shape={route}><LineLayer id="race-course-outline" slot="top" style={{lineColor:mode==="dark" ? colors.textOnAction : colors.white,lineWidth:6,lineEmissiveStrength:1}} /><LineLayer id="race-course-line" slot="top" style={{lineColor:mode==="dark" ? colors.actionPrimary : colors.textOnAction,lineWidth:3,lineEmissiveStrength:1}} /></ShapeSource>
    <ShapeSource id="race-runners" shape={features} hitbox={{width:44,height:44}} onPress={event=>{const id=Number(event.features[0]?.properties?.id);if(Number.isSafeInteger(id)) onSelect(id);}}><CircleLayer id="race-runner-points" slot="top" style={{circleEmissiveStrength:1,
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
  </MapView> : null}<MapAttribution bottom={overlayBottom+10} />{failed && <AppText role="caption">Some map data could not load. Check your connection and Mapbox access.</AppText>}</View>;
}
