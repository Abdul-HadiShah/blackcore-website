(() => {
  const cfg = window.HOECHST_CONFIG || {};
  const $ = (id) => document.getElementById(id);
  const hasConfig = cfg.SUPABASE_URL && !cfg.SUPABASE_URL.includes("YOUR_") &&
                    cfg.SUPABASE_ANON_KEY && !cfg.SUPABASE_ANON_KEY.includes("YOUR_");
  let sb = null, currentTab = "energy", latest = [], activeMeter = null;
  let loadChart = null, energyChart = null, realtimeChannel = null;

  const meterMeta = {
    T1:{type:"energy",label:"Transformer 1",subtitle:"11kV / LV transformer",unit:"kWh"},
    T2:{type:"energy",label:"Transformer 2",subtitle:"11kV / LV transformer",unit:"kWh"},
    T3:{type:"energy",label:"Transformer 3",subtitle:"11kV / LV transformer",unit:"kWh"},
    W1:{type:"water",label:"Main water meter",subtitle:"Water consumption",unit:"m³"},
    G1:{type:"gas",label:"Main gas meter",subtitle:"Gas consumption",unit:"m³"}
  };
  const titles = {
    energy:["Energy monitoring","Transformer-level electrical performance and consumption","Transformer overview"],
    water:["Water monitoring","Water flow and cumulative consumption","Water meter overview"],
    gas:["Gas monitoring","Gas flow and cumulative consumption","Gas meter overview"]
  };

  function fmt(v,d=2){return v===null||v===undefined||!Number.isFinite(Number(v))?"—":Number(v).toLocaleString("en-US",{maximumFractionDigits:d,minimumFractionDigits:d});}
  function dateLabel(v){return v?new Date(v).toLocaleString():"—";}
  function escapeHtml(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
  function transformerSvg(){return `<svg viewBox="0 0 64 64" fill="none" aria-hidden="true"><path d="M18 12h28v40H18z" stroke="currentColor" stroke-width="2.5" rx="4"/><path d="M25 18v28M32 18v28M39 18v28M13 22h5M13 42h5M46 22h5M46 42h5M25 8v4M39 8v4M25 52v5M39 52v5" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/><path d="M29 27h6l-4 8h5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;}
  function setConnection(online){$("connectionText").textContent=online?"LIVE DATA":"WAITING FOR DATA";$("connectionText").parentElement.style.color=online?"#17845f":"#b7791f";$("connectionText").parentElement.style.background=online?"#f2fbf7":"#fff8ed";$("connectionText").parentElement.style.borderColor=online?"#dceee7":"#f2e3c8";}
  function getMeter(id){return latest.find(x=>x.meter_id===id)||null;}
  function online(m){return m?.last_seen && (Date.now()-new Date(m.last_seen).getTime())<30000;}
  function render(){
    const [title,subtitle,section]=titles[currentTab];$("pageTitle").textContent=title;$("pageSubtitle").textContent=subtitle;$("sectionTitle").textContent=section;
    const ids=currentTab==="energy"?["T1","T2","T3"]:currentTab==="water"?["W1"]:["G1"];
    const available=ids.map(getMeter).filter(Boolean), active=available.filter(online);
    $("activeAssets").innerHTML=`${active.length} <small>/ ${ids.length}</small>`;
    const loads=available.map(x=>Number(x.load_kw)).filter(Number.isFinite);
    $("totalLoad").innerHTML=`${loads.length?fmt(loads.reduce((a,b)=>a+b,0)):"—"} <small>kW</small>`;
    $("todayTotal").innerHTML=`${available.some(x=>x.today_kwh!==null)?fmt(available.reduce((a,x)=>a+Number(x.today_kwh||0),0)):"—"} <small>kWh</small>`;
    $("monthTotal").innerHTML=`${available.some(x=>x.month_kwh!==null)?fmt(available.reduce((a,x)=>a+Number(x.month_kwh||0),0)):"—"} <small>kWh</small>`;
    $("lastUpdated").textContent=available.length?dateLabel(available.map(x=>x.last_seen).sort().at(-1)):"—";
    setConnection(active.length>0);
    $("meterGrid").innerHTML=ids.map(id=>cardHtml(id,getMeter(id))).join("");
    document.querySelectorAll(".nav-item").forEach(b=>b.classList.toggle("active",b.dataset.tab===currentTab));
    document.querySelectorAll("[data-detail]").forEach(b=>b.addEventListener("click",()=>openDetails(b.dataset.detail)));
  }
  function cardHtml(id,m){
    const meta=meterMeta[id], isOnline=online(m);
    if(!m || !m.last_seen) return `<article class="meter-card"><div class="meter-top"><div class="transformer-visual">${meta.type==="energy"?transformerSvg():"◉"}</div><span class="status">NO DATA</span></div><h3 class="meter-name">${meta.label}</h3><p class="meter-sub">${meta.subtitle}</p><div class="empty-card">Waiting for the first meter reading.</div></article>`;
    const isEnergy=meta.type==="energy";
    return `<article class="meter-card">
      <div class="meter-top"><div class="transformer-visual">${isEnergy?transformerSvg():meta.type==="water"?"◉":"♨"}</div><span class="status ${isOnline?"online":"offline"}">${isOnline?"● ONLINE":"● STALE"}</span></div>
      <h3 class="meter-name">${meta.label}</h3><p class="meter-sub">${meta.subtitle}</p>
      <div class="meter-main"><span>${isEnergy?"Cumulative imported energy":"Cumulative totalizer"}</span><strong>${fmt(m.cumulative_kwh,2)}</strong> <small>${escapeHtml(m.unit||meta.unit)}</small></div>
      <div class="metric-grid">
        <div class="metric"><span>${isEnergy?"Average phase voltage":"Flow rate"}</span><b>${isEnergy?fmt(m.voltage_v,1)+" V":fmt(m.flow_rate,2)+" "+(m.flow_unit||"m³/h")}</b></div>
        <div class="metric"><span>${isEnergy?"Active load":"Current usage"}</span><b>${isEnergy?fmt(m.load_kw,2)+" kW":fmt(m.load_kw,2)+" "+(m.unit||"m³")}</b></div>
        <div class="metric"><span>Power factor</span><b>${isEnergy?fmt(m.power_factor,3):"—"}</b></div>
        <div class="metric"><span>Last received</span><b>${dateLabel(m.last_seen)}</b></div>
      </div>
      <div class="meter-footer"><div class="consumption"><div><span>TODAY</span><b>${fmt(m.today_kwh)} ${isEnergy?"kWh":m.unit||""}</b></div><div><span>THIS MONTH</span><b>${fmt(m.month_kwh)} ${isEnergy?"kWh":m.unit||""}</b></div></div><button class="detail-btn" data-detail="${id}">Detailed view ↗</button></div>
    </article>`;
  }
  async function loadLatest(){
    const {data,error}=await sb.from("meter_latest").select("*").order("meter_id");
    if(error){console.error(error);return;}
    latest=data||[];render();
  }
  async function openDetails(id){
    activeMeter=id;const meta=meterMeta[id];$("detailTitle").textContent=meta.label;$("detailSubtitle").textContent=meta.subtitle;
    $("detailModal").classList.remove("hidden");await loadHistory();
  }
  function destroyCharts(){if(loadChart)loadChart.destroy();if(energyChart)energyChart.destroy();loadChart=energyChart=null;}
  async function loadHistory(){
    if(!activeMeter)return;
    const days=Number($("historyRange").value), since=new Date(Date.now()-days*86400000).toISOString();
    const {data,error}=await sb.from("meter_readings").select("*").eq("meter_id",activeMeter).gte("recorded_at",since).order("recorded_at",{ascending:true}).limit(5000);
    if(error){console.error(error);$("historyRows").innerHTML=`<tr><td colspan="5">Unable to load history: ${escapeHtml(error.message)}</td></tr>`;return;}
    const rows=data||[], m=getMeter(activeMeter);
    $("detailKpis").innerHTML=[
      ["Today's usage",fmt(m?.today_kwh)+" kWh"],["Month-to-date",fmt(m?.month_kwh)+" kWh"],
      ["Latest load",fmt(m?.load_kw)+" kW"],["Power factor",fmt(m?.power_factor,3)]
    ].map(([a,b])=>`<div class="detail-kpi"><span>${a}</span><b>${b}</b></div>`).join("");
    $("historyRows").innerHTML=rows.slice(-100).reverse().map(r=>`<tr><td>${dateLabel(r.recorded_at)}</td><td>${fmt(r.voltage_v,1)} V</td><td>${fmt(r.load_kw)} kW</td><td>${fmt(r.power_factor,3)}</td><td>${fmt(r.cumulative_kwh)} kWh</td></tr>`).join("")||`<tr><td colspan="5">No historical samples in this period.</td></tr>`;
    destroyCharts();const labels=rows.map(r=>new Date(r.recorded_at).toLocaleString());
    const base={responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false}},scales:{x:{ticks:{maxTicksLimit:8,color:"#8291a2"},grid:{display:false}},y:{ticks:{color:"#8291a2"},grid:{color:"#edf1f4"}}}};
    loadChart=new Chart($("loadChart"),{type:"line",data:{labels,datasets:[{data:rows.map(r=>r.load_kw),borderColor:"#0085CA",backgroundColor:"#0085CA18",fill:true,tension:.28,pointRadius:0,borderWidth:2}]},options:base});
    energyChart=new Chart($("energyChart"),{type:"line",data:{labels,datasets:[{data:rows.map(r=>r.cumulative_kwh),borderColor:"#15966b",backgroundColor:"#15966b16",fill:true,tension:.2,pointRadius:0,borderWidth:2}]},options:base});
  }
  async function start(){
    if(!hasConfig){$("loginError").textContent="Add your Supabase URL and publishable/anon key in config.js, then refresh.";return;}
    sb=window.supabase.createClient(cfg.SUPABASE_URL,cfg.SUPABASE_ANON_KEY);
    const {data:{session}}=await sb.auth.getSession();
    if(session)showApp();
    $("loginForm").addEventListener("submit",async e=>{e.preventDefault();$("loginError").textContent="Signing in…";const {error}=await sb.auth.signInWithPassword({email:$("email").value,password:$("password").value});$("loginError").textContent=error?error.message:"";if(!error)showApp();});
    $("signOutBtn").addEventListener("click",async()=>{await sb.auth.signOut();$("appShell").classList.add("hidden");$("loginScreen").classList.remove("hidden");});
    document.querySelectorAll(".nav-item").forEach(b=>b.addEventListener("click",()=>{currentTab=b.dataset.tab;render();}));
    $("closeModal").addEventListener("click",closeDetails);$("detailModal").addEventListener("click",e=>{if(e.target.dataset.close)closeDetails();});
    $("historyRange").addEventListener("change",loadHistory);$("reloadHistory").addEventListener("click",loadHistory);
    sb.auth.onAuthStateChange((_event,session)=>{if(!session){$("appShell").classList.add("hidden");$("loginScreen").classList.remove("hidden");}});
  }
  async function showApp(){
    $("loginScreen").classList.add("hidden");$("appShell").classList.remove("hidden");
    await loadLatest();
    if(realtimeChannel)sb.removeChannel(realtimeChannel);
    realtimeChannel=sb.channel("meter-live-updates").on("postgres_changes",{event:"*",schema:"public",table:"meter_latest"},payload=>{
      const row=payload.new;if(!row?.meter_id)return;const i=latest.findIndex(x=>x.meter_id===row.meter_id);if(i<0)latest.push(row);else latest[i]=row;render();
      if(activeMeter===row.meter_id && !$("detailModal").classList.contains("hidden")){$("detailKpis").innerHTML="";loadHistory();}
    }).subscribe();
  }
  function closeDetails(){$("detailModal").classList.add("hidden");activeMeter=null;destroyCharts();}
  document.addEventListener("DOMContentLoaded",start);
})();