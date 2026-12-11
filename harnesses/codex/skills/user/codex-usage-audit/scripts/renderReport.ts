interface IReportRow {
  fields: string[];
  counts: number[];
}

export function renderReport(
  families: IReportRow[],
  start: number,
  end: number,
  failed: string[],
  projects: IReportRow[],
): string {
  const data = JSON.stringify({ families, start, end, failed, projects }).replaceAll("<", "\\u003c");
  return `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Codex usage audit</title>
<style>
body{margin:0;color:var(--foreground,#16202a);font:14px system-ui}
h1{font-size:22px;margin:6px 0}h2{font-size:16px;margin:14px 0 6px}p{margin:6px 0}
small{color:var(--muted-foreground,#52606c)}.filters{display:flex;gap:9px;flex-wrap:wrap;margin:10px 0}
select{font:inherit;color:inherit;background:var(--card,#f6f8f9);border:1px solid var(--border,#9eabb5);border-radius:5px;padding:4px}
#families{max-height:500px;overflow:auto}.line{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 8px}
details,.project{padding:6px 2px;border-bottom:1px solid var(--border,#d4dbe0)}
summary{cursor:pointer}.value{font-variant-numeric:tabular-nums}.detail{padding-left:12px;overflow-wrap:anywhere}
.track{display:block;grid-column:1/-1;height:4px;background:var(--secondary,#e5ebef);border-radius:2px;overflow:hidden}
.fill{display:block;height:100%;background:var(--chart-1,#277ba9);min-width:1px}
</style>
<main>
<h1>Codex usage audit</h1>
<p><small id="window"></small></p><p id="errors" hidden></p>
<div class="filters">
<label>Environment <select id="host"></select></label>
<label>Project <select id="project"></select></label>
<label>Tokens <select id="metric"><option value="fresh">Uncached input + output</option><option value="total">All tokens</option></select></label>
</div>
<h2>Projects</h2><div id="projects"></div>
<h2>Work families</h2><p id="count"></p><div id="families" tabindex="0" aria-label="Scrollable work families"></div>
</main>
<script type="application/json" id="data">${data}</script>
<script>
const el = id => document.getElementById(id);
const data = JSON.parse(el('data').textContent);
const hosts = [...new Set(data.families.map(row => row.fields[1]))].sort();
const projectNames = [...new Set(data.families.map(row => row.fields[0]))].sort();
const format = new Intl.NumberFormat('en-US');
const clock = new Intl.DateTimeFormat('en-US',{dateStyle:'medium',timeStyle:'short',timeZone:'America/Los_Angeles'});
const escapeText = value => String(value).replace(/[&<>"]/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[ch]));
el('window').textContent = clock.format(data.start)+' – '+clock.format(data.end)+' Pacific';
if(data.failed.length){el('errors').hidden=false;el('errors').textContent='Unavailable: '+data.failed.join(', ');}
for(const [id, choices] of [['host',hosts],['project',projectNames]]){
  el(id).add(new Option(id==='host'?'All environments':'All projects',''));
  for(const choice of choices) el(id).add(new Option(choice,choice));
}
function weight(counts){
  return el('metric').value==='total'?counts[4]:counts[1]+counts[2]+counts[3];
}
function bar(amount,max){
  return '<span class="track" aria-hidden="true"><span class="fill" style="width:'+100*amount/max+'%"></span></span>';
}
function render(){
  const host=el('host').value, project=el('project').value;
  const scope=({fields})=>(!host||fields[1]===host)&&(!project||fields[0]===project);
  const grouped=new Map();
  for(const {fields,counts} of data.projects.filter(scope)) grouped.set(fields[0],(grouped.get(fields[0])||0)+weight(counts));
  const projects=[...grouped].sort((a,b)=>b[1]-a[1]);
  const projectPeak=Math.max(1,projects[0]?.[1]||0);
  el('projects').innerHTML=projects.map(([name,amount])=>'<div class="line project"><span>'+escapeText(name)+'</span><span class="value">'+format.format(amount)+'</span>'+bar(amount,projectPeak)+'</div>').join('');
  const records=data.families.filter(scope).sort((a,b)=>weight(b.counts)-weight(a.counts));
  const familyPeak=Math.max(1,records[0]?weight(records[0].counts):0);
  el('count').textContent=records.length+' work families · '+format.format(records.reduce((sum,row)=>sum+weight(row.counts),0))+' tokens';
  el('families').innerHTML=records.map(({fields,counts})=>{
    const [name,host,id,objective]=fields;
    const title=objective||'No objective recorded · '+id.slice(0,13);
    const amount=weight(counts);
    const labels=['cached input','uncached input','reasoning output','other output','total','response events'];
    return '<details><summary class="line"><span>'+escapeText(name+' · '+title)+'</span><span class="value">'+format.format(amount)+'</span>'+bar(amount,familyPeak)+'</summary><div class="detail"><p><small>'+escapeText(host+' · '+id)+'</small></p><p>'+counts.map((value,index)=>format.format(value)+' '+labels[index]).join(' · ')+'</p></div></details>';
  }).join('');
}
for(const id of ['host','project','metric']) el(id).onchange=render;
render();
</script></html>`;
}
