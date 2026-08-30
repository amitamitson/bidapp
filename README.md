# Friendly Auction

A simple static web app for running a random-order property auction with budget-limited bidding. Multiplayer via PeerJS – each player opens the room link in a separate browser.

## Features
- Host creates a room with properties, starting budget, bid increment
- Properties are shuffled randomly
- Players join with room code, enter their name, bid in real time
- Budget enforced per player, bids must increase by increment
- Auction history and live leaderboard

## Hosting on GitHub
1. Create a repo and push `index.html`, `style.css`, `script.js`, `README.md`
2. Enable GitHub Pages
3. Open the Pages URL
4. Create Room → copy share link → send to players

No backend needed – PeerJS handles P2P connections via public signaling.
