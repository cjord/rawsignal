"use client";
import {useEffect,useState} from 'react';
import {SUPPORT_PURPOSES,type AdminAccountHealth,type AdminQuality,type AdminJobs} from '../../core/domain/admin';
type HealthTab='health'|'accounts'|'quality'|'jobs';
const time=(value:string|null)=>value?new Date(value).toLocaleString(): 'Unavailable';
function AccountHealth({data}:{data:AdminAccountHealth}){
 if(!data.account)return <p>No account matched that exact ID.</p>;
 return <><div className="admin-summary"><div className="detail-metric"><span>Account ID</span><b>{data.account.id}</b></div><div className="detail-metric"><span>Created</span><b>{time(data.account.createdAt)}</b></div><div className="detail-metric"><span>Verified Email</span><b>{data.account.emailVerified?'Yes':'No'}</b></div><div className="detail-metric"><span>Active Sessions</span><b>{data.activeSessions}</b></div></div><h3>Connected Methods</h3><ul>{data.providers.map(row=><li key={row.provider}>{row.provider} · {time(row.linkedAt)}</li>)}</ul><h3>Save Metadata</h3><div className="admin-table-scroll"><table className="admin-table"><thead><tr><th>Document</th><th>Revision</th><th>Bytes</th><th>Last Updated</th></tr></thead><tbody>{data.documents.map(row=><tr key={row.key}><th>{row.key}</th><td>{row.revision}</td><td>{row.bytes.toLocaleString()}</td><td>{time(row.updatedAt)}</td></tr>)}</tbody></table>{!data.documents.length&&<p>No account saves yet.</p>}</div><h3>Sync Health · Last 30 Days</h3><p className="games-note">Recorded after this feature is enabled. No browser-only drafts, transport failures or older activity can be inferred. Up to 100 daily document/outcome counters.</p><div className="admin-table-scroll"><table className="admin-table"><thead><tr><th>UTC Date</th><th>Document</th><th>Outcome</th><th>Count</th></tr></thead><tbody>{data.sync.map(row=><tr key={`${row.date}:${row.key}:${row.outcome}`}><td>{row.date}</td><td>{row.key}</td><td>{row.outcome}</td><td>{row.count}</td></tr>)}</tbody></table></div></>;
}
function Quality({data}:{data:AdminQuality}){
 const present=data.groups.reduce((sum,row)=>sum+row.total,0);
 return <><p className="account-notice">Published-Run Coverage: {present.toLocaleString()} rows currently present{data.expectedRows!=null?` / ${data.expectedRows.toLocaleString()} recorded writes`: ''}. An in-flight live walk can restamp rows before the published pointer advances; these figures describe only the rows still present for that run.</p><p className="games-note">Published catalog: {data.runId??'Unavailable'}. No image requests, source calls, price corrections or history scans. History means at least one stored product series—not all printing/condition variants. Missing artwork means a missing URL, not a live URL check.</p><div className="admin-table-scroll"><table className="admin-table"><thead><tr><th>Game / Kind</th><th>Products</th><th>Missing Price</th><th>Missing Artwork URL</th><th>No Stored History</th></tr></thead><tbody>{data.groups.map(row=><tr key={`${row.game}:${row.kind}`}><th>{row.game} · {row.kind}</th><td>{row.total}</td><td>{row.missingPrice}</td><td>{row.missingArtwork}</td><td>{row.missingHistory}</td></tr>)}</tbody></table></div><h3>Set Coverage · Largest 50</h3><div className="admin-table-scroll"><table className="admin-table"><thead><tr><th>Game / Set</th><th>Products</th><th>Priced</th><th>Stored History</th></tr></thead><tbody>{data.sets.map(row=><tr key={`${row.game}:${row.set}`}><th>{row.game} · {row.set}</th><td>{row.total}</td><td>{row.priced}</td><td>{row.history}</td></tr>)}</tbody></table></div><h3>Possible Duplicate Identities · Up to 25</h3><p className="games-note">Same kind/game/name/set/printing/rarity/number is a review hint, not a confirmed duplicate. Nothing is merged automatically.</p><ul>{data.candidates.map((row,index)=><li key={index}>{row.name} · {row.set} · {row.printing} · {row.count} records</li>)}</ul>{!data.candidates.length&&<p>No candidates found.</p>}</>;
}
const streamNames:Record<string,string>={'daily-market':'Market prices','history-signals':'Price history','metrics-rollup':'Market metrics','graded-rotation':'Graded prices','product-details':'Product details'};
const numberText=(n:number|null)=>n==null?'Unavailable':n.toLocaleString();
function streamStatus(data:AdminJobs,row:AdminJobs['streams'][number]){
 const hours=row.completedAt?Math.floor((Date.parse(data.asOf)-Date.parse(row.completedAt))/3600000):NaN;
 const age=hours>=24?Math.floor(hours/24)+'d '+hours%24+'h':hours>=1?hours+'h':hours>=0?'Under 1h':'Unavailable';
 const overdue=data.automatic&&hours>=36&&row.source!=='product-details';
 return {age,overdue,name:streamNames[row.source]??row.source};
}

function Recovery({data}:{data:AdminJobs}){
 const {checkpoint,recovery}=data.history;
 return <div className="health-block">
  <h3>History Recovery</h3>
  {recovery===null?<p>No recorded cooldown.</p>:recovery==='unavailable'?<p>Recovery details unavailable.</p>:
   <div className="admin-summary">
    <div className="detail-metric"><span>Consecutive failures</span><b>{recovery.failures} · {recovery.reason}</b><small>{time(recovery.failedAt)}</small></div>
    <div className="detail-metric"><span>Retry eligible</span><b>{Date.parse(recovery.nextAt)>Date.parse(data.asOf)?'Cooling down':'Eligible now'}</b><small>{time(recovery.nextAt)}</small></div>
   </div>}
  <p>{checkpoint?'Saved progress · '+checkpoint.processed+' / '+checkpoint.total+' targets · '+checkpoint.runId:'No unfinished history checkpoint.'}</p>
 </div>;
}

function Budgets({data}:{data:AdminJobs}){
 return <div className="health-block"><h3>Daily Budgets</h3><p>Usage resets at midnight UTC. Counts reflect recorded requests.</p>
  <div className="admin-summary">{data.budgets.map(row=><div className="detail-metric" key={row.name}>
   <span>{row.name}</span><b>{numberText(row.used)}{row.limit!==null?' / '+numberText(row.limit):''}</b>
   {row.limit!=null&&row.limit>0&&row.used!=null&&<progress aria-label={row.name} value={row.used} max={row.limit}/>}
   <small>{row.description}</small>
  </div>)}</div>
 </div>;
}

function HealthSummary({data}:{data:AdminJobs}){
 const streams=data.streams.map(row=>({...streamStatus(data,row),row}));
 const alerts=streams.filter(s=>s.overdue||s.age==='Unavailable').map(s=>s.name+' · '+s.age);
 if(data.history.recovery)alerts.push('History recovery needs review');
 for(const b of data.budgets){
  if(b.limit!=null&&b.used!=null&&b.used>=b.limit)alerts.push(b.name+' · Limit reached');
 }
 return <div className="health-stack">
  <div className="health-block health-banner" data-alert={alerts.length>0}>
   <h2>{alerts.length?'Needs attention':'No flagged ingestion or budget issues'}</h2>
   <p>{data.automatic?'Scheduled ingestion':'Manual ingestion'} · Checked {time(data.asOf)}</p>
   {alerts.length>0&&<ul>{alerts.map(item=><li key={item}>{item}</li>)}</ul>}
  </div>
  <div className="health-block"><h3>Last Successful Publications</h3>
   <div className="admin-summary">{streams.map(({name,age,overdue,row})=><div className="detail-metric" key={row.source} data-alert={overdue}>
    <span>{name}</span><b>{age}</b><small>{time(row.completedAt)}</small>
   </div>)}</div>
   <p>Publication age tracks completed jobs. This summary doesn’t test site uptime or external services.</p>
  </div>
  <Recovery data={data}/><Budgets data={data}/>
  <nav className="account-social" aria-label="Health details"><a className="game-control" href="/admin/jobs">Review Jobs</a><a className="game-control" href="/admin/data">Published Data</a><a className="game-control" href="/admin/quality">Catalog Quality</a></nav>
 </div>;
}

