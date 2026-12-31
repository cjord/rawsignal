"use client";
import {useEffect,useState} from 'react';
import {SUPPORT_PURPOSES,type AdminAccountHealth,type AdminQuality,type AdminJobs} from '../../core/domain/admin';
type HealthTab='accounts'|'quality'|'jobs';
const time=(value:string|null)=>value?new Date(value).toLocaleString(): 'Unavailable';
function AccountHealth({data}:{data:AdminAccountHealth}){
 if(!data.account)return <p>No account matched that exact ID.</p>;
 return <><div className="admin-summary"><div className="detail-metric"><span>Account ID</span><b>{data.account.id}</b></div><div className="detail-metric"><span>Created</span><b>{time(data.account.createdAt)}</b></div><div className="detail-metric"><span>Verified Email</span><b>{data.account.emailVerified?'Yes':'No'}</b></div><div className="detail-metric"><span>Active Sessions</span><b>{data.activeSessions}</b></div></div><h3>Connected Methods</h3><ul>{data.providers.map(row=><li key={row.provider}>{row.provider} · {time(row.linkedAt)}</li>)}</ul><h3>Save Metadata</h3><div className="admin-table-scroll"><table className="admin-table"><thead><tr><th>Document</th><th>Revision</th><th>Bytes</th><th>Last Updated</th></tr></thead><tbody>{data.documents.map(row=><tr key={row.key}><th>{row.key}</th><td>{row.revision}</td><td>{row.bytes.toLocaleString()}</td><td>{time(row.updatedAt)}</td></tr>)}</tbody></table>{!data.documents.length&&<p>No account saves yet.</p>}</div><h3>Sync Health · Last 30 Days</h3><p className="games-note">Recorded after this feature is enabled. No browser-only drafts, transport failures or older activity can be inferred. Up to 100 daily document/outcome counters.</p><div className="admin-table-scroll"><table className="admin-table"><thead><tr><th>UTC Date</th><th>Document</th><th>Outcome</th><th>Count</th></tr></thead><tbody>{data.sync.map(row=><tr key={`${row.date}:${row.key}:${row.outcome}`}><td>{row.date}</td><td>{row.key}</td><td>{row.outcome}</td><td>{row.count}</td></tr>)}</tbody></table></div></>;
}
function Quality({data}:{data:AdminQuality}){
 const present=data.groups.reduce((sum,row)=>sum+row.total,0);
 return <><p className="account-notice">Published-Run Coverage: {present.toLocaleString()} rows currently present{data.expectedRows!=null?` / ${data.expectedRows.toLocaleString()} recorded writes`: ''}. An in-flight live walk can restamp rows before the published pointer advances; these figures describe only the rows still present for that run.</p><p className="games-note">Published catalog: {data.runId??'Unavailable'}. No image requests, source calls, price corrections or history scans. History means at least one stored product series—not all printing/condition variants. Missing artwork means a missing URL, not a live URL check.</p><div className="admin-table-scroll"><table className="admin-table"><thead><tr><th>Game / Kind</th><th>Products</th><th>Missing Price</th><th>Missing Artwork URL</th><th>No Stored History</th></tr></thead><tbody>{data.groups.map(row=><tr key={`${row.game}:${row.kind}`}><th>{row.game} · {row.kind}</th><td>{row.total}</td><td>{row.missingPrice}</td><td>{row.missingArtwork}</td><td>{row.missingHistory}</td></tr>)}</tbody></table></div><h3>Set Coverage · Largest 50</h3><div className="admin-table-scroll"><table className="admin-table"><thead><tr><th>Game / Set</th><th>Products</th><th>Priced</th><th>Stored History</th></tr></thead><tbody>{data.sets.map(row=><tr key={`${row.game}:${row.set}`}><th>{row.game} · {row.set}</th><td>{row.total}</td><td>{row.priced}</td><td>{row.history}</td></tr>)}</tbody></table></div><h3>Possible Duplicate Identities · Up to 25</h3><p className="games-note">Same kind/game/name/set/printing/rarity/number is a review hint, not a confirmed duplicate. Nothing is merged automatically.</p><ul>{data.candidates.map((row,index)=><li key={index}>{row.name} · {row.set} · {row.printing} · {row.count} records</li>)}</ul>{!data.candidates.length&&<p>No candidates found.</p>}</>;
}
function IngestionHealth({data}:{data:AdminJobs}){
 const {checkpoint,recovery}=data.history;
 const asOf=Date.parse(data.asOf);
 return <>
  <h2>Ingestion Health</h2>
  <p className="games-note">{data.automatic?'Scheduled ingestion · Check daily streams after 36 hours without publication.':'Manual ingestion · Older staging snapshots are expected.'} Checked {time(data.asOf)}</p>
  <div className="admin-table-scroll"><table className="admin-table">
   <thead><tr><th scope="col">Stream</th><th scope="col">Last Published</th><th scope="col">Age</th><th scope="col">Source Updated</th></tr></thead>
   <tbody>{data.streams.map(row=>{
    const hours=row.completedAt?Math.floor((asOf-Date.parse(row.completedAt))/3600000):NaN;
    const overdue=data.automatic&&hours>=36&&row.source!=='product-details';
    return <tr key={row.source}><th scope="row">{row.source}</th><td>{time(row.completedAt)}</td>
     <td>{hours>=0?(hours<1?'Under 1h':hours+'h'):'Unavailable'}{overdue&&<strong> · Check stream</strong>}</td><td>{time(row.sourceUpdatedAt)}</td></tr>;
   })}</tbody>
  </table></div>
  <h3>History Recovery</h3>
  {recovery===null?<p>No recorded cooldown.</p>:recovery==='unavailable'?<p>Recovery details unavailable.</p>:
   <div className="admin-summary">
    <div className="detail-metric"><span>Consecutive failures</span><b>{recovery.failures}</b><small>{recovery.reason} · {time(recovery.failedAt)}</small></div>
    <div className="detail-metric"><span>Retry eligible</span><b>{Date.parse(recovery.nextAt)>asOf?'Cooling down':'Eligible now'}</b><small>{time(recovery.nextAt)}</small></div>
   </div>}
  <p className="games-note">{checkpoint?'Saved progress · '+checkpoint.processed+' / '+checkpoint.total+' targets · '+checkpoint.runId:'No unfinished history checkpoint.'}</p>
  <h3>Daily Budgets</h3>
 </>;
}
function Jobs({data}:{data:AdminJobs}){
 return <><IngestionHealth data={data}/><p className="games-note">Latest 20 run records, including incomplete/failed runs. This page never runs jobs, requests external quotas, or shows raw error messages. A running row is not a published catalog.</p><div className="admin-summary">{data.budgets.map(row=><div className="detail-metric" key={row.name}><span>{row.name}</span><b>{row.used??'Unavailable'}{row.limit!==null?` / ${row.limit.toLocaleString()}`:''}</b><small>{row.date} · {row.description}</small></div>)}</div><div className="admin-table-scroll"><table className="admin-table"><thead><tr><th>Source / Run</th><th>Status</th><th>Started</th><th>Written / Rejected</th><th>Diagnostic</th></tr></thead><tbody>{data.runs.map(row=><tr key={row.runId}><th>{row.source}<small>{row.runId}</small></th><td>{row.status}</td><td>{time(row.startedAt)}</td><td>{row.recordsWritten} / {row.rejected}</td><td>{row.hasError?'Error Recorded (operator review)': 'No Recorded Error'}</td></tr>)}</tbody></table></div><h3>Account Migration Readiness</h3><ul>{data.migrations.map(row=><li key={row.name}>{row.name}: {row.applied===null?'Ledger Unavailable':row.applied?'Applied':'Pending'}</li>)}</ul></>;
}
export default function AdminHealth({tab}:{tab:HealthTab}){
 const [data,setData]=useState<AdminAccountHealth|AdminQuality|AdminJobs|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(false),[refresh,setRefresh]=useState(0),[lookup,setLookup]=useState<{accountId:string;purpose:string}|null>(null),[accountId,setAccountId]=useState(''),[purpose,setPurpose]=useState('');
 useEffect(()=>{
  if(tab==='accounts'&&!lookup)return;
  const controller=new AbortController();let current=true;
  void fetch(`/api/account/admin/${tab}`,{cache:'no-store',credentials:'same-origin',signal:controller.signal,...(tab==='accounts'?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(lookup)}:{})}).then(async response=>{if(!response.ok)throw new Error('Management data is unavailable. Confirm your access and migration readiness.');const result=await response.json();if(current){setData(result);setError('')}}).catch(cause=>{if(current)setError(cause instanceof Error?cause.message:'Management request failed.')}).finally(()=>{if(current)setLoading(false)});
  return()=>{current=false;controller.abort()};
 },[tab,refresh,lookup]);
 return <section className="detail-section admin-panel"><div className="admin-toolbar"><span>Read-Only Management</span><button className="game-control" type="button" disabled={loading||tab==='accounts'&&!lookup} onClick={()=>{setLoading(true);setRefresh(value=>value+1)}}>Refresh</button></div>{tab==='accounts'&&<><p className="games-note">Look up an exact account ID from a support request. Each lookup records the target ID and a fixed support purpose. No emails, tokens, IPs or saved document contents are displayed.</p><form className="admin-filters" onSubmit={event=>{event.preventDefault();setLoading(true);setData(null);setLookup({accountId:accountId.trim(),purpose})}}><label>Account ID<input required pattern="[a-zA-Z0-9_-]+" maxLength={128} value={accountId} onChange={event=>setAccountId(event.target.value)}/></label><label>Support Purpose<select required aria-label="Support Purpose" value={purpose} onChange={event=>setPurpose(event.target.value)}><option value="">Choose a Purpose</option>{SUPPORT_PURPOSES.map(value=><option key={value} value={value}>{value==='sync-support'?'Sync Support':value==='account-access'?'Account Access':'User Request'}</option>)}</select></label><button type="submit" className="game-control" disabled={loading}>Look Up Account</button></form></>}{loading?<p role="status">Loading Management Data…</p>:error?<p role="alert">{error}</p>:data?<>{tab==='accounts'?<AccountHealth data={data as AdminAccountHealth}/>:tab==='quality'?<Quality data={data as AdminQuality}/>:<Jobs data={data as AdminJobs}/>}</>:<p role="status">{tab==='accounts'?'Enter an account ID and support purpose.':'Loading Management Data…'}</p>}</section>;
}
