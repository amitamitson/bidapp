const setupSection = document.getElementById('setup');
const auctionSection = document.getElementById('auction');
const roomCodeInput = document.getElementById('roomCodeInput');
const myNameInput = document.getElementById('myNameInput');
const propertiesInput = document.getElementById('propertiesInput');
const budgetInput = document.getElementById('budgetInput');
const incrementInput = document.getElementById('incrementInput');
const joinRoomInput = document.getElementById('joinRoomInput');
const createBtn = document.getElementById('createBtn');
const joinBtn = document.getElementById('joinBtn');
const shareBox = document.getElementById('shareBox');

const currentPropertyName = document.getElementById('currentPropertyName');
const propertyIndex = document.getElementById('propertyIndex');
const progressBar = document.getElementById('progressBar');
const playersList = document.getElementById('playersList');
const bidsContainer = document.getElementById('bidsContainer');
const biddingInfo = document.getElementById('biddingInfo');
const leaderName = document.getElementById('leaderName');
const leaderBid = document.getElementById('leaderBid');
const historyTableBody = document.querySelector('#historyTable tbody');
const nextPropertyBtn = document.getElementById('nextPropertyBtn');
const resetBtn = document.getElementById('resetBtn');
const bidFeedEl = document.getElementById('bidFeed');

let roomCode = null;
let myName = null;
let isHost = false;
let peer = null;
let conn = null;
let connections = new Map();
let myPeerId = null;
let state = null;
let bidLog = [];

function getParams(){
  const p = new URLSearchParams(location.search);
  return {room:p.get('room'), name:p.get('name'), host:p.get('host')};
}

function generateCode(len=6){
  const chars='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s='';
  for(let i=0;i<len;i++) s+=chars[Math.floor(Math.random()*chars.length)];
  return s;
}

function shuffle(arr){
  const a=[...arr];
  for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}
  return a;
}

function renderAll(){
  if(!state) return;
  renderProperty();
  renderPlayers();
  renderBids();
  renderHistory();
  renderProgress();
  renderBidFeed();
}

function renderProperty(){
  const prop = state.properties[state.currentIndex];
  currentPropertyName.textContent = prop || 'No more properties';
  propertyIndex.textContent = `Property ${state.currentIndex+1} of ${state.properties.length}`;
}

function renderPlayers(){
  playersList.innerHTML='';
  Object.entries(state.players).forEach(([pid,p])=>{
    const row=document.createElement('div');
    row.className='player-row';
    row.innerHTML=`
      <div>
        <div class="player-name">${p.name}${pid===myPeerId?' (you)':''}</div>
        <div class="player-owned">Owned: ${p.owned.length} • Remaining $${p.remaining}</div>
      </div>
      <div class="player-budget">Budget $${p.budget}</div>
    `;
    playersList.appendChild(row);
  });
}

