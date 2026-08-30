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

let roomCode = null;
let myName = null;
let isHost = false;
let peer = null;
let conn = null;
let connections = new Map(); // peerId -> DataConnection
let myPeerId = null;
let state = null;

function getParams(){
  const p = new URLSearchParams(location.search);
  return {room:p.get('room'), name:p.get('name')};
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

function broadcastState(){
  if(!isHost) return;
  const msg={type:'state', state};
  connections.forEach(c=>{ if(c.open) c.send(msg); });
}

function renderAll(){
  if(!state) return;
  renderProperty();
  renderPlayers();
  renderBids();
  renderHistory();
  renderProgress();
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
  
  if(isHost===false){
    bidsContainer.querySelectorAll('button').forEach(btn=>{
      btn.onclick=()=>{
        const row=btn.parentElement;
        const input=row.querySelector('input');
        let val=parseInt(input.value)||0;
        const player=state.players[myPeerId];
        if(val>player.remaining){alert(`Cannot bid more than remaining $${player.remaining}`);input.value=player.remaining;return;}
        const prev=bids[myPeerId]||0;
        if(val<=prev){alert('Bid must be higher than your previous bid');return;}
        if(val-prev<state.increment){alert(`Bid must increase by at least $${state.increment}`);return;}
        if(conn && conn.open){
          conn.send({type:'bid', amount:val});
        }
      };
    });
  }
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

function startHost(){
  const code = (roomCodeInput.value||'').trim() || generateCode();
  const name = (myNameInput.value||'').trim() || 'Host';
  const props = propertiesInput.value.split('\n').map(s=>s.trim()).filter(Boolean);
  if(props.length===0){alert('Enter at least one property');return;}
  const budget = parseInt(budgetInput.value)||20;
  const inc = parseInt(incrementInput.value)||1;
  roomCode = code;
  myName = name;
  isHost = true;
  myPeerId = null;
  state = {
    properties: shuffle(props),
    currentIndex:0,
    history:[],
    bids:{},
    increment:inc,
    players:{}
  };
  // init peer
  peer = new Peer(code);
  peer.on('open', id=>{
    myPeerId = id;
    state.players[id] = {name, budget, remaining:budget, owned:[]};
    setupSection.classList.add('hidden');
    auctionSection.classList.remove('hidden');
    nextPropertyBtn.disabled=false;
    renderAll();
    const url = `${location.origin}${location.pathname}?room=${encodeURIComponent(code)}&name=${encodeURIComponent(name)}`;
    shareBox.textContent = `Share link: ${url}  Room code: ${code}`;
    shareBox.classList.remove('hidden');
  });
  peer.on('connection', c=>{
    connections.set(c.peer, c);
    c.on('data', handleHostMessage);
    c.on('close', ()=>connections.delete(c.peer));
    // send current state immediately
    c.send({type:'state', state});
  });
  peer.on('error', e=>alert('Peer error: '+e));
}

function startPlayer(code, name){
  roomCode = code;
  myName = name;
  isHost = false;
  peer = new Peer();
  peer.on('open', id=>{
    myPeerId = id;
    conn = peer.connect(code);
    conn.on('open', ()=>{
      conn.send({type:'join', name});
    });
    conn.on('data', handlePlayerMessage);
    conn.on('close', ()=>alert('Disconnected from host'));
  });
  peer.on('error', e=>alert('Peer error: '+e));
  setupSection.classList.add('hidden');
  auctionSection.classList.remove('hidden');
  nextPropertyBtn.disabled=true;
  biddingInfo.textContent='Connecting to host...';
}

function handleHostMessage(msg){
  if(msg.type==='join'){
    const pid = msg.peerId || null;
    // peerId is conn.peer
    // find connection
    // We'll identify player by connection peer id
    // Actually we need peer id from connection
  }
}

function handlePlayerMessage(msg){
  if(msg.type==='state'){
    state = msg.state;
    renderAll();
  }else if(msg.type==='error'){
    alert(msg.text);
  }
}

createBtn.onclick = ()=>{
  if(!myNameInput.value.trim()){alert('Enter your name');return;}
  startHost();
};

joinBtn.onclick = ()=>{
  const code = (joinRoomInput.value||'').trim();
  const name = (myNameInput.value||'').trim() || 'Player';
  if(!code){alert('Enter room code');return;}
  startPlayer(code, name);
};

nextPropertyBtn.onclick = ()=>{
  if(!isHost) return;
  closeCurrentProperty();
};

resetBtn.onclick = ()=>{
  location.href = location.pathname;
};

function closeCurrentProperty(){
  const idx = state.currentIndex;
  const bids = state.bids[idx]||{};
  let winnerId=null, winningBid=0;
  Object.entries(bids).forEach(([pid,bid])=>{
    if(bid>winningBid){winningBid=bid;winnerId=pid;}
  });
  if(winnerId && winningBid>0){
    const winner = state.players[winnerId];
    winner.remaining -= winningBid;
    winner.owned.push(state.properties[idx]);
    state.history.push({property:state.properties[idx], winner:winner.name, price:winningBid});
  }
  state.currentIndex++;
  if(state.currentIndex>=state.properties.length){
    alert('Auction complete!');
    nextPropertyBtn.disabled=true;
  }
  broadcastState();
  renderAll();
}

// Handle host message properly with connection context
let hostPeer = null;
function initHostPeer(code){
  hostPeer = new Peer(code);
  hostPeer.on('open', id=>{
    myPeerId = id;
    state.players[id] = {name:myName, budget:parseInt(budgetInput.value)||20, remaining:parseInt(budgetInput.value)||20, owned:[]};
    setupSection.classList.add('hidden');
    auctionSection.classList.remove('hidden');
    renderAll();
  });
  hostPeer.on('connection', c=>{
    connections.set(c.peer, c);
    c.on('data', msg=>{
      if(msg.type==='join'){
        const name = msg.name || 'Player';
        const budget = state.players[myPeerId].budget;
        state.players[c.peer] = {name, budget, remaining:budget, owned:[]};
        c.send({type:'state', state});
        broadcastState();
      }else if(msg.type==='bid'){
        const pid = c.peer;
        const player = state.players[pid];
        if(!player){c.send({type:'error', text:'Not registered'});return;}
        const amount = parseInt(msg.amount)||0;
        if(amount>player.remaining){c.send({type:'error', text:'Exceeds remaining'});return;}
        const prev = (state.bids[state.currentIndex]||{})[pid]||0;
        if(amount<=prev){c.send({type:'error', text:'Bid not higher'});return;}
        if(amount-prev<state.increment){c.send({type:'error', text:'Increment too small'});return;}
        state.bids[state.currentIndex]=state.bids[state.currentIndex]||{};
        state.bids[state.currentIndex][pid]=amount;
        broadcastState();
      }
    });
    c.on('close', ()=>connections.delete(c.peer));
  });
}

// Override startHost to use initHostPeer
const originalStartHost = startHost;
startHost = function(){
  const code = (roomCodeInput.value||'').trim() || generateCode();
  const name = (myNameInput.value||'').trim() || 'Host';
  const props = propertiesInput.value.split('\n').map(s=>s.trim()).filter(Boolean);
  if(props.length===0){alert('Enter at least one property');return;}
  const budget = parseInt(budgetInput.value)||20;
  const inc = parseInt(incrementInput.value)||1;
  roomCode = code;
  myName = name;
  isHost = true;
  state = {
    properties: shuffle(props),
    currentIndex:0,
    history:[],
    bids:{},
    increment:inc,
    players:{}
  };
  peer = null;
  setupSection.classList.add('hidden');
  auctionSection.classList.remove('hidden');
  nextPropertyBtn.disabled=false;
  const url = `${location.origin}${location.pathname}?room=${encodeURIComponent(code)}&name=${encodeURIComponent(name)}`;
  shareBox.textContent = `Share link: ${url}  Room code: ${code}`;
  shareBox.classList.remove('hidden');
  initHostPeer(code);
};

// Auto join from URL
const params = getParams();
if(params.room){
  const name = params.name || prompt('Enter your name:') || 'Player';
  myNameInput.value = name;
  roomCodeInput.value = params.room;
  startPlayer(params.room, name);
}
