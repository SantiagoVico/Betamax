const socket = io();
let players = [];

function addP() {
    const input = document.getElementById('p-name');
    const val = input.value.trim();
    if(val && !players.includes(val)) {
        players.push(val);
        input.value = '';
        renderList();
    }
}

function renderList() {
    const container = document.getElementById('p-list');
    if(players.length === 0) {
        container.innerHTML = '<span class="text-gray-500 text-sm italic w-full text-center py-2">Aucun joueur ajouté</span>';
        document.getElementById('start-btn').classList.add('hidden');
        return;
    }

    container.innerHTML = players.map(p => `
        <span class="bg-gray-700 text-gray-200 px-3 py-1 rounded-full text-sm font-medium border border-gray-600 flex items-center gap-2">
            ${p}
        </span>`).join('');

    if(players.length >= 2) document.getElementById('start-btn').classList.remove('hidden');
}

function startT() {
    if(confirm(`Lancer le tournoi avec ${players.length} joueurs ?`)) {
        socket.emit('admin_start', players);
    }
}

function resetAll() {
    if(confirm("🛑 DANGER : Cela va effacer tout le tournoi en cours (mais garder l'argent des joueurs). Continuer ?")) {
        socket.emit('admin_reset');
    }
}

function win(id, key) {
    if(confirm("Valider ce résultat ? Cette action est irréversible.")) {
        socket.emit('admin_resolve', { matchId: id, winnerKey: key });
    }
}

socket.on('init_state', sync);
socket.on('update_state', sync);

function sync(state) {
    const setupDiv = document.getElementById('setup');
    const liveDiv = document.getElementById('live');

    if(state.started) {
        setupDiv.classList.add('hidden');
        liveDiv.classList.remove('hidden');
        renderMatches(state.matches);
    } else {
        setupDiv.classList.remove('hidden');
        liveDiv.classList.add('hidden');
        if(state.players.length > 0) { 
            players = state.players; 
            renderList(); 
        }
    }
}

function renderMatches(matches) {
    const container = document.getElementById('matches');
    container.innerHTML = '';
    
    const active = matches.filter(m => m.status === 'open');
    
    if(active.length === 0) {
        container.innerHTML = `
            <div class="text-center p-8 text-gray-500 bg-gray-800/30 rounded-lg border border-dashed border-gray-700">
                En attente du prochain round ou de la fin du tournoi...
            </div>`;
        return;
    }

    active.forEach(m => {
        container.innerHTML += `
        <div class="bg-card border border-gray-700 rounded-xl p-4 flex items-center justify-between shadow-lg">
            <button onclick="win(${m.id}, 'p1')" class="flex-1 bg-gray-800 hover:bg-emerald-900/30 hover:border-emerald-500 border border-gray-600 text-white font-bold py-4 rounded-lg transition group">
                <span class="text-emerald-500 group-hover:text-emerald-400 text-sm block mb-1">WIN</span>
                <span class="text-xl">${m.p1}</span>
            </button>
            <div class="px-6 text-center">
                <span class="text-gray-500 font-bold text-xs tracking-widest">VS</span>
                <div class="text-xs text-gray-600 mt-1">Match #${m.id+1}</div>
            </div>
            <button onclick="win(${m.id}, 'p2')" class="flex-1 bg-gray-800 hover:bg-emerald-900/30 hover:border-emerald-500 border border-gray-600 text-white font-bold py-4 rounded-lg transition group">
                <span class="text-emerald-500 group-hover:text-emerald-400 text-sm block mb-1">WIN</span>
                <span class="text-xl">${m.p2}</span>
            </button>
        </div>`;
    });
}