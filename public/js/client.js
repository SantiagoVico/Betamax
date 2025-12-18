const socket = io();

let userId = localStorage.getItem('lan_user_id');
if (!userId) {
    userId = 'user_' + Math.random().toString(36).substr(2, 9);
    localStorage.setItem('lan_user_id', userId);
}

let curMatches = [];
let myBets = [];
let pending = null;

socket.on('connect', () => {
    if(document.getElementById('wallet')) document.getElementById('wallet').innerText = "Connexion..."; 
    socket.emit('identify', userId);
});

socket.on('connect_error', (err) => {
    if(document.getElementById('wallet')) document.getElementById('wallet').innerText = "Erreur Réseau";
});

socket.on('wallet_update', (amount) => {
    if(document.getElementById('wallet')) document.getElementById('wallet').innerText = amount + ' $';
});

socket.on('init_state', (state) => {
    render(state);
});

socket.on('update_state', (state) => render(state));
socket.on('update_matches', (matches) => render({matches: matches, started: true}));
socket.on('my_bets_history', (bets) => { 
    myBets = bets; 
    render({matches: curMatches, started: true}); 
});

socket.on('force_refresh_wallet', () => socket.emit('identify', userId));

socket.on('match_ended', (data) => {
    const bet = myBets.find(b => b.matchId === data.matchId && b.pick === data.winnerKey);
    if(bet) toast(`🎉 Tu as gagné sur ce match !`);
    socket.emit('identify', userId);
});

function render(state) {
    const div = document.getElementById('content');
    if(!div) return;
    
    if (!state.started) {
            div.innerHTML = `
            <div class="flex flex-col items-center justify-center h-[60vh] text-slate-500 animate-pulse">
                <div class="text-4xl mb-4">⏳</div>
                <p>En attente de l'admin...</p>
            </div>`;
            return;
    }

    if(state.matches) curMatches = state.matches;
    div.innerHTML = '';
    
    const rounds = {};
    curMatches.forEach(m => { if(!rounds[m.round]) rounds[m.round]=[]; rounds[m.round].push(m); });

    for(let r in rounds) {
        div.innerHTML += `
            <div class="flex items-center gap-4 my-6">
                <div class="h-px bg-slate-700 flex-1"></div>
                <span class="text-xs font-bold uppercase tracking-widest text-slate-500">Round ${r}</span>
                <div class="h-px bg-slate-700 flex-1"></div>
            </div>`;

        rounds[r].forEach(m => {
            const o = getOdds(m);
            const locked = m.status === 'locked';
            const fin = m.status === 'finished';
            const myBet = myBets.find(b => b.matchId === m.id);

            const opacity = locked ? 'opacity-50 grayscale' : '';
            const borderP1 = myBet?.pick === 'p1' ? 'ring-2 ring-hot bg-hot/10' : 'hover:bg-slate-700/50';
            const borderP2 = myBet?.pick === 'p2' ? 'ring-2 ring-hot bg-hot/10' : 'hover:bg-slate-700/50';
            
            const winP1 = m.winner === 'p1' ? '!bg-win/20 !border-win text-win' : '';
            const winP2 = m.winner === 'p2' ? '!bg-win/20 !border-win text-win' : '';
            const loseP1 = m.winner === 'p2' ? 'opacity-30 line-through' : '';
            const loseP2 = m.winner === 'p1' ? 'opacity-30 line-through' : '';

            div.innerHTML += `
            <div class="bg-card border border-slate-700 rounded-xl overflow-hidden mb-4 shadow-lg ${opacity} transition-all">
                <div onclick="${!locked && !fin ? `openM(${m.id}, 'p1', '${m.p1}')` : ''}" 
                        class="flex justify-between items-center p-4 cursor-pointer border-b border-slate-700/50 transition ${borderP1} ${winP1} ${loseP1}">
                    <span class="font-bold text-lg">${m.p1}</span>
                    ${!locked ? `<span class="bg-slate-800 text-hot text-xs font-bold px-2 py-1 rounded border border-slate-600">x${o.p1}</span>` : ''}
                </div>
                <div onclick="${!locked && !fin ? `openM(${m.id}, 'p2', '${m.p2}')` : ''}" 
                        class="flex justify-between items-center p-4 cursor-pointer transition ${borderP2} ${winP2} ${loseP2}">
                    <span class="font-bold text-lg">${m.p2}</span>
                    ${!locked ? `<span class="bg-slate-800 text-hot text-xs font-bold px-2 py-1 rounded border border-slate-600">x${o.p2}</span>` : ''}
                </div>
                ${fin ? `<div class="bg-win/10 text-win text-center text-xs font-bold py-1 uppercase tracking-wider">Terminé</div>` : ''}
            </div>`;
        });
    }
}

// --- UTILS ---
function getOdds(m) {
    const s = 20; const p = m.bets.p1 + m.bets.p2 + (s*2);
    return { p1: ((p/(m.bets.p1+s))*0.95).toFixed(2), p2: ((p/(m.bets.p2+s))*0.95).toFixed(2) };
}

function openM(id, k, n) {
    if(myBets.find(b => b.matchId === id)) return toast("🚫 Déjà parié !");
    const m = curMatches.find(x => x.id === id);
    pending = { mid: id, k: k };
    
    document.getElementById('m-name').innerText = n;
    document.getElementById('m-odd').innerText = getOdds(m)[k];
    document.getElementById('m-amount').value = '';
    document.getElementById('modal').classList.remove('hidden');
    setTimeout(() => document.getElementById('m-amount').focus(), 100);
}

function placeBet() {
    const val = parseInt(document.getElementById('m-amount').value);
    if(!val || val <= 0) return;
    socket.emit('place_bet', { userId: userId, matchId: pending.mid, pick: pending.k, amount: val });
    myBets.push({ matchId: pending.mid, pick: pending.k, amount: val });
    closeModal();
    toast("💸 Mise envoyée...");
}

function closeModal() { document.getElementById('modal').classList.add('hidden'); }
function toast(msg) {
    const t = document.getElementById('toast'); 
    if(t) {
        t.innerText = msg; 
        t.classList.remove('hidden');
        setTimeout(() => t.classList.add('hidden'), 3000);
    }
}