const setupSection = document.getElementById('setup');
const auctionSection = document.getElementById('auction');
const startBtn = document.getElementById('startBtn');
const propertiesInput = document.getElementById('propertiesInput');
const playersInput = document.getElementById('playersInput');
const budgetInput = document.getElementById('budgetInput');
const incrementInput = document.getElementById('incrementInput');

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

let state = {
  properties: [],
  players: [],
  currentIndex: 0,
  history: [],
  bids: {}, // propertyIndex -> {playerId: bid}
  increment: 10
};

function shuffle(arr){
  const a = [...arr];
  for(let i=a.length-1;i>0;i--){
    const j = Math.floor(Math.random()*(i+1));
    [a[i],a[j]]=[a[j],a[i]];
  }
  return a;
}

function startAuction(){
  const props = propertiesInput.value.split('\n').map(s=>s.trim()).filter(Boolean);
  let names = playersInput.value.split('\n').map(s=>s.trim()).filter(Boolean);
  if(names.length===0) names=['Player 1','Player 2'];
  const budget = parseInt(budgetInput.value)||1000;
  const inc = parseInt(incrementInput.value)||10;
  state = {
    properties: shuffle(props),
    players: names.map((n,i)=>({
      id:i,
      name:n,
      budget,
      remaining:budget,
      owned:[]
    })),
    currentIndex:0,
    history:[],
    bids:{},
    increment:inc
  };
  setupSection.classList.add('hidden');
  auctionSection.classList.remove('hidden');
  renderAll();
}

function renderAll(){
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
  state.players.forEach(p=>{
    const row=document.createElement('div');
    row.className='player-row';
    row.innerHTML=`
      <div>
        <div class="player-name">${p.name}</div>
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
  let highest = {player:null, amount:0};
  state.players.forEach(p=>{
    const bid = bids[p.id]||0;
    if(bid>highest.amount) highest={player:p, amount:bid};
    const row=document.createElement('div');
    row.className='bid-row';
    row.innerHTML=`
      <span>${p.name}</span>
      <input type="number" min="0" max="${p.remaining}" value="${bid}" data-player="${p.id}" />
      <button data-player="${p.id}">Bid</button>
    `;
    bidsContainer.appendChild(row);
  });
  leaderName.textContent = highest.player?highest.player.name:'—';
  leaderBid.textContent = highest.amount?`$${highest.amount}`:'—';
  biddingInfo.textContent = `Max bid allowed: remaining budget. Increment minimum $${state.increment}`;
  
  bidsContainer.querySelectorAll('button').forEach(btn=>{
    btn.onclick=()=>{
      const playerId=parseInt(btn.dataset.player);
      const input=rowInput(btn);
      let val=parseInt(input.value)||0;
      const player=state.players[playerId];
      if(val>player.remaining){alert(`${player.name} cannot bid more than remaining $${player.remaining}`);input.value=player.remaining;val=player.remaining;}
      if(val>0){
        const prev = bids[playerId]||0;
        if(val<=prev){alert('Bid must be higher than your previous bid');return;}
        if(val-prev<state.increment){alert(`Bid must increase by at least $${state.increment}`);return;}
        state.bids[idx]=state.bids[idx]||{};
        state.bids[idx][playerId]=val;
        renderBids();
        renderPlayers();
      }
    };
  });
  function rowInput(btn){return btn.parentElement.querySelector('input');}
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

function closeCurrentProperty(){
  const idx=state.currentIndex;
  const bids = state.bids[idx]||{};
  let winner=null;
  let winningBid=0;
  Object.entries(bids).forEach(([pid,bid])=>{
    if(bid>winningBid){winningBid=bid;winner=state.players[pid];}
  });
  if(winner && winningBid>0){
    winner.remaining -= winningBid;
    winner.owned.push(state.properties[idx]);
    state.history.push({property:state.properties[idx],winner:winner.name,price:winningBid});
  }
  state.currentIndex++;
  if(state.currentIndex>=state.properties.length){
    // auction complete
    alert('Auction complete! See history.');
    nextPropertyBtn.textContent='Auction Finished';
    nextPropertyBtn.disabled=true;
  }
  renderAll();
}

startBtn.onclick=startAuction;
nextPropertyBtn.onclick=closeCurrentProperty;
resetBtn.onclick=()=>{
  auctionSection.classList.add('hidden');
  setupSection.classList.remove('hidden');
  nextPropertyBtn.disabled=false;
  nextPropertyBtn.textContent='Skip / Next Property';
};

// Allow Enter to start if properties present
propertiesInput.addEventListener('keydown', e=>{
  if(e.ctrlKey && e.key==='Enter') startAuction();
});
