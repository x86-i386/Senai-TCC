const state={token:localStorage.getItem('urbanlink_token'),user:JSON.parse(localStorage.getItem('urbanlink_user')||'null'),dashboard:null,deliveries:[],vehicles:[],routes:[],simulations:[],users:[],notifications:[],currentView:'dashboard',maps:{},chart:null,edit:null};
const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
const labels={PENDENTE:'Pendente',EM_TRANSITO:'Em trânsito',ENTREGUE:'Entregue',ATRASADA:'Em atraso',CANCELADA:'Cancelada',DISPONIVEL:'Disponível',EM_ROTA:'Em rota',MANUTENCAO:'Manutenção',INATIVO:'Inativo',ATIVA:'Ativa',PLANEJADA:'Planejada',CONCLUIDA:'Concluída',ADMIN:'Administrador',MANAGER:'Gestor',OPERATOR:'Operador',VIEWER:'Visualização',BAIXA:'Baixa',MEDIA:'Média',ALTA:'Alta',URGENTE:'Urgente'};
const esc=v=>String(v??'').replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
const num=(v,d=0)=>Number(v||0).toLocaleString('pt-BR',{minimumFractionDigits:d,maximumFractionDigits:d});
const date=v=>v?new Date(v).toLocaleString('pt-BR',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'}):'—';
const icon=n=>`<svg aria-hidden="true"><use href="#i-${n}"/></svg>`;
const badge=s=>['ENTREGUE','DISPONIVEL','ATIVA'].includes(s)?'success':['ATRASADA','CANCELADA','MANUTENCAO','INATIVO'].includes(s)?'danger':['PENDENTE','ALTA','URGENTE'].includes(s)?'warning':'info';
const roleCapabilities={ADMIN:['users','fleet','deliveries','delete-deliveries','routes','simulations'],MANAGER:['fleet','deliveries','delete-deliveries','routes','simulations'],OPERATOR:['deliveries','routes'],VIEWER:[]};
const can=capability=>(roleCapabilities[state.user?.role]||[]).includes(capability);
function applyPermissions(){const rules=[['[data-action=new-delivery]','deliveries'],['[data-action=new-vehicle]','fleet'],['[data-action=new-user]','users'],['#add-stop','routes'],['#optimize-route','routes'],['#simulation-form','simulations']];rules.forEach(([selector,capability])=>$$(selector).forEach(el=>el.classList.toggle('hidden',!can(capability))));$$('.admin-only').forEach(el=>el.classList.toggle('hidden',!can('users')))}

function showOnly(id){['landing-view','login-view','app-view'].forEach(x=>$('#'+x).classList.toggle('hidden',x!==id));window.scrollTo(0,0)}
function openLogin(){history.pushState({},'', '/login');showOnly('login-view')}
function openLanding(){history.pushState({},'', '/');showOnly('landing-view')}
$$('[data-open-login]').forEach(b=>b.addEventListener('click',openLogin));$('[data-back-site]').addEventListener('click',openLanding);
$('#public-menu').addEventListener('click',()=>$('#site-header').classList.toggle('menu-open'));
$$('#site-header nav a').forEach(a=>a.addEventListener('click',()=>$('#site-header').classList.remove('menu-open')));
window.addEventListener('popstate',routePage);
function routePage(){if(location.pathname==='/app'&&state.token)showApp(false);else if(location.pathname==='/login')showOnly('login-view');else showOnly('landing-view')}

async function publicApi(path,options={}){const r=await fetch('/api'+path,{headers:{'Content-Type':'application/json',...(options.headers||{})},...options});const data=await r.json().catch(()=>({}));if(!r.ok)throw new Error(data.error||'Não foi possível concluir.');return data}
publicApi('/public/stats').then(s=>{Object.entries(s).forEach(([k,v])=>{const el=$(`[data-public-stat="${k}"]`);if(el)el.textContent=k==='onTimeRate'?`${num(v)}%`:k==='co2SavedKg'?`${num(v,1)} kg`:num(v)})}).catch(()=>{});
$('#quote-form').addEventListener('submit',async e=>{e.preventDefault();const toPoint=(select)=>{const [lat,lng]=select.value.split(',').map(Number);return{name:select.selectedOptions[0].textContent,lat,lng}};const button=e.currentTarget.querySelector('button');button.disabled=true;button.textContent='Calculando...';try{const q=await publicApi('/public/quote',{method:'POST',body:JSON.stringify({origin:toPoint($('#quote-origin')),destination:toPoint($('#quote-destination')),priority:$('#quote-priority').value})});$('#quote-time').textContent=`${q.durationMinutes} min`;$('#quote-distance').textContent=`${num(q.distanceKm,1)} km · emissão estimada ${num(q.co2Kg,2)} kg`;$('#quote-result').innerHTML=`Estimativa: <strong>R$ ${num(q.priceEstimate,2)}</strong> · ${esc(q.routeLabel)}`;}catch(err){$('#quote-result').textContent=err.message}finally{button.disabled=false;button.innerHTML=`Calcular rota ${icon('arrow')}`}});
const monitorText={route:['Rotas claras, decisões rápidas.','Visualize o caminho sugerido e alternativas em tempo real.'],update:['Cada movimento, no momento certo.','Status, previsão e ocorrências chegam à central sem ruído.'],eco:['Eficiência que aparece nos números.','Compare distância evitada, emissão e nível de serviço.']};
$$('[data-monitor]').forEach(b=>b.addEventListener('click',()=>{$$('[data-monitor]').forEach(x=>x.classList.remove('active'));b.classList.add('active');const [h,p]=monitorText[b.dataset.monitor];$('#monitor-detail').innerHTML=`<strong>${h}</strong><p>${p}</p>`}));
const observer=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting)e.target.classList.add('is-visible')}),{threshold:.12});$$('.reveal').forEach(el=>observer.observe(el));

