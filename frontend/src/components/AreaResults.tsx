import type {report} from '../engine/EvaluationRun';
const number=(n:number|null)=>n===null?'unavailable':n.toLocaleString('en',{maximumSignificantDigits:6});
const pct=(n:number|null)=>n===null?'unavailable':number(n*100)+'%';
type Result=Awaited<ReturnType<typeof report>>['results'][number];
const bins=(rows:Result['areas']['candidates'])=>rows.map(b=>'≥'+b.min+' · '+number(b.area)).join(' / ');

export default function AreaResults({result:r}:{result:Result}){
  const {areas:a,truth:t,rank}=r;
  return <section className="area-results">
    <h3>{r.mode} · {r.weighting}</h3>
    <p>Eligible {number(a.eligible)} km² · scored {number(a.known)} · unscored {number(a.unknown)} · hidden by coverage {number(a.filtered)} · zero {number(a.zero)}</p>
    <p>Unknown eligibility · {r.unknownEligibilityCells} cells excluded</p>
    <p>Maximum {number(r.maximum)} · weighted median {number(r.weightedMedian)}</p>
    <p>Candidate km² · {bins(a.candidates)}</p>
    <p>Coverage km² · {r.coverage.map(b=>number(b.min*100)+'% '+number(b.area)).join(' / ')} (lower edges, 100% separate)</p>
    {t?<p>Truth · {t.status} · score {number(t.compatibility)} · coverage {pct(t.coverage)}
      {t.zero?' · zero match':''}{t.hidden?' · hidden by filter':''}</p>:<p>No ground truth supplied.</p>}
    {rank?<><p><strong>Area scoring at least as high · {pct(rank.atLeast)}</strong> of scored area (lower is better). Strictly higher {pct(rank.strictlyGreater)} · tied {pct(rank.tieMass)}</p>
      <p>Whole-domain bounds {pct(rank.bounds[0])} to {pct(rank.bounds[1])}. Top 1% {rank.top1?'yes':'no'} · 5% {rank.top5?'yes':'no'} · 10% {rank.top10?'yes':'no'}</p></>:<p>Rank unavailable.</p>}
    {r.nearby.map(n=><p key={n.km}>{n.km} km · best {number(n.best)} · mean {number(n.mean)} · known {number(n.known)} of {number(n.eligible)} km²</p>)}
    {r.clues.length>0&&<details><summary>Global sensitivity</summary>
      <p>With all clues · {bins(a.candidates)} km². Omissions change normalization.</p>
      {r.clues.map(c=><p key={c.id}><strong>{c.id}</strong> · known {number(c.known)} · zero {number(c.zero)}
        {r.mode==='geometric'&&<> · exclusive veto {number(c.exclusiveVeto)} · shared veto {number(c.overlappingVeto)}</>}
        <br/>Without · {bins(c.without)} km²</p>)}
    </details>}
  </section>;
}