function renderBids(){
  const idx = state.currentIndex;
  const bids = state.bids[idx] || {};
  bidsContainer.innerHTML='';
  let highest={player:null, amount:0};
  Object.entries(state.players).forEach(([pid,p])=>{
    const bid = bids[pid]||0;
    if(bid>highest.amount) highest={player:p, amount:bid};
    const row=document.createElement('div');
    row.className='bid-row';
    const isMe = pid===myPeerId;
    row.innerHTML=`
      <span>${p.name}${isMe?' (you)':''}</span>
      <span class="bid-amount">$${bid}</span>
      ${isMe ? `<input type="number" min="0" max="${p.remaining}" value="${bid}" data-pid="${pid}" />` : ''}
      ${isMe ? `<button data-pid="${pid}">Bid</button>` : ''}
    `;
    bidsContainer.appendChild(row);
  });
  leaderName.textContent = highest.player?highest.player.name:'—';
  leaderBid.textContent = highest.amount?`$${highest.amount}`:'—';
  biddingInfo.textContent = `Max bid: remaining budget. Min increase $${state.increment}`;
  
  bidsContainer.querySelectorAll('button').forEach(btn=>{
    btn.onclick=()=>{
      const row=btn.parentElement;
      const input=row.querySelector('input');
      let val=parseInt(input.value)||0;
      const player=state.players[myPeerId];
      if(val>player.remaining){alert(`Cannot bid more than remaining $${player.remaining}`);input.value=player.remaining;return;}
      const prev=(state.bids[state.currentIndex]||{})[myPeerId]||0;
      if(val<=prev){alert('Bid must be higher than your previous bid');return;}
      if(val-prev<state.increment){alert(`Bid must increase by at least $${state.increment}`);return;}
      if(isHost){
        state.bids[state.currentIndex]=state.bids[state.currentIndex]||{};
        state.bids[state.currentIndex][myPeerId]=val;
        bidLog.push(`${player.name} bid $${val} on ${state.properties[state.currentIndex]}`);
        if(bidLog.length>100) bidLog.shift();
        broadcastState();
        renderAll();
      }else if(conn && conn.open){
        conn.send({type:'bid', amount:val});
      }
    };
  });
}

function renderHistory(){
  historyTableBody.innerHTML='';
  state.history.forEach(h=>{
    const tr=document.createElement('tr');
    tr.innerHTML=`<td>${h.property}</td><td>${h.winner}</td><td>$${h.price}</td>`;
    historyTableBody.appendChild(tr);
  });
}

function renderProgress(){
  const pct = state.properties.length?((state.currentIndex)/state.properties.length)*100:100;
  progressBar.style.width=`${pct}%`;
}

function renderBidFeed(){
  if(!bidFeedEl) return;
  bidFeedEl.innerHTML = '';
  bidLog.slice(-20).reverse().forEach(entry=>{
    const li=document.createElement('li');
    li.textContent = entry;
    bidFeedEl.appendChild(li);
  });
}

function broadcastState(){
  if(!isHost) return;
  const msg={type:'state', state};
  connections.forEach(c=>{ if(c.open) c.send(msg); });
}

function initHostPeer(code, setup){
  isHost = true;
  const budget = parseInt(setup.budget)||20;
  const inc = parseInt(setup.increment)||1;
  state = {
    properties: shuffle(setup.properties),
    currentIndex:0,
    history:[],
    bids:{},
    increment:inc,
    players:{}
  };
  peer = new Peer(code);
  peer.on('open', id=>{
    myPeerId = id;
    myName = setup.name;
    state.players[id] = {name:myName, budget, remaining:budget, owned:[]};
    bidLog.push(`${myName} created room ${code} and is hosting`);
    setupSection.classList.add('hidden');
    auctionSection.classList.remove('hidden');
    nextPropertyBtn.disabled=false;
    renderAll();
    const shareUrl = `${location.origin}${location.pathname}?room=${encodeURIComponent(code)}&name=${encodeURIComponent(myName)}`;
    shareBox.textContent = `Share link: ${shareUrl}  Room code: ${code}`;
    shareBox.classList.remove('hidden');
  });
  peer.on('connection', c=>{
    connections.set(c.peer, c);
    c.on('data', msg=>{
      if(msg.type==='join'){
        const name = msg.name || 'Player';
        const isNew = !state.players[c.peer];
        if(!state.players[c.peer]){
          state.players[c.peer] = {name, budget, remaining:budget, owned:[]};
        }else{
          state.players[c.peer].name = name;
        }
        if(isNew){
          bidLog.push(`${name} joined the room`);
          if(bidLog.length>100) bidLog.shift();
        }
        c.send({type:'state', state});
        broadcastState();
      }else if(msg.type==='bid'){
        const pid = c.peer;
        const player = state.players[pid];
        if(!player) return;
        const amount = parseInt(msg.amount)||0;
        if(amount>player.remaining) return;
        const prev = (state.bids[state.currentIndex]||{})[pid]||0;
        if(amount<=prev) return;
        if(amount-prev<state.increment) return;
        state.bids[state.currentIndex]=state.bids[state.currentIndex]||{};
        state.bids[state.currentIndex][pid]=amount;
        bidLog.push(`${player.name} bid $${amount} on ${state.properties[state.currentIndex]}`);
        if(bidLog.length>100) bidLog.shift();
        broadcastState();
      }
    });
    c.on('close', ()=>connections.delete(c.peer));
  });
}

function startPlayer(code, name){
  isHost = false;
  roomCode = code;
  myName = name;
  peer = new Peer();
  peer.on('open', id=>{
    myPeerId = id;
    conn = peer.connect(code);
    conn.on('open', ()=>{
      conn.send({type:'join', name});
    });
    conn.on('data', msg=>{
      if(msg.type==='state'){
        state = msg.state;
        renderAll();
      }
    });
  });
  setupSection.classList.add('hidden');
  auctionSection.classList.remove('hidden');
  nextPropertyBtn.disabled=true;
  biddingInfo.textContent='Connecting to host...';
}

function closeCurrentProperty(){
  if(!isHost) return;
  const idx = state.currentIndex;
  const prop = state.properties[idx];
  const bids = state.bids[idx]||{};
  let winnerId=null, winningBid=0;
  Object.entries(bids).forEach(([pid,bid])=>{
    if(bid>winningBid){winningBid=bid;winnerId=pid;}
  });
  if(winnerId && winningBid>0){
    const winner = state.players[winnerId];
    winner.remaining -= winningBid;
    winner.owned.push(prop);
    state.history.push({property:prop, winner:winner.name, price:winningBid});
    bidLog.push(`🏆 ${winner.name} won ${prop} for $${winningBid}`);
  }else{
    bidLog.push(`⏭️ ${prop} closed with no bids`);
  }
  if(bidLog.length>100) bidLog.shift();
  state.currentIndex++;
  if(state.currentIndex>=state.properties.length){
    bidLog.push('Auction complete!');
    alert('Auction complete!');
    nextPropertyBtn.disabled=true;
  }
  broadcastState();
  renderAll();
}

createBtn.onclick = ()=>{
  const code = (roomCodeInput.value||'').trim() || generateCode();
  const name = (myNameInput.value||'').trim();
  if(!name){alert('Enter your name');return;}
  const props = propertiesInput.value.split('\n').map(s=>s.trim()).filter(Boolean);
  if(props.length===0){alert('Enter at least one property');return;}
  const budget = budgetInput.value;
  const increment = incrementInput.value;
  const setup = {properties:props, budget, increment, name};
  sessionStorage.setItem('auctionSetup_'+code, JSON.stringify(setup));
  const url = `${location.origin}${location.pathname}?room=${encodeURIComponent(code)}&name=${encodeURIComponent(name)}&host=1`;
  location.href = url;
};

joinBtn.onclick = ()=>{
  const code = (joinRoomInput.value||'').trim();
  const name = (myNameInput.value||'').trim() || 'Player';
  if(!code){alert('Enter room code');return;}
  const url = `${location.origin}${location.pathname}?room=${encodeURIComponent(code)}&name=${encodeURIComponent(name)}`;
  location.href = url;
};

nextPropertyBtn.onclick = closeCurrentProperty;
resetBtn.onclick = ()=>{ location.href = location.pathname; };

// Auto start on load
const params = getParams();
if(params.room){
  roomCode = params.room;
  myName = params.name || 'Player';
  if(params.host==='1'){
    const setupRaw = sessionStorage.getItem('auctionSetup_'+roomCode);
    if(!setupRaw){ alert('Host setup not found. Create room again.'); location.href=location.pathname; }
    else{
      const setup = JSON.parse(setupRaw);
      initHostPeer(roomCode, setup);
    }
  }else{
    startPlayer(roomCode, myName);
  }
}