async function api(path,options={}){const r=await fetch('/api'+path,{...options,headers:{'Content-Type':'application/json',Authorization:`Bearer ${state.token}`,...(options.headers||{})}});if(r.status===401){logout();throw new Error('Sua sessão expirou.')}if(r.status===204)return null;const data=await r.json().catch(()=>({}));if(!r.ok)throw new Error(data.error||'Não foi possível concluir.');return data}
function toast(message,type='success'){const el=$('#toast');el.textContent=message;el.style.background=type==='error'?'#b9474c':'#332b3d';el.classList.remove('hidden');clearTimeout(toast.timer);toast.timer=setTimeout(()=>el.classList.add('hidden'),3200)}
function readNotificationIds(){return new Set(JSON.parse(localStorage.getItem('urbanlink_read_notifications')||'[]'))}
function buildNotifications(deliveries){const read=readNotificationIds(),active=deliveries.filter(d=>d.status!=='ENTREGUE'&&d.status!=='CANCELADA');state.notifications=active.map(d=>({id:`delivery-${d.id}-${d.status}`,deliveryId:d.id,title:d.status==='ATRASADA'?`${d.code} está atrasada`:d.status==='PENDENTE'?`${d.code} aguarda saída`:`${d.code} está em trânsito`,message:`${d.recipient} · ${d.address}`,tone:d.status==='ATRASADA'?'danger':d.status==='PENDENTE'?'warning':'info',read:read.has(`delivery-${d.id}-${d.status}`)}));renderNotifications()}
function renderNotifications(){const unread=state.notifications.filter(n=>!n.read).length,count=$('#notifications-count');count.textContent=unread;count.classList.toggle('hidden',unread===0);$('#notifications-list').innerHTML=state.notifications.length?state.notifications.map(n=>`<button class="notification-item ${n.tone} ${n.read?'read':''}" data-notification="${n.id}" data-delivery="${n.deliveryId}"><i></i><span><strong>${esc(n.title)}</strong><small>${esc(n.message)}</small></span></button>`).join(''):'<p class="notification-empty">Nenhuma ocorrência nova.</p>'}
function saveNotifications(){const ids=state.notifications.filter(n=>n.read).map(n=>n.id);localStorage.setItem('urbanlink_read_notifications',JSON.stringify(ids));renderNotifications()}
$('#notifications-button').addEventListener('click',()=>{const panel=$('#notifications-panel'),opening=panel.classList.contains('hidden');panel.classList.toggle('hidden');$('#notifications-button').setAttribute('aria-expanded',String(opening))});
$('#notifications-read-all').addEventListener('click',()=>{state.notifications.forEach(n=>n.read=true);saveNotifications();toast('Notificações marcadas como lidas.')});
$('#notifications-list').addEventListener('click',e=>{const item=e.target.closest('[data-notification]');if(!item)return;const notification=state.notifications.find(n=>n.id===item.dataset.notification);if(notification){notification.read=true;saveNotifications()}$('#notifications-panel').classList.add('hidden');$('#notifications-button').setAttribute('aria-expanded','false');openDelivery(Number(item.dataset.delivery))});
document.addEventListener('click',e=>{if(!e.target.closest('.notification-wrap')){$('#notifications-panel').classList.add('hidden');$('#notifications-button').setAttribute('aria-expanded','false')}});
$('#login-form').addEventListener('submit',async e=>{e.preventDefault();const button=e.currentTarget.querySelector('button');button.disabled=true;button.textContent='Entrando...';try{const data=await publicApi('/auth/login',{method:'POST',body:JSON.stringify({email:$('#login-email').value,password:$('#login-password').value})});state.token=data.token;state.user=data.user;localStorage.setItem('urbanlink_token',data.token);localStorage.setItem('urbanlink_user',JSON.stringify(data.user));history.pushState({},'', '/app');showApp(false)}catch(err){toast(err.message,'error')}finally{button.disabled=false;button.innerHTML=`Entrar na plataforma ${icon('arrow')}`}});
function logout(){state.token=null;state.user=null;localStorage.removeItem('urbanlink_token');localStorage.removeItem('urbanlink_user');history.pushState({},'', '/');showOnly('landing-view')}
$('#logout-button').addEventListener('click',logout);
async function showApp(push=true){if(push)history.pushState({},'', '/app');showOnly('app-view');try{const session=await api('/auth/me');state.user=session.user;localStorage.setItem('urbanlink_user',JSON.stringify(state.user))}catch(_error){return}const initials=state.user.name.split(' ').slice(0,2).map(x=>x[0]).join('');$('#user-initials').textContent=initials;$('#user-name').textContent=state.user.name;$('#user-role').textContent=labels[state.user.role];applyPermissions();navigate('dashboard')}

const viewMeta={dashboard:['CENTRAL DE OPERAÇÕES','Visão geral'],deliveries:['OPERAÇÃO','Entregas'],vehicles:['GESTÃO DE RECURSOS','Frota conectada'],routes:['OTIMIZAÇÃO','Rotas inteligentes'],simulations:['ANÁLISE DE CENÁRIOS','Simulações'],users:['ADMINISTRAÇÃO','Equipe']};
async function navigate(view){if(view==='users'&&!can('users')){toast('Seu perfil não permite acessar a gestão de usuários.','error');return}state.currentView=view;$$('.app-view').forEach(x=>x.classList.toggle('active',x.id===`view-${view}`));$$('.nav-item[data-view]').forEach(x=>x.classList.toggle('active',x.dataset.view===view));[$('#page-eyebrow').textContent,$('#page-title').textContent]=viewMeta[view];$('#sidebar').classList.remove('open');applyPermissions();({dashboard:loadDashboard,deliveries:loadDeliveries,vehicles:loadVehicles,routes:loadRoutes,simulations:loadSimulations,users:loadUsers}[view]||(()=>{}))()}
$$('[data-view]').forEach(b=>b.addEventListener('click',()=>navigate(b.dataset.view)));$$('[data-go]').forEach(b=>b.addEventListener('click',()=>navigate(b.dataset.go)));$('#sidebar-open').addEventListener('click',()=>$('#sidebar').classList.add('open'));$('#sidebar-close').addEventListener('click',()=>$('#sidebar').classList.remove('open'));

function marker(color){return L.divIcon({className:'',html:`<span style="display:block;width:17px;height:17px;border-radius:50% 50% 50% 8%;transform:rotate(-45deg);background:${color};border:3px solid white;box-shadow:0 3px 8px #3458"></span>`,iconSize:[22,22]})}
function map(id, center = [-23.56,-46.66], zoom = 12) {
  state.maps[id]?.remove();
  const m = L.map(id, {zoomControl:false, minZoom:4, maxZoom:18, zoomAnimation:false, fadeAnimation:false}).setView(center, zoom);
  const status = L.control({position:'topleft'});
  status.onAdd = () => {
    const notice = L.DomUtil.create('div', 'map-tile-notice');
    notice.setAttribute('role', 'status');
    notice.hidden = true;
    notice.textContent = 'Parte do mapa demorou a carregar. Mova o mapa ou ajuste o zoom.';
    return notice;
  };
  status.addTo(m);
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', {
    maxZoom:18, attribution:'Tiles &copy; Esri'
  }).on('loading', () => { status.getContainer().hidden = true; })
    .on('tileerror', () => { status.getContainer().hidden = false; })
    .addTo(m);
  L.control.zoom({position:'bottomright'}).addTo(m);
  state.maps[id] = m;
  requestAnimationFrame(() => { if (state.maps[id] === m) m.invalidateSize(); });
  return m;
}
async function loadDashboard(){try{const [dash,deliveries,vehicles]=await Promise.all([api('/dashboard'),api('/deliveries'),api('/vehicles')]);state.dashboard=dash;state.deliveries=deliveries.data;state.vehicles=vehicles.data;buildNotifications(state.deliveries);$('#today-label').textContent=new Intl.DateTimeFormat('pt-BR',{weekday:'long',day:'numeric',month:'long'}).format(new Date()).toUpperCase();const cards=[['Entregas ativas',dash.deliveries.active,`${dash.deliveries.onTimeRate}% no prazo`,'#e8f5fb'],['Concluídas',dash.deliveries.delivered,'hoje na operação','#e8f8f4'],['Veículos em rota',dash.vehicles.active,`${dash.vehicles.available} disponíveis`,'#fff5db'],['Rotas ativas',dash.routes.active,`${num(dash.routes.distanceKm,1)} km mapeados`,'#f2edf6']];$('#kpi-grid').innerHTML=cards.map(c=>`<article class="kpi-card" style="--tint:${c[3]}"><span>${c[0]}</span><strong>${num(c[1])}</strong><small>${c[2]}</small></article>`).join('');$('#recent-deliveries').innerHTML=dash.recentDeliveries.map(d=>`<button class="delivery-item" onclick="openDelivery(${d.id})" style="border-left:0;border-right:0;border-top:0;background:transparent;text-align:left;width:100%;cursor:pointer"><span class="delivery-icon">${icon('box')}</span><span><strong>${esc(d.recipient)}</strong><small>${esc(d.code)} · ${date(d.scheduled_at)}</small></span><span class="badge badge--${badge(d.status)}">${labels[d.status]}</span></button>`).join('');$('#co2-value').textContent=num(dash.sustainability.co2SavedKg,1);$('#eco-progress').value=dash.sustainability.co2SavedKg;$('#sidebar-co2').textContent=`${num(dash.sustainability.co2SavedKg,1)} kg de CO₂ evitados`;const m=map('dashboard-map');const points=state.deliveries.filter(d=>d.latitude&&d.longitude);points.forEach(d=>L.marker([d.latitude,d.longitude],{icon:marker(d.status==='ATRASADA'?'#e15d60':d.status==='ENTREGUE'?'#ffb51b':'#147fbd')}).bindPopup(`<strong>${esc(d.code)}</strong><br>${esc(d.recipient)}`).addTo(m));if(points.length)m.fitBounds(points.map(d=>[d.latitude,d.longitude]),{padding:[35,35]});renderChart()}catch(err){toast(err.message,'error')}}
function renderChart(){if(state.chart)state.chart.destroy();state.chart=new Chart($('#performance-chart'),{type:'line',data:{labels:['Seg','Ter','Qua','Qui','Sex','Sáb','Dom'],datasets:[{data:[18,24,21,32,37,31,44],borderColor:'#147fbd',backgroundColor:'rgba(20,127,189,.1)',fill:true,tension:.42,pointRadius:3,pointBackgroundColor:'#16c8bd'}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false}},scales:{x:{grid:{display:false}},y:{beginAtZero:true,border:{display:false},grid:{color:'#efefec'}}}}})}

async function loadDeliveries(){try{const [d,v]=await Promise.all([api('/deliveries'),api('/vehicles')]);state.deliveries=d.data;state.vehicles=v.data;const counts={Todas:state.deliveries.length,'Em trânsito':state.deliveries.filter(x=>x.status==='EM_TRANSITO').length,'Em atraso':state.deliveries.filter(x=>x.status==='ATRASADA').length,Entregues:state.deliveries.filter(x=>x.status==='ENTREGUE').length};$('#delivery-summary').innerHTML=Object.entries(counts).map(([k,v])=>`<div class="summary-item"><span>${k}</span><strong>${v}</strong></div>`).join('');renderDeliveries()}catch(err){toast(err.message,'error')}}
function renderDeliveries(){const term=$('#delivery-search').value.toLowerCase(),filter=$('#delivery-filter').value;const rows=state.deliveries.filter(d=>(!filter||d.status===filter)&&[d.code,d.recipient,d.address].join(' ').toLowerCase().includes(term));$('#deliveries-table').innerHTML=rows.map(d=>{const v=state.vehicles.find(x=>x.id===d.vehicle_id),edit=can('deliveries')?`<button onclick="openEntityModal('deliveries',${d.id})">Editar</button>`:'';return`<tr><td><button class="text-link" onclick="openDelivery(${d.id})"><strong>${esc(d.code)}</strong></button><br><small>${date(d.scheduled_at)}</small></td><td><strong>${esc(d.recipient)}</strong><br><small>${esc(d.address)}</small></td><td><span class="badge badge--${badge(d.priority)}">${labels[d.priority]}</span></td><td><span class="badge badge--${badge(d.status)}">${labels[d.status]}</span></td><td>${v?esc(v.plate):'Não atribuído'}</td><td><div class="row-actions"><button onclick="openDelivery(${d.id})">Detalhes</button>${edit}</div></td></tr>`}).join('')||'<tr><td colspan="6">Nenhuma entrega encontrada.</td></tr>'}
$('#delivery-search').addEventListener('input',renderDeliveries);$('#delivery-filter').addEventListener('change',renderDeliveries);
$('#export-link').addEventListener('click',async e=>{e.preventDefault();const button=e.currentTarget,previous=button.textContent;button.setAttribute('aria-disabled','true');button.textContent='Gerando CSV...';try{const response=await fetch('/api/reports/deliveries.csv',{headers:{Authorization:`Bearer ${state.token}`}});if(!response.ok)throw new Error('Não foi possível gerar o relatório.');const blob=await response.blob(),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=`urbanlink-entregas-${new Date().toISOString().slice(0,10)}.csv`;link.style.display='none';document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),3000);toast('Relatório CSV baixado com sucesso.')}catch(err){toast(err.message,'error')}finally{button.removeAttribute('aria-disabled');button.textContent=previous}});
function allowed(status){return{PENDENTE:['EM_TRANSITO','CANCELADA'],EM_TRANSITO:['ENTREGUE','ATRASADA','CANCELADA'],ATRASADA:['EM_TRANSITO','ENTREGUE','CANCELADA'],ENTREGUE:[],CANCELADA:[]}[status]||[]}
function openDelivery(id){const d=state.deliveries.find(x=>x.id===Number(id));if(!d)return;const v=state.vehicles.find(x=>x.id===d.vehicle_id),actions=can('deliveries')?allowed(d.status):[];$('#drawer-content').innerHTML=`<span class="section-label">DETALHES DA ENTREGA</span><h2 style="font-size:42px;margin:12px 0">${esc(d.code)}</h2><span class="badge badge--${badge(d.status)}">${labels[d.status]}</span><h3 style="margin-top:28px">${esc(d.recipient)}</h3><p style="color:var(--muted)">${esc(d.address)}</p><div class="timeline"><div><strong>Solicitação criada</strong><small style="display:block;color:var(--muted)">${date(d.created_at)}</small></div><div><strong>Programada para coleta</strong><small style="display:block;color:var(--muted)">${date(d.scheduled_at)}</small></div><div><strong>${d.status==='ENTREGUE'?'Entrega confirmada':'Status atual: '+labels[d.status]}</strong><small style="display:block;color:var(--muted)">${v?`${esc(v.model)} · ${esc(v.plate)}`:'Aguardando veículo'}</small></div></div><p><strong>Observações</strong><br><span style="color:var(--muted)">${esc(d.notes||'Sem observações')}</span></p><div class="drawer-actions">${actions.map(s=>`<button class="button ${s==='CANCELADA'?'button--outline':'button--blue'}" onclick="changeDeliveryStatus(${d.id},'${s}')">${labels[s]}</button>`).join('')}</div>`;$('#delivery-drawer').classList.add('open');$('#delivery-drawer').setAttribute('aria-hidden','false')}
window.openDelivery=openDelivery;$('.drawer-close').addEventListener('click',()=>{$('#delivery-drawer').classList.remove('open');$('#delivery-drawer').setAttribute('aria-hidden','true')});
async function changeDeliveryStatus(id,status){if(!can('deliveries'))return toast('Seu perfil possui acesso somente para consulta.','error');try{await api(`/deliveries/${id}/status`,{method:'PATCH',body:JSON.stringify({status})});toast(`Entrega atualizada para ${labels[status]}.`);$('#delivery-drawer').classList.remove('open');await loadDeliveries()}catch(err){toast(err.message,'error')}}window.changeDeliveryStatus=changeDeliveryStatus;

async function loadVehicles(){try{state.vehicles=(await api('/vehicles')).data;const summary={Total:state.vehicles.length,'Em rota':state.vehicles.filter(x=>x.status==='EM_ROTA').length,Disponíveis:state.vehicles.filter(x=>x.status==='DISPONIVEL').length,'Baixa emissão':state.vehicles.filter(x=>['ELETRICO','BICICLETA'].includes(x.type)).length};$('#fleet-summary').innerHTML=Object.entries(summary).map(([k,v])=>`<div class="summary-item"><span>${k}</span><strong>${v}</strong></div>`).join('');$('#vehicles-grid').innerHTML=state.vehicles.map(v=>`<article class="vehicle-card"><div class="vehicle-visual">${icon('truck')}</div><div class="vehicle-top"><span class="section-label">${esc(v.type)}</span><span class="badge badge--${badge(v.status)}">${labels[v.status]}</span></div><h3>${esc(v.model)}</h3><p>${esc(v.plate)} · ${esc(v.driver_name||'Sem condutor')}</p><div class="vehicle-stats"><div><small>Capacidade</small><strong>${num(v.capacity_kg)} kg</strong></div><div><small>Energia</small><strong>${['ELETRICO','BICICLETA'].includes(v.type)?'Baixa emissão':'Combustão'}</strong></div></div>${can('fleet')?`<div class="row-actions" style="margin-top:18px"><button onclick="openEntityModal('vehicles',${v.id})">Editar</button><button onclick="deleteEntity('vehicles',${v.id})">Excluir</button></div>`:''}</article>`).join('')}catch(err){toast(err.message,'error')}}

const cepRequests = new WeakMap();
const cepDigits = (value) => value.replace(/\D/g, '');
const hasCoordinates = (location) => Number.isFinite(location?.latitude) && Number.isFinite(location?.longitude);

async function completeCepCoordinates(location) {
  if (hasCoordinates(location) || location.precision !== 'unavailable') return location;
  try {
    const response = await fetch(`https://cep.awesomeapi.com.br/json/${location.cep}`, {
      signal:AbortSignal.timeout(3000), credentials:'omit', referrerPolicy:'no-referrer'
    });
    if (!response.ok) return location;
    const point = await response.json();
    const name = (value) => String(value ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().toLowerCase();
    if (point.cep !== location.cep || point.state !== location.state || name(point.city) !== name(location.city) ||
        (location.street && name(point.address) !== name(location.street))) return location;
    const number = (value) => typeof value === 'number' || (typeof value === 'string' && value.trim()) ? Number(value) : NaN;
    const lat = number(point.lat);
    const lng = number(point.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -34 || lat > 6 || lng < -74 || lng > -28) return location;
    return {...location, latitude:lat, longitude:lng, precision:location.street ? 'cep' : 'street'};
  } catch (_error) {
    return location;
  }
}

function lookupCepInput(input) {
  const digits = cepDigits(input.value);
  if (digits.length !== 8) throw new Error('Informe um CEP válido com 8 números.');
  const previous = cepRequests.get(input);
  if (previous?.cep === digits) return previous.promise;
  const request = {cep:digits};
  input.classList.add('is-loading');
  request.promise = api(`/geocoding/cep/${digits}`).then(completeCepCoordinates).then((location) => {
    if (cepRequests.get(input) !== request || cepDigits(input.value) !== digits || !input.isConnected) {
      throw new DOMException('O CEP foi alterado durante a consulta.', 'AbortError');
    }
    if (!hasCoordinates(location)) cepRequests.delete(input);
    return location;
  }).catch((error) => {
    if (cepRequests.get(input) === request) cepRequests.delete(input);
    throw error;
  }).finally(() => {
    const current = cepRequests.get(input);
    if (!current || current === request) input.classList.remove('is-loading');
  });
  cepRequests.set(input, request);
  return request.promise;
}

function reportCepError(error) {
  if (error.name !== 'AbortError') toast(error.message, 'error');
}

async function routePoint(cepInput, nameInput) {
  const location = await lookupCepInput(cepInput);
  if (!nameInput.value.trim()) nameInput.value = location.address;
  return {name:nameInput.value, cep:location.cep, lat:location.latitude, lng:location.longitude, precision:location.precision, geocoder:location.geocoder};
}

function bindCep(cepInput, onChange, onLookup) {
  cepInput.addEventListener('input', () => {
    cepInput.value = formatCep(cepInput.value);
    cepRequests.delete(cepInput);
    cepInput.classList.remove('is-loading');
    onChange();
  });
  cepInput.addEventListener('blur', () => {
    if (cepDigits(cepInput.value).length === 8) onLookup().catch(reportCepError);
  });
}

function bindRouteCep(cepInput, nameInput) {
  bindCep(cepInput, () => { nameInput.value = ''; }, () => routePoint(cepInput, nameInput));
}

const routeOrigin = [$('#route-origin-cep'), $('#route-origin-name')];
const routeDestination = [$('#route-destination-cep'), $('#route-destination-name')];
bindRouteCep(...routeOrigin);
bindRouteCep(...routeDestination);

async function loadRoutes() {
  try {
    if (state.maps['route-map']) state.maps['route-map'].invalidateSize();
    else map('route-map', [-23.557, -46.66], 13);
    if (can('routes') && !routeOrigin[1].value && cepDigits(routeOrigin[0].value).length === 8) {
      await routePoint(...routeOrigin);
    }
  } catch (error) { reportCepError(error); }
}

function addStop() {
  if ($$('.stop-row').length >= 10) return toast('Adicione até 10 paradas.', 'error');
  const row = document.createElement('div');
  row.className = 'stop-row';
  row.innerHTML = '<input class="stop-cep" inputmode="numeric" autocomplete="postal-code" placeholder="CEP da parada" aria-label="CEP da parada"><input class="stop-name" placeholder="Nome ou endereço automático" aria-label="Nome da parada"><button type="button" aria-label="Remover parada">×</button>';
  $('#route-stops').append(row);
  bindRouteCep($('.stop-cep', row), $('.stop-name', row));
  row.querySelector('button').onclick = () => row.remove();
}

function routeDuration(minutes) {
  if (minutes == null) return '—';
  const hours = Math.floor(minutes / 60);
  const remaining = minutes % 60;
  if (!hours) return `${remaining} min`;
  return remaining ? `${hours} h ${remaining} min` : `${hours} h`;
}

$('#add-stop').addEventListener('click', () => { if (can('routes')) addStop(); });
$('#optimize-route').addEventListener('click', async () => {
  if (!can('routes')) return toast('Seu perfil não permite calcular rotas.', 'error');
  const button = $('#optimize-route');
  const result = $('#route-result');
  const rows = $$('.stop-row').filter((row) => $('.stop-cep', row).value.trim() || $('.stop-name', row).value.trim());
  const inputs = [routeOrigin, ...rows.map((row) => [$('.stop-cep', row), $('.stop-name', row)]), routeDestination];
  const controls = [...$$('#view-routes input, #route-stops button'), $('#add-stop'), button];
  controls.forEach((control) => { control.disabled = true; });
  button.textContent = 'Consultando CEPs...';
  result.classList.add('hidden');
  try {
    const [origin, ...points] = await Promise.all(inputs.map((fields) => routePoint(...fields)));
    const missing = [origin, ...points].find((point) => !Number.isFinite(point.lat) || !Number.isFinite(point.lng));
    if (missing) return toast(`Encontrei o endereço do CEP ${formatCep(missing.cep)}, mas o mapa está sem localização. Tente novamente em instantes.`, 'error');
    const destination = points.pop();
    button.textContent = 'Calculando pelas ruas...';
    const route = await api('/optimization/route', {
      method:'POST',
      body:JSON.stringify({origin, destination, stops:points, options:{averageSpeed:29, serviceMinutes:7, slaMinutes:180}})
    });
    const real = route.routingMode === 'road';
    const m = map('route-map', [origin.lat, origin.lng], 13);
    const routePoints = [origin, ...route.orderedStops];
    const approximate = routePoints.some((point) => point.precision === 'street');
    const metric = (value, unit, digits = 0) => value == null ? '—' : `${num(value, digits)} ${unit}`;
    const comparison = route.comparison;
    const preferred = comparison?.selectedOrder === 'alternative' ? 'Alternativa recomendada' : 'Ordem informada recomendada';
    const extraDistance = comparison && comparison.selectedOrder === 'original'
      ? comparison.alternativeDistanceKm - route.baselineDistanceKm : 0;
    const comparisonNote = {
      'same-order': rows.length <= 1 ? 'Com até uma parada, a sequência é fixa e a economia fica em zero.' : 'A sequência sugerida coincide com a ordem informada.',
      unavailable:'O roteador não conseguiu comparar as duas sequências. Os valores de economia estão indisponíveis.',
      road: comparison ? '' : `Na ordem informada: ${metric(route.baselineDistanceKm, 'km', 2)} e ${routeDuration(route.baselineDurationMinutes)}.`,
      estimated:`Na ordem informada, em linha reta: ${metric(route.baselineDistanceKm, 'km', 2)} e ${routeDuration(route.baselineDurationMinutes)} estimados.`
    }[route.comparisonMode];
    result.innerHTML = `<h4>Sequência do trajeto</h4><p class="route-mode">${real ? 'Rota pelas ruas · OSRM' : 'Roteador indisponível. Exibindo estimativas em linha reta.'}</p>
      ${approximate ? '<p class="route-mode">Alguns pontos são aproximados pelo logradouro.</p>' : ''}
      <ol>${route.orderedStops.map((stop, index) => `<li><button type="button" class="text-link route-stop-focus" data-route-stop="${index + 1}">${esc(stop.name)}</button> <small>${num(stop.legDistanceKm, 1)} km</small></li>`).join('')}</ol>
      <div class="route-metrics">
        <div><small>Distância</small><strong>${metric(route.distanceKm, 'km', 2)}</strong></div>
        <div><small>Tempo estimado</small><strong>${routeDuration(route.durationMinutes)}</strong></div>
        <div><small>Distância economizada</small><strong>${metric(route.savedDistanceKm, 'km', 2)}</strong></div>
        <div><small>Tempo economizado</small><strong>${routeDuration(route.savedMinutes)}</strong></div>
        <div><small>CO₂ total estimado</small><strong>${metric(route.estimatedCo2Kg, 'kg', 2)}</strong></div>
        <div><small>CO₂ evitado estimado</small><strong>${metric(route.co2SavedKg, 'kg', 2)}</strong></div>
      </div>
      ${comparison ? `<div class="route-comparison">
        <strong>${preferred}</strong>
        <p>Na ordem informada: ${metric(route.baselineDistanceKm, 'km', 2)} · ${routeDuration(route.baselineDurationMinutes)}</p>
        <p>Na ordem alternativa: ${metric(comparison.alternativeDistanceKm, 'km', 2)} · ${routeDuration(comparison.alternativeDurationMinutes)} · ${metric(comparison.alternativeEstimatedCo2Kg, 'kg', 2)} de CO₂ estimado</p>
        ${extraDistance > 0 ? `<p>A alternativa acrescenta ${metric(extraDistance, 'km', 2)} ao trajeto. Por isso a economia sobre a ordem informada é zero.</p>` : ''}
      </div>` : ''}
      ${comparisonNote ? `<p class="route-mode">${comparisonNote}</p>` : ''}`;
    result.classList.remove('hidden');
    const markers = routePoints.map(({lat, lng}) => [lat, lng]);
    if (real) {
      L.polyline(route.geometry, {color:'#16c8bd', weight:6, opacity:.92}).addTo(m);
      m.attributionControl.addAttribution('<a href="https://project-osrm.org/">OSRM</a> · &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>');
    }
    if (routePoints.some((point) => point.geocoder === 'photon')) {
      m.attributionControl.addAttribution('<a href="https://photon.komoot.io/">Photon</a> · &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>');
    }
    const pins = routePoints.map((point, index) => {
      const label = index === 0 ? 'Origem' : index === markers.length - 1 ? 'Destino' : `Parada ${index}`;
      return L.marker(markers[index], {icon:marker(index ? '#16c8bd' : '#147fbd')}).bindPopup(`<strong>${label}</strong><br>${esc(point.name)}`).addTo(m);
    });
    $$('[data-route-stop]', result).forEach((stopButton) => {
      stopButton.addEventListener('click', () => {
        const pin = pins[Number(stopButton.dataset.routeStop)];
        m.getContainer().scrollIntoView({block:'nearest'});
        m.setView(pin.getLatLng(), 15);
        pin.openPopup();
      });
    });
    const bounds = L.latLngBounds(markers);
    if (real) route.geometry.forEach((point) => bounds.extend(point));
    const fit = () => m.invalidateSize({pan:false}).fitBounds(bounds, {padding:[24,24], maxZoom:16, animate:false});
    const fitButton = $('#fit-route-map');
    fitButton.classList.remove('hidden');
    fitButton.onclick = fit;
    requestAnimationFrame(() => { if (m.getContainer().clientWidth) fit(); });
  } catch (error) { reportCepError(error); }
  finally {
    controls.forEach((control) => { control.disabled = false; });
    button.textContent = 'Otimizar rota';
  }
});

async function loadSimulations(){try{state.simulations=(await api('/simulations')).data;renderSimulations()}catch(err){toast(err.message,'error')}}
function renderSimulations(){$('#simulations-table').innerHTML=state.simulations.map(s=>`<tr><td><strong>${esc(s.name)}</strong><br><small>${date(s.created_at)}</small></td><td>${num(s.distance_km,1)} km</td><td>${s.duration_minutes} min</td><td>R$ ${num(s.cost_estimate,2)}</td><td><span class="badge badge--${s.service_level>=85?'success':'warning'}">${num(s.service_level)}%</span></td></tr>`).join('')||'<tr><td colspan="5">Nenhuma simulação salva.</td></tr>'}
const trafficRange=$('#simulation-form [name=traffic]');
function paintTrafficRange(input){const progress=((Number(input.value)-Number(input.min))/(Number(input.max)-Number(input.min)))*100;input.style.setProperty('--range-progress',`${progress}%`);$('#traffic-output').textContent=`${input.value.replace('.',',')}×`}
paintTrafficRange(trafficRange);trafficRange.addEventListener('input',e=>paintTrafficRange(e.target));$('#simulation-form').addEventListener('submit',async e=>{e.preventDefault();try{const r=await api('/simulations/run',{method:'POST',body:JSON.stringify(Object.fromEntries(new FormData(e.currentTarget)))});$('#simulation-result').innerHTML=`<div><span class="section-label">RESULTADO DO CENÁRIO</span><h2 style="font-size:40px;margin:12px 0">${esc(r.name)}</h2><p style="color:var(--muted)">Previsão com a demanda, trânsito e frota informados.</p><div class="simulation-metrics"><div><small>Distância</small><strong>${num(r.distance_km,1)} km</strong></div><div><small>Duração</small><strong>${r.duration_minutes} min</strong></div><div><small>Custo</small><strong>R$ ${num(r.cost_estimate,2)}</strong></div><div><small>Nível de serviço</small><strong>${num(r.service_level)}%</strong></div></div></div>`;await loadSimulations();toast('Cenário executado e salvo.')}catch(err){toast(err.message,'error')}});
async function loadUsers(){try{state.users=(await api('/users')).data;$('#users-table').innerHTML=state.users.map(u=>`<tr><td><strong>${esc(u.name)}</strong></td><td>${esc(u.email)}</td><td><span class="badge badge--info">${labels[u.role]}</span></td><td><span class="badge badge--${u.active?'success':'danger'}">${u.active?'Ativo':'Inativo'}</span></td><td><div class="row-actions"><button onclick="openEntityModal('users',${u.id})">Editar</button><button onclick="deleteEntity('users',${u.id})">Excluir</button></div></td></tr>`).join('')}catch(err){toast(err.message,'error')}}

const defs={deliveries:[['recipient','Destinatário','text'],['cep','CEP','text'],['address','Endereço','text','full'],['priority','Prioridade','select',['BAIXA','MEDIA','ALTA','URGENTE']],['status','Status','select',['PENDENTE','EM_TRANSITO','ENTREGUE','ATRASADA','CANCELADA']],['vehicle_id','Veículo','vehicle'],['scheduled_at','Agendamento','datetime-local'],['notes','Observações','textarea','full']],vehicles:[['plate','Placa','text'],['model','Modelo','text'],['type','Tipo','select',['ELETRICO','UTILITARIO','CAMINHAO','MOTO','BICICLETA']],['capacity_kg','Capacidade kg','number'],['status','Status','select',['DISPONIVEL','EM_ROTA','MANUTENCAO','INATIVO']],['driver_name','Condutor','text'],['cep','CEP','text'],['location_name','Localização','readonly','full']],users:[['name','Nome','text'],['email','E-mail','email'],['password','Senha','password'],['role','Perfil','select',['ADMIN','MANAGER','OPERATOR','VIEWER']],['active','Status','select',[['1','Ativo'],['0','Inativo']]]]};
function field([name,label,type,optsOrClass,maybeClass],d){const cls=(['textarea','readonly'].includes(type)?optsOrClass:maybeClass)||'';let c;if(type==='select'){const opts=optsOrClass.map(x=>Array.isArray(x)?x:[x,labels[x]||x]);c=`<select name="${name}">${opts.map(([v,l])=>`<option value="${v}" ${String(d[name]??'')===String(v)?'selected':''}>${l}</option>`).join('')}</select>`}else if(type==='vehicle')c=`<select name="${name}"><option value="">Sem veículo</option>${state.vehicles.map(v=>`<option value="${v.id}" ${d[name]===v.id?'selected':''}>${esc(v.plate)} — ${esc(v.model)}</option>`).join('')}</select>`;else if(type==='textarea')c=`<textarea name="${name}" rows="3">${esc(d[name]||'')}</textarea>`;else if(type==='readonly')c=`<input name="${name}" value="${esc(d[name]||'')}" readonly>`;else{let value=d[name]??'';if(type==='datetime-local'&&value)value=new Date(value).toISOString().slice(0,16);c=`<input name="${name}" type="${type}" value="${esc(value)}" ${type==='number'?'step="any"':''}>`}return`<label class="${cls}">${label}${c}</label>`}
function formatCep(value){const digits=String(value||'').replace(/\D/g,'').slice(0,8);return digits.length>5?`${digits.slice(0,5)}-${digits.slice(5)}`:digits}
async function fillAddressFromCep(input, address) {
  const location = await lookupCepInput(input);
  if ($('#entity-modal').open && !address.value.trim()) address.value = location.address;
  address.title = location.precision === 'street' ? 'Localização aproximada pelo logradouro.' : '';
  return location;
}

async function openEntityModal(resource, id = null) {
  try {
    if (resource === 'deliveries' && !state.vehicles.length) state.vehicles = (await api('/vehicles')).data;
    const data = id ? await api(`/${resource}/${id}`) : {};
    state.edit = {resource, id, data};
    $('#modal-eyebrow').textContent = id ? 'EDIÇÃO' : 'NOVO CADASTRO';
    $('#modal-title').textContent = {
      deliveries:id ? 'Editar entrega' : 'Nova entrega',
      vehicles:id ? 'Editar veículo' : 'Novo veículo',
      users:id ? 'Editar usuário' : 'Novo usuário'
    }[resource];
    $('#modal-fields').innerHTML = defs[resource].map((definition) => field(definition, data)).join('');
    const cep = $('#modal-fields [name=cep]');
    if (cep) {
      cep.value = formatCep(cep.value);
      cep.placeholder = '00000-000';
      cep.inputMode = 'numeric';
      cep.autocomplete = 'postal-code';
      const target = $('#modal-fields [name=address],#modal-fields [name=location_name]');
      target.placeholder = resource === 'deliveries' ? 'Preenchido pelo CEP; acrescente o número' : 'Preenchido automaticamente pelo CEP';
      bindCep(cep, () => { target.value = ''; target.title = ''; }, () => fillAddressFromCep(cep, target));
    }
    $('#modal-error').classList.add('hidden');
    $('#entity-modal').showModal();
  } catch (error) { toast(error.message, 'error'); }
}
window.openEntityModal = openEntityModal;
$('#modal-close').addEventListener('click',()=>$('#entity-modal').close());$('#modal-cancel').addEventListener('click',()=>$('#entity-modal').close());$$('[data-action=new-delivery]').forEach(b=>b.addEventListener('click',()=>openEntityModal('deliveries')));$('[data-action=new-vehicle]').addEventListener('click',()=>openEntityModal('vehicles'));$('[data-action=new-user]').addEventListener('click',()=>openEntityModal('users'));
$('#entity-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const formElement = event.currentTarget;
  const submit = formElement.querySelector('[type=submit]');
  const edit = state.edit;
  const errorMessage = $('#modal-error');
  submit.disabled = true;
  errorMessage.classList.add('hidden');
  try {
    const cep = formElement.elements.namedItem('cep');
    let location;
    if (cep) {
      const target = formElement.elements.namedItem(edit.resource === 'deliveries' ? 'address' : 'location_name');
      const digits = cepDigits(cep.value);
      if (digits && (!edit.id || digits !== cepDigits(edit.data.cep || ''))) location = await fillAddressFromCep(cep, target);
      else if (!edit.id || (!digits && edit.data.cep)) throw new Error('Informe o CEP para localizar o registro no mapa.');
    }
    if (edit !== state.edit || !$('#entity-modal').open) return;
    const form = Object.fromEntries(new FormData(formElement));
    for (const key of Object.keys(form)) {
      if (form[key] === '') form[key] = null;
    }
    if (edit.resource === 'users' && !form.password) delete form.password;
    if (cep) {
      delete form.location_name;
      if (location) {
        if (!hasCoordinates(location)) throw new Error('O endereço foi encontrado, mas o mapa está sem localização. Tente salvar novamente em instantes.');
        form.cep = formatCep(location.cep);
        form.latitude = location.latitude;
        form.longitude = location.longitude;
      }
    }
    await api(`/${edit.resource}${edit.id ? `/${edit.id}` : ''}`, {
      method:edit.id ? 'PUT' : 'POST',
      body:JSON.stringify(form)
    });
    if (edit === state.edit) $('#entity-modal').close();
    toast('Registro salvo com sucesso.');
    navigate(state.currentView);
  } catch (error) {
    if (error.name === 'AbortError' || edit !== state.edit) return;
    errorMessage.textContent = error.message;
    errorMessage.classList.remove('hidden');
  } finally { submit.disabled = false; }
});
async function deleteEntity(resource,id){if(!confirm('Tem certeza que deseja excluir este registro?'))return;try{await api(`/${resource}/${id}`,{method:'DELETE'});toast('Registro excluído.');navigate(state.currentView)}catch(err){toast(err.message,'error')}}window.deleteEntity=deleteEntity;
routePage();
