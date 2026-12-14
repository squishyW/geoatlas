import {bindParameter,type ParameterDefinition,type ParameterSource,type EvaluatedParameter} from './Parameter.ts';
import {elevationParameter,type ElevationObservation} from './ElevationParameter.ts';

export type RGB=readonly [number,number,number];
export type Lab=readonly [number,number,number];
export type CategoryFractions=Readonly<Record<string,number>>;
export interface ColourObservation {readonly rgb:RGB;readonly sigma:number;}
export interface CategoryObservation {readonly affinity:Readonly<Record<string,number>>;}
export interface BooleanObservation {readonly expected:boolean;}
export interface ObservationModels {
  range:{raw:number;observation:ElevationObservation};
  colour:{raw:RGB;observation:ColourObservation};
  categorical:{raw:CategoryFractions;observation:CategoryObservation};
  boolean:{raw:boolean;observation:BooleanObservation};
}
export type ObservationKind=keyof ObservationModels;
export type TypedObservation<K extends ObservationKind=ObservationKind> = {
  [P in K]: {readonly kind:P;readonly value:ObservationModels[P]['observation']}
}[K];
export interface ObservationModel<K extends ObservationKind>{
  readonly kind:K;
  definition(id:string,name:string):ParameterDefinition<ObservationModels[K]['raw'],ObservationModels[K]['observation']>;
}
const validRGB=(rgb:RGB)=>rgb.length===3&&rgb.every(v=>Number.isFinite(v)&&v>=0&&v<=255);

// IEC sRGB (D65), converted through XYZ to CIE L*a*b* (D65).
export function rgbToLab(rgb:RGB):Lab{
  if(!validRGB(rgb))throw new RangeError('Expected sRGB channels in [0,255]');
  const [r,g,b]=rgb.map(v=>{
    const s=v/255;return s<=0.04045?s/12.92:((s+0.055)/1.055)**2.4;
  });
  const x=(0.4124564*r+0.3575761*g+0.1804375*b)/0.95047;
  const y=0.2126729*r+0.7151522*g+0.0721750*b;
  const z=(0.0193339*r+0.1191920*g+0.9503041*b)/1.08883;
  const f=(t:number)=>t>(6/29)**3?Math.cbrt(t):t/(3*(6/29)**2)+4/29;
  return [116*f(y)-16,500*(f(x)-f(y)),200*(f(y)-f(z))];
}
export function deltaE76(a:Lab,b:Lab):number{
  return Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
}

export const OBSERVATION_MODELS:{
  [K in ObservationKind]:ObservationModel<K>
}={
  range:{
    kind:'range',
    definition:(id,name)=>({id,name,compile:elevationParameter.compile}),
  },
  colour:{
    kind:'colour',
    definition:(id,name)=>({id,name,compile(observation){
      if(!Number.isFinite(observation.sigma)||observation.sigma<=0)throw new RangeError('Colour uncertainty must be positive');
      const target=rgbToLab(observation.rgb),sigma=observation.sigma;
      return value=>{
        if(!validRGB(value))return null;
        const d=deltaE76(rgbToLab(value),target)/sigma;
        return Math.exp(-0.5*d*d);
      };
    }}),
  },
  categorical:{
    kind:'categorical',
    definition:(id,name)=>({id,name,compile({affinity}){
      const entries=Object.entries(affinity);
      if(!entries.length||entries.some(([key,v])=>!key||!Number.isFinite(v)||v<0||v>1))
        throw new RangeError('Category affinities must be in [0,1]');
      if(!entries.some(([,v])=>v>0))throw new RangeError('Select at least one category');
      const scores=new Map(entries);
      return value=>{
        const fractions=Object.entries(value);
        if(!fractions.length||fractions.some(([key,p])=>!key||!Number.isFinite(p)||p<0||p>1))return null;
        let total=0,sum=0;
        for(const [key,p] of fractions){total+=p;sum+=p*(scores.get(key)??0);}
        // Complete fractions of a cell's known composition are required.
        // Unlisted categories have affinity 0; unknown composition is null.
        if(Math.abs(total-1)>1e-5)return null;
        return Math.max(0,Math.min(1,sum/total));
      };
    }}),
  },
  boolean:{
    kind:'boolean',
    definition:(id,name)=>({id,name,compile({expected}){
      if(typeof expected!=='boolean')throw new RangeError('Expected a boolean observation');
      return value=>typeof value==='boolean'?(value===expected?1:0):null;
    }}),
  },
};

// Compile all observation shapes into the same EvaluatedParameter contract.
// The combined inference engine has no knowledge of the raw or observation type.
export function bindObservationModel<K extends ObservationKind>(
  model:ObservationModel<K>,id:string,name:string,
  source:ParameterSource<ObservationModels[K]['raw']>,
  observation:ObservationModels[K]['observation'],
):EvaluatedParameter{
  return bindParameter(model.definition(id,name),source,observation);
}