function Jobs({data}:{data:AdminJobs}){
 return <div className="health-stack">
  <div className="health-block"><h2>Ingestion Health</h2>
   <p>{data.automatic?'Scheduled ingestion · Daily streams are flagged after 36 hours.':'Manual ingestion · Older staging snapshots are expected.'} Checked {time(data.asOf)}</p>
   <div className="admin-table-scroll"><table className="admin-table">
    <thead><tr><th scope="col">Stream</th><th scope="col">Age</th><th scope="col">Last Published</th><th scope="col">Source Updated</th></tr></thead>
    <tbody>{data.streams.map(row=>{
     const {name,age,overdue}=streamStatus(data,row);
     return <tr key={row.source}><th scope="row">{name}</th><td>{age}{overdue&&<strong className="health-warning">Check stream</strong>}</td><td>{time(row.completedAt)}</td><td>{time(row.sourceUpdatedAt)}</td></tr>;
    })}</tbody>
   </table></div>
  </div>
  <Recovery data={data}/><Budgets data={data}/>
  <div className="health-block"><h3>Recent Runs</h3>
   <p>Latest 20 records. Counts on unfinished runs reflect saved checkpoints.</p>
   <div className="admin-table-scroll"><table className="admin-table">
    <thead><tr><th scope="col">Source / Run</th><th scope="col">Status</th><th scope="col">Started</th><th scope="col">Written</th><th scope="col">Rejected</th></tr></thead>
    <tbody>{data.runs.map(row=><tr key={row.runId}><th scope="row">{row.source}<small>{row.runId}</small></th>
     <td><span className="health-state" data-status={row.status}>{row.status}</span>{row.hasError&&<small>Error recorded</small>}</td>
     <td>{time(row.startedAt)}</td><td>{numberText(row.recordsWritten)}</td><td>{numberText(row.rejected)}</td></tr>)}</tbody>
   </table></div>
  </div>
  <details className="health-block"><summary>Account Migration Readiness</summary><ul>{data.migrations.map(row=><li key={row.name}>{row.name} · {row.applied===null?'Ledger unavailable':row.applied?'Applied':'Pending'}</li>)}</ul></details>
 </div>;
}
export default function AdminHealth({tab}:{tab:HealthTab}){
 const [data,setData]=useState<AdminAccountHealth|AdminQuality|AdminJobs|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(false),[refresh,setRefresh]=useState(0),[lookup,setLookup]=useState<{accountId:string;purpose:string}|null>(null),[accountId,setAccountId]=useState(''),[purpose,setPurpose]=useState('');
 useEffect(()=>{
  if(tab==='accounts'&&!lookup)return;
  const controller=new AbortController();let current=true;
  void fetch(`/api/account/admin/${tab==='health'?'jobs':tab}`,{cache:'no-store',credentials:'same-origin',signal:controller.signal,...(tab==='accounts'?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(lookup)}:{})}).then(async response=>{if(!response.ok)throw new Error('Management data is unavailable. Confirm your access and migration readiness.');const result=await response.json();if(current){setData(result);setError('')}}).catch(cause=>{if(current)setError(cause instanceof Error?cause.message:'Management request failed.')}).finally(()=>{if(current)setLoading(false)});
  return()=>{current=false;controller.abort()};
 },[tab,refresh,lookup]);
 return <section className="detail-section admin-panel"><div className="admin-toolbar"><span>Read-Only Management</span><button className="game-control" type="button" disabled={loading||tab==='accounts'&&!lookup} onClick={()=>{setLoading(true);setRefresh(value=>value+1)}}>Refresh</button></div>{tab==='accounts'&&<><p className="games-note">Look up an exact account ID from a support request. Each lookup records the target ID and a fixed support purpose. No emails, tokens, IPs or saved document contents are displayed.</p><form className="admin-filters" onSubmit={event=>{event.preventDefault();setLoading(true);setData(null);setLookup({accountId:accountId.trim(),purpose})}}><label>Account ID<input required pattern="[a-zA-Z0-9_-]+" maxLength={128} value={accountId} onChange={event=>setAccountId(event.target.value)}/></label><label>Support Purpose<select required aria-label="Support Purpose" value={purpose} onChange={event=>setPurpose(event.target.value)}><option value="">Choose a Purpose</option>{SUPPORT_PURPOSES.map(value=><option key={value} value={value}>{value==='sync-support'?'Sync Support':value==='account-access'?'Account Access':'User Request'}</option>)}</select></label><button type="submit" className="game-control" disabled={loading}>Look Up Account</button></form></>}{loading?<p role="status">Loading Management Data…</p>:error?<p role="alert">{error}</p>:data?<>{tab==='accounts'?<AccountHealth data={data as AdminAccountHealth}/>:tab==='quality'?<Quality data={data as AdminQuality}/>:tab==='health'?<HealthSummary data={data as AdminJobs}/>:<Jobs data={data as AdminJobs}/>}</>:<p role="status">{tab==='accounts'?'Enter an account ID and support purpose.':'Loading Management Data…'}</p>}</section>;
}
