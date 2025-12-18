const mongoose = require('mongoose');

// 1. Schéma Utilisateur (Joueur qui parie)
const UserSchema = new mongoose.Schema({
    userId: { type: String, required: true, unique: true, index: true },
    wallet: { type: Number, default: 1000 },
    bets: [{
        matchId: Number,
        pick: String, // 'p1' ou 'p2'
        amount: Number,
        date: { type: Date, default: Date.now }
    }]
});

// 2. Schéma Tournoi (Stocke l'état global et les matchs)
// On utilise un document unique pour stocker tout l'arbre
const TournamentSchema = new mongoose.Schema({
    isActive: { type: Boolean, default: false },
    players: [String], // Liste des pseudos ['Alex', 'Ben'...]
    matches: [{
        id: Number,
        round: Number,
        p1: String,
        p2: String,
        winner: { type: String, default: null }, // 'p1' ou 'p2'
        bets: {
            p1: { type: Number, default: 0 },
            p2: { type: Number, default: 0 }
        },
        status: { type: String, default: 'locked' } // 'locked', 'open', 'finished'
    }]
});

module.exports = {
    User: mongoose.model('User', UserSchema),
    Tournament: mongoose.model('Tournament', TournamentSchema)
};