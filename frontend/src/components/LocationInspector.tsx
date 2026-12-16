import {AppliedReasoning} from './ScenePanel';
import type {Scene,Selection,ClueId} from '../features/Scene';
import type {Location} from '../map/WorldMap';
import {meetsEvidenceCoverage,type InferenceMode,type InferenceResult} from '../engine/Inference';
import {formatInspectorScore,groupInspectorClues,groupInspectorValues,matchBand,matchLabel,type InspectorClue,type InspectorValue} from '../features/InspectorPresentation';
import {sensitivity} from '../engine/Sensitivity';

function Sensitivity({clues,strategy}:{clues:readonly InspectorClue[];strategy:InferenceMode}){
  const {original,vetoes,rows,allZeros}=sensitivity(clues,strategy);
  const percent=(x:number|null)=>x===null?'no active weight':(100*x).toFixed(1)+'%';
  function comparison({without,delta}:{without:InferenceResult;delta:number|null}){
    return <div>
      {formatInspectorScore(original.compatibility)} → {formatInspectorScore(without.compatibility)}
      {' · Δ '}{delta===null?'unavailable':(delta>0?'+':'')+delta.toFixed(3)}
      {without.coverage!==original.coverage&&<small>Coverage {percent(original.coverage)} → {percent(without.coverage)}</small>}
    </div>;
  }
  return <details className="inspector-section">
    <summary>Sensitivity and vetoes</summary>
    <p>Analytical score → score without each clue. Removing clues changes weight normalization. No known evidence means no score. The map stays unchanged.</p>
    {vetoes.length>0&&<p className="inspector-notice">Geometric vetoes · {vetoes.map(c=>c.label).join(', ')}</p>}
    {allZeros&&<div className="inspector-clue"><strong>Without all vetoes</strong>{comparison(allZeros)}</div>}
    {rows.map(row=><div key={row.clue.id} className="inspector-clue">
      <strong>{row.clue.label}</strong>{row.clue.score===null?' · missing':row.clue.score===0?' · zero match':''}
      {comparison(row)}
    </div>)}
  </details>;
}
interface Props{
  scene:Scene|null;applied:Selection;
  location:Location|null;cell:{row:number;column:number}|null;country:string|null;fraction:number|null;
  domain:string|null;eligible:string|null;imagery:string|null;result:InferenceResult|null;
  clues:readonly InspectorClue[];values:readonly InspectorValue[];
  minimumCoverage:number;strategy:InferenceMode;nativeDetail:boolean;locked:boolean;smoothed:boolean;
  single:{label:string;score:number|null}|null;interpolated:{label:string;score:number}|null;
}
const groupNames={weak:'Weak or no match',partial:'Partial matches',strong:'Strong matches',unknown:'Unknown evidence'};
export default function LocationInspector({scene,applied,location,cell,country,fraction,domain,eligible,imagery,result,clues,values,minimumCoverage,strategy,nativeDetail,locked,smoothed,single,interpolated}:Props){
  if(!location)return <section className="location-inspector"><h2>Selected location</h2><p className="muted">Click the map to inspect a location and see how its data matches your applied observations.</p></section>;
  const coverage=result?.coverage??null;
  const filtered=minimumCoverage>0&&result!==null&&!meetsEvidenceCoverage(coverage,minimumCoverage);
  const known=values.filter(v=>v.status==='known').length;
  return <section className="location-inspector">
    <h2>Selected location</h2>
    <p className="muted">{locked?'Combined and Evidence locked to analytical cells.':'Evaluation lock off.'} Map overview uses {smoothed?'interpolation':'discrete cells'}.{nativeDetail?' Native detail available on zoom.':''}</p>
    {country!==null&&<strong className="location-country">{country}</strong>}
    <p className="location-coordinates">{location.lat.toFixed(4)}°, {location.lon.toFixed(4)}°</p>
    {domain==='outside'?<p className="inspector-notice">Outside land domain. No compatibility evaluated.</p>:
      eligible==='outside'?<p className="inspector-notice">Outside the selected geographical domain. No compatibility evaluated.</p>:
      eligible==='unknown'?<p className="inspector-notice">Eligibility unknown. No compatibility evaluated.</p>:
      !cell?<p className="inspector-notice">Outside the analytical grid.</p>:null}
    {result&&<>
      <div className="inspector-summary">
        <div className={'inspector-stat match-'+matchBand(result.compatibility)}>
          <small>Compatibility</small><strong>{formatInspectorScore(result.compatibility)}</strong><small>{matchLabel(result.compatibility)}</small>
        </div>
        <div className="inspector-stat">
          <small>Evidence coverage</small><strong>{coverage===null?'Unknown':(coverage*100).toFixed(1)+'%'}</strong>
          <div className="inspector-meter" aria-hidden="true"><span style={{width:100*(coverage??0)+'%'}}/></div>
          <small>{coverage===null?'No active weight':coverage>=1-1e-12?'Complete evidence':'Incomplete evidence'}</small>
        </div>
      </div>
      <p className="inspector-note">Applied clues · 0.1° cell · {strategy==='geometric'?'Intersection':'Average'} · score, not probability.</p>
      {coverage!==null&&coverage<1-1e-12&&<p className="inspector-notice">Some selected data is missing. Unknown clues are not counted as mismatches.</p>}
      {minimumCoverage>0&&<p className={'inspector-notice'+(filtered?' inspector-filtered':'')}>{filtered?'Below':'Meets'} {Math.round(minimumCoverage*100)}% coverage threshold for the combined heatmap. Score unchanged.</p>}
    </>}
    {result&&<AppliedReasoning scene={scene} ids={clues.map(c=>c.id as ClueId)} applied={applied}/>}
    {result&&<Sensitivity clues={clues} strategy={strategy}/>}
    {single&&<div className={'inspector-single match-'+matchBand(single.score)}><small>Single-layer draft preview · {single.label}</small><strong>{formatInspectorScore(single.score)}</strong></div>}
    {result&&<div className="inspector-clues">
      <h3>Applied clues <small>{clues.length}</small></h3>
      {strategy==='geometric'&&clues.some(c=>c.score===0)&&<p className="inspector-notice">A known zero forces the intersection score to zero.</p>}
      {groupInspectorClues(clues).map(group=><details key={group.band} className={'inspector-group match-'+group.band} open={group.band!=='unknown'?true:undefined}>
        <summary>{groupNames[group.band]} <small>{group.clues.length}</small></summary>
        {group.clues.map(clue=><div key={clue.id} className="inspector-clue">
          <div className="inspector-clue-heading"><strong>{clue.label}</strong><b>{formatInspectorScore(clue.score)}</b></div>
          <div className="inspector-clue-value">Here: <strong>{clue.value}</strong></div>
          {clue.score!==null&&<div className="inspector-meter" aria-hidden="true"><span style={{width:clue.score*100+'%'}}/></div>}
          <small>{clue.target} · Weight {clue.weight}</small><small>{matchLabel(clue.score)}</small>
        </div>)}
      </details>)}
      <p className="inspector-note">Weak: below 0.5 · Partial: 0.5–0.8 (excluding 0.8) · Strong: 0.8–1. Display bands only.</p>
    </div>}
    {!result&&eligible==='inside'&&<p className="muted">Apply observations to see their combined match and evidence coverage here.</p>}
    {values.length>0&&<details className="inspector-section">
      <summary>All available parameters <small>{known}/{values.length} known</small></summary>
      <p className="inspector-note">Not loaded means the dataset is not currently in memory. No data means the loaded dataset has no value here. Neither means zero.</p>
      {groupInspectorValues(values).map(group=><details className="inspector-raw-group" key={group.category}>
        <summary>{group.category} <small>{group.known}/{group.values.length} known</small></summary>
        {group.values.map(v=><div key={v.id} className={'inspector-raw-row value-'+v.status}><span>{v.label}</span><strong>{v.value}</strong></div>)}
      </details>)}
    </details>}
    <details className="inspector-section">
      <summary>Location & resolution details</summary>
      {cell&&<p>Analytical cell: {cell.row}, {cell.column} (0.1°)</p>}
      {fraction!==null&&<p>Sampled land fraction: <strong>{Number.isFinite(fraction)?(fraction*100).toFixed(1)+'%':'Unknown'}</strong></p>}
      {domain!==null&&<p>Land domain: {domain}</p>}
      {eligible!==null&&<p>Eligibility: {eligible}</p>}
      {imagery!==null&&<p>TEST imagery: {imagery}</p>}
      {interpolated&&<p>Coarse interpolated {interpolated.label} compatibility: <strong>{formatInspectorScore(interpolated.score)}</strong></p>}
      <p className="inspector-note">The inspector reports coarse analytical-cell values, not the exact roadside scene.{nativeDetail?' Native-resolution map pixels can differ from these values.':''} Known data can still be uncertain or biased. Evidence coverage describes known applied weight, not reliability.</p>
    </details>
  </section>;
}
