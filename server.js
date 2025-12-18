require('dotenv').config();
const path = require('path');
const express = require('express');
const basicAuth = require('express-basic-auth');
const mongoose = require('mongoose');
const { User, Tournament } = require('./models');

const app = express();
const http = require('http').createServer(app);
const io = require('socket.io')(http);

const connectDB = async () => {
    try {
        await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 5000 });
        console.log('Connecté à la DB');
    } catch (err) {
        console.error('Erreur Mongo, nouvel essai dans 5s...', err.message);
        setTimeout(connectDB, 5000);
    }MongoDB
};
connectDB();

async function getTournament() {
    let t = await Tournament.findOne({});
    if (!t) {
        t = new Tournament({ matches: [], players: [], isActive: false });
        await t.save();
    }
    return t;
}

function getOdds(match) {
    const seed = 20;
    const pool = match.bets.p1 + match.bets.p2 + (seed * 2);
    let o1 = (pool / (match.bets.p1 + seed)) * 0.95;
    let o2 = (pool / (match.bets.p2 + seed)) * 0.95;
    return { p1: o1.toFixed(2), p2: o2.toFixed(2) };
}

const authUsers = {};
authUsers[process.env.ADMIN_USER || 'admin'] = process.env.ADMIN_PASS || 'admin';

app.use('/admin', basicAuth({ users: authUsers, challenge: true }));
app.get('/admin', (req, res) => res.sendFile(path.join(__dirname, 'views', 'admin.html')));
app.use(express.static(path.join(__dirname, 'public')));

io.on('connection', async (socket) => {
    try {
        const t = await getTournament();
        socket.emit('init_state', { 
            matches: t.matches, 
            started: t.isActive, 
            players: t.players 
        });
    } catch (e) { console.error(e); }

    socket.on('identify', async (userId) => {
        try {
            socket.data.userId = userId;

            let user = await User.findOne({ userId });
            if (!user) {
                user = new User({ userId, wallet: 1000, bets: [] });
                await user.save();
            }

            socket.emit('wallet_update', user.wallet);
            socket.emit('my_bets_history', user.bets);
        } catch (e) { console.error(e); }
    });

    socket.on('place_bet', async (data) => {
        const secureUserId = socket.data.userId;
        if (!secureUserId || data.amount <= 0) return;

        try {
            const user = await User.findOne({ userId: secureUserId });
            if (!user) return;
            
            if (user.wallet < data.amount) return; 
            const existingBet = user.bets.find(b => b.matchId === data.matchId);
            if (existingBet) return; 

            const t = await getTournament();
            const matchIndex = t.matches.findIndex(m => m.id === data.matchId);
            if (matchIndex === -1 || t.matches[matchIndex].status !== 'open') return;

            user.wallet -= data.amount;
            user.bets.push({ matchId: data.matchId, pick: data.pick, amount: data.amount });
            await user.save();

            const updateField = `matches.${matchIndex}.bets.${data.pick}`;
            await Tournament.updateOne({}, { $inc: { [updateField]: data.amount } });

            const tUpdated = await getTournament();
            socket.emit('wallet_update', user.wallet);
            io.emit('update_matches', tUpdated.matches);
            socket.emit('my_bets_history', user.bets);

        } catch (e) { console.error("Bet error:", e); }
    });

    socket.on('admin_start', async (players) => {
        await Tournament.deleteMany({});
        const t = new Tournament({ players: players, isActive: true, matches: [] });

        let matchId = 0;
        const shuffled = [...players].sort(() => 0.5 - Math.random());

        for (let i = 0; i < shuffled.length; i += 2) {
            t.matches.push({ id: matchId++, round: 1, p1: shuffled[i], p2: shuffled[i+1], status: 'open', bets: { p1: 0, p2: 0 } });
        }
        let remaining = shuffled.length / 2, round = 2;
        while (remaining > 1) {
            remaining /= 2;
            for (let k = 0; k < remaining; k++) {
                t.matches.push({ id: matchId++, round: round, p1: '?', p2: '?', status: 'locked', bets: { p1: 0, p2: 0 } });
            }
            round++;
        }
        await t.save();
        io.emit('update_state', { matches: t.matches, started: true, players: t.players });
    });

    socket.on('admin_resolve', async (data) => {
        try {
            const t = await getTournament();
            const mIndex = t.matches.findIndex(m => m.id === data.matchId);

            if (mIndex === -1) return;
            const m = t.matches[mIndex];
            
            if (m.status !== 'open') return;

            const odds = getOdds(m);
            const finalOdd = parseFloat(odds[data.winnerKey]);
            
            t.matches[mIndex].winner = data.winnerKey;
            t.matches[mIndex].status = 'finished';
            const winnerName = t.matches[mIndex][data.winnerKey];

            const winners = await User.find({ bets: { $elemMatch: { matchId: m.id, pick: data.winnerKey } } });
            
            for (let user of winners) {
                let totalGain = 0;
                user.bets.forEach(b => {
                    if (b.matchId === m.id && b.pick === data.winnerKey) {
                        totalGain += Math.floor(b.amount * finalOdd);
                    }
                });
                
                if (totalGain > 0) {
                    user.wallet += totalGain;
                    await user.save();
                }
            }

            const currentRoundMatches = t.matches.filter(x => x.round === m.round);
            const indexInRound = currentRoundMatches.findIndex(x => x.id === m.id);
            const nextRoundIndex = Math.floor(indexInRound / 2);
            const nextRoundMatches = t.matches.filter(x => x.round === m.round + 1);

            if (nextRoundMatches.length > 0) {
                const targetMatchId = nextRoundMatches[nextRoundIndex].id;
                const targetIndex = t.matches.findIndex(tm => tm.id === targetMatchId);

                if (targetIndex !== -1) {
                    if (indexInRound % 2 === 0) t.matches[targetIndex].p1 = winnerName;
                    else t.matches[targetIndex].p2 = winnerName;

                    if (t.matches[targetIndex].p1 !== '?' && t.matches[targetIndex].p2 !== '?') {
                         t.matches[targetIndex].status = 'open';
                    }
                }
            }

            t.markModified('matches'); 
            await t.save();

            io.emit('match_ended', { matchId: m.id, winnerKey: m.winner, winnerName });
            io.emit('update_state', { matches: t.matches, started: true, players: t.players });
            io.sockets.sockets.forEach((s) => s.emit('force_refresh_wallet'));

        } catch(e) { console.error("Erreur Resolve:", e); }
    });

    socket.on('admin_reset', async () => {
        await Tournament.deleteMany({});
        io.emit('update_state', { matches: [], started: false, players: [] });
    });
});

const PORT = process.env.PORT || 3000;
http.listen(PORT, '0.0.0.0', () => console.log(`Serveur prêt sur le port ${PORT}`));