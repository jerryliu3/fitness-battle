import PaceDistance from "../pace-distance";
export const revalidate = 3600;
export function generateStaticParams() {
  return [{ distance: "5k" }, { distance: "10k" }, { distance: "half-marathon" }, { distance: "marathon" }];
}
export default function DistanceBoardPage(props:{params:Promise<{distance:string}>;searchParams:Promise<Record<string,string|string[]|undefined>>}) {
  return <PaceDistance {...props} />;
}
