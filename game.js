const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const TILE_SIZE = 32;

// HUD Elements
const levelDisplay = document.getElementById('level-display');
const chipsDisplay = document.getElementById('chips-display');
const messageOverlay = document.getElementById('message-overlay');
const startScreen = document.getElementById('start-screen');
const startBtn = document.getElementById('start-btn');
const musicBtn = document.getElementById('music-btn');

// Sound Manager
const soundManager = {
    ctx: null,
    isPlaying: false,
    osc: [],
    tempo: 120,
    noteTime: 0,
    startTime: 0,
    loopId: null,

    // Simple melody (frequency, duration in 16th notes)
    // C major scale-ish
    melody: [
        { f: 261.63, d: 2 }, { f: 0, d: 2 }, { f: 329.63, d: 2 }, { f: 0, d: 2 },
        { f: 392.00, d: 2 }, { f: 0, d: 2 }, { f: 523.25, d: 2 }, { f: 0, d: 2 },
        { f: 392.00, d: 2 }, { f: 0, d: 2 }, { f: 329.63, d: 2 }, { f: 261.63, d: 4 },
        { f: 196.00, d: 4 }, { f: 261.63, d: 4 }
    ],
    noteIdx: 0,

    init: function () {
        if (!this.ctx) {
            this.ctx = new (window.AudioContext || window.webkitAudioContext)();
        }
    },

    toggle: function () {
        this.init();
        if (this.ctx.state === 'suspended') {
            this.ctx.resume();
        }

        if (this.isPlaying) {
            this.stop();
        } else {
            this.play();
        }
    },

    play: function () {
        if (this.isPlaying) return;
        this.isPlaying = true;
        this.noteIdx = 0;
        this.noteTime = this.ctx.currentTime + 0.1;
        this.schedule();
        musicBtn.innerText = "🔊";
    },

    stop: function () {
        this.isPlaying = false;
        clearTimeout(this.loopId);
        musicBtn.innerText = "🔇";
    },

    schedule: function () {
        if (!this.isPlaying) return;

        while (this.noteTime < this.ctx.currentTime + 0.2) {
            this.playNote(this.melody[this.noteIdx]);
            this.noteTime += (this.melody[this.noteIdx].d * 0.25 * 60 / this.tempo);
            this.noteIdx = (this.noteIdx + 1) % this.melody.length;
        }

        this.loopId = setTimeout(() => this.schedule(), 50);
    },

    playNote: function (note) {
        if (note.f === 0) return;

        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();

        osc.type = 'square';
        osc.frequency.value = note.f;

        osc.connect(gain);
        gain.connect(this.ctx.destination);

        osc.start(this.noteTime);
        osc.stop(this.noteTime + (note.d * 0.25 * 60 / this.tempo) * 0.8);

        // Envelope
        gain.gain.setValueAtTime(0.1, this.noteTime);
        gain.gain.exponentialRampToValueAtTime(0.01, this.noteTime + (note.d * 0.25 * 60 / this.tempo) * 0.5);
    },

    playCollectSound: function () {
        if (!this.ctx || this.ctx.state === 'suspended') return;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(1000, this.ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(2000, this.ctx.currentTime + 0.1);

        osc.connect(gain);
        gain.connect(this.ctx.destination);

        osc.start();
        osc.stop(this.ctx.currentTime + 0.1);

        gain.gain.setValueAtTime(0.1, this.ctx.currentTime);
        gain.gain.linearRampToValueAtTime(0, this.ctx.currentTime + 0.1);
    },

    playDieSound: function () {
        if (!this.ctx || this.ctx.state === 'suspended') return;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(200, this.ctx.currentTime);
        osc.frequency.linearRampToValueAtTime(50, this.ctx.currentTime + 0.5);

        osc.connect(gain);
        gain.connect(this.ctx.destination);

        osc.start();
        osc.stop(this.ctx.currentTime + 0.5);

        gain.gain.setValueAtTime(0.2, this.ctx.currentTime);
        gain.gain.linearRampToValueAtTime(0, this.ctx.currentTime + 0.5);
    }
};

// Game State
let currentLevelIdx = 0;
let map = []; // 2D array of the current level
let player = { x: 0, y: 0 };
let totalChips = { standard: 0, blue: 0, yellow: 0 };
let chipsCollected = { standard: 0, blue: 0, yellow: 0 };
let requiredChips = 0; // For standard door
let gameState = 'START'; // START, PLAYING, WON, DEAD
let enemies = [];
let lastEnemyMoveTime = 0;
const ENEMY_MOVE_INTERVAL = 400; // ms

// Assets
const images = {};
const assetNames = [
    'player', 'player-left', 'player-right', 'player-back', // Player views
    'wall', 'floor', 'exit',
    'chip', 'chip-blue', 'chip-yellow',
    'door-lock', 'door-unlock',
    'door-blue-lock', 'door-blue-unlock',
    'door-yellow-lock', 'door-yellow-unlock',
    'enemy' // Add enemy to assets
];
let assetsLoaded = 0;

function loadAssets() {
    assetNames.forEach(name => {
        const img = new Image();
        img.src = `assets/${name}.png`;
        img.onload = () => {
            assetsLoaded++;
            if (assetsLoaded === assetNames.length) {
                console.log('All assets loaded');
            }
        };
        images[name] = img;
    });
}

// Level Design
/*
Legend:
# : Wall
. : Floor
P : Player
C : Standard Chip
D : Standard Door (Red)
b : Blue Chip
B : Blue Door
y : Yellow Chip
Y : Yellow Door
E : Exit
*/

const levels = [
    // Level 1: "Just Two" - 10x10
    {
        map: [
            "##########",
            "#P...#...#",
            "#.##...#C#",
            "#....#...#",
            "###.######",
            "#...D....#",
            "#.####.###",
            "#....#...#",
            "####C###E#",
            "##########"
        ],
        requiredStandard: 2
    },
    // Level 2: "Three's Company" - 10x10
    {
        map: [
            "##########",
            "#P#C.....#",
            "#.#.####.#",
            "#.#.#....#",
            "#.#.#.##.#",
            "#...M..#C#",
            "#.####.###",
            "#.#C...D.#",
            "########E#",
            "##########"
        ],
        requiredStandard: 3
    },
    // Level 3: "Colorful Logic" - 10x10
    {
        map: [
            "##########",
            "#P.b.....#",
            "###.####.#",
            "#E#...b#.#",
            "#Y######B#",
            "#y.......#",
            "#######.##",
            "#...#...M#",
            "#y#...#..#",
            "##########"
        ],
        requiredStandard: 0
    },
    // Level 4: "Keys to Success"
    {
        map: [
            "##########",
            "#P..b..y.#",
            "#.######.#",
            "#...M...b#",
            "#####B####",
            "#C..y...M#",
            "######D###",
            "#E#....M.#",
            "#.Y..#...#",
            "##########"
        ],
        requiredStandard: 1
    },
    // Level 5: "The Gauntlet"
    {
        map: [
            "##########",
            "#..####.y#",
            "#......M.#",
            "#.######.#",
            "#M.......#",
            "##..Y...M#",
            "#..#E#...#",
            "#.######.#",
            "#...P#y..#",
            "##########"
        ],
        requiredStandard: 1
    }
];

function initGame() {
    startScreen.classList.add('hidden');
    currentLevelIdx = 0;
    loadLevel(currentLevelIdx);
    gameState = 'PLAYING';
    gameLoop();
}

function loadLevel(idx) {
    if (idx >= levels.length) {
        gameComplete();
        return;
    }

    const levelData = levels[idx];
    const rawMap = levelData.map;
    requiredChips = levelData.requiredStandard || 0;

    map = [];
    totalChips = { standard: 0, blue: 0, yellow: 0 };
    map = [];
    enemies = [];
    totalChips = { standard: 0, blue: 0, yellow: 0 };
    chipsCollected = { standard: 0, blue: 0, yellow: 0 };

    // Parse level
    for (let y = 0; y < rawMap.length; y++) {
        const row = rawMap[y].split('');
        const mapRow = [];
        for (let x = 0; x < row.length; x++) {
            const char = row[x];
            if (char === 'P') {
                player.x = x;
                player.y = y;
                player.view = 'front';
                mapRow.push('.');
            } else if (char === 'C') {
                totalChips.standard++;
                mapRow.push('C');
            } else if (char === 'b') {
                totalChips.blue++;
                mapRow.push('b');
            } else if (char === 'y') {
                totalChips.yellow++;
                totalChips.yellow++;
                mapRow.push('y');
            } else if (char === 'M') {
                enemies.push({ x: x, y: y, dx: 1, dy: 0 }); // Default move right
                mapRow.push('.'); // Enemy stands on floor
            } else {
                mapRow.push(char);
            }
        }
        map.push(mapRow);
    }

    updateHUD();
}

function updateHUD() {
    levelDisplay.innerText = currentLevelIdx + 1;

    let text = "";
    if (totalChips.standard > 0) {
        text += `RED: ${requiredChips - chipsCollected.standard} `;
    }
    if (totalChips.blue > 0) {
        text += `BLUE: ${2 - chipsCollected.blue} `;
    }
    if (totalChips.yellow > 0) {
        text += `YEL: ${2 - chipsCollected.yellow} `;
    }

    if (text === "") text = "OPEN";

    chipsDisplay.innerText = text;
}

function gameComplete() {
    gameState = 'WON';
    document.getElementById('message-title').innerText = "YOU WIN!";
    document.getElementById('message-subtitle').innerText = "All levels completed!";
    messageOverlay.classList.remove('hidden');
}

function levelComplete() {
    currentLevelIdx++;
    if (currentLevelIdx < levels.length) {
        document.getElementById('message-title').innerText = "LEVEL COMPLETE";
        document.getElementById('message-subtitle').innerText = "Press ENTER for next level";
        messageOverlay.classList.remove('hidden');
        gameState = 'LEVEL_TRANSITION';
    } else {
        gameComplete();
    }
}

function handleInput(e) {
    if (gameState === 'START') return;

    if (gameState === 'LEVEL_TRANSITION') {
        if (e.key === 'Enter') {
            messageOverlay.classList.add('hidden');
            loadLevel(currentLevelIdx);
            gameState = 'PLAYING';
        }
        return;
    }

    if (gameState === 'WON' || gameState === 'DEAD') return;

    let dx = 0, dy = 0;

    // View Handling
    let newView = 'front';
    if (e.key === 'ArrowUp' || e.key.toLowerCase() === 'w') { dy = -1; newView = 'back'; }
    else if (e.key === 'ArrowDown' || e.key.toLowerCase() === 's') { dy = 1; newView = 'front'; }
    else if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'a') { dx = -1; newView = 'left'; }
    else if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'd') { dx = 1; newView = 'right'; }
    else return;

    if (newView !== 'front') {
        player.view = newView;
        // Reset to front after 200ms
        clearTimeout(player.viewTimer);
        player.viewTimer = setTimeout(() => {
            player.view = 'front';
            draw();
        }, 200); // 200ms duration for the "move" pose
    } else {
        player.view = 'front';
    }

    attemptMove(dx, dy);
}

function attemptMove(dx, dy) {
    const targetX = player.x + dx;
    const targetY = player.y + dy;
    if (targetY < 0 || targetY >= map.length || targetX < 0 || targetX >= map[0].length) return;

    const tile = map[targetY][targetX];

    if (tile === '#') return; // Wall

    if (tile === 'D') {
        const remaining = requiredChips - chipsCollected.standard;
        if (remaining > 0) return;
    }
    if (tile === 'B') {
        if (chipsCollected.blue < 2) return;
    }
    if (tile === 'Y') {
        if (chipsCollected.yellow < 2) return;
    }

    if (tile === 'E') {
        levelComplete();
        player.x = targetX;
        player.y = targetY;
        return;
    }

    player.x = targetX;
    player.y = targetY;

    if (tile === 'C') {
        map[targetY][targetX] = '.';
        chipsCollected.standard++;
        soundManager.playCollectSound();
        updateHUD();
    } else if (tile === 'b') {
        map[targetY][targetX] = '.';
        chipsCollected.blue++;
        soundManager.playCollectSound();
        updateHUD();
    } else if (tile === 'y') {
        map[targetY][targetX] = '.';
        chipsCollected.yellow++;
        soundManager.playCollectSound();
        updateHUD();
    }

    checkCollisions();
}

function updateEnemies(timestamp) {
    if (gameState !== 'PLAYING') return;

    if (timestamp - lastEnemyMoveTime > ENEMY_MOVE_INTERVAL) {
        lastEnemyMoveTime = timestamp;

        enemies.forEach(enemy => {
            let nextX = enemy.x + enemy.dx;
            let nextY = enemy.y + enemy.dy;

            // Check bounds/walls
            if (nextY < 0 || nextY >= map.length || nextX < 0 || nextX >= map[0].length || map[nextY][nextX] !== '.') {
                // Hit wall or non-floor, flip direction
                enemy.dx *= -1;
                enemy.dy *= -1;
                // Optional: Check if the reversed direction is also blocked, but for back-and-forth this is fine.
            } else {
                enemy.x = nextX;
                enemy.y = nextY;
            }
        });

        checkCollisions();
    }
}

function checkCollisions() {
    for (const enemy of enemies) {
        if (enemy.x === player.x && enemy.y === player.y) {
            playerDie();
            return;
        }
    }
}

function playerDie() {
    soundManager.playDieSound();
    gameState = 'DEAD';
    document.getElementById('message-title').innerText = "OUCH!";
    document.getElementById('message-subtitle').innerText = "Watch out for bugs!";
    messageOverlay.classList.remove('hidden');

    setTimeout(() => {
        messageOverlay.classList.add('hidden');
        loadLevel(currentLevelIdx);
        gameState = 'PLAYING';
    }, 1500);
}

function draw() {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    if (gameState === 'START') return;

    for (let y = 0; y < map.length; y++) {
        for (let x = 0; x < map[y].length; x++) {
            const tile = map[y][x];

            ctx.filter = 'none';
            if (images['floor']) ctx.drawImage(images['floor'], x * TILE_SIZE, y * TILE_SIZE, TILE_SIZE, TILE_SIZE);

            if (tile === '#') {
                if (images['wall']) ctx.drawImage(images['wall'], x * TILE_SIZE, y * TILE_SIZE, TILE_SIZE, TILE_SIZE);
            }
            else if (tile === 'C') {
                if (images['chip']) ctx.drawImage(images['chip'], x * TILE_SIZE, y * TILE_SIZE, TILE_SIZE, TILE_SIZE);
            }
            else if (tile === 'b') {
                if (images['chip-blue']) ctx.drawImage(images['chip-blue'], x * TILE_SIZE, y * TILE_SIZE, TILE_SIZE, TILE_SIZE);
            }
            else if (tile === 'y') {
                if (images['chip-yellow']) ctx.drawImage(images['chip-yellow'], x * TILE_SIZE, y * TILE_SIZE, TILE_SIZE, TILE_SIZE);
            }
            else if (tile === 'D') {
                const unlocked = (chipsCollected.standard >= requiredChips);
                const sprite = unlocked ? 'door-unlock' : 'door-lock';

                if (unlocked) {
                    ctx.filter = 'hue-rotate(120deg) brightness(1.5)';
                } else {
                    ctx.filter = 'none';
                }

                if (images[sprite]) ctx.drawImage(images[sprite], x * TILE_SIZE, y * TILE_SIZE, TILE_SIZE, TILE_SIZE);
                ctx.filter = 'none';
            }
            else if (tile === 'B') {
                const unlocked = (chipsCollected.blue >= 2);
                const sprite = unlocked ? 'door-blue-unlock' : 'door-blue-lock';
                if (images[sprite]) ctx.drawImage(images[sprite], x * TILE_SIZE, y * TILE_SIZE, TILE_SIZE, TILE_SIZE);
            }
            else if (tile === 'Y') {
                const unlocked = (chipsCollected.yellow >= 2);
                const sprite = unlocked ? 'door-yellow-unlock' : 'door-yellow-lock';
                if (images[sprite]) ctx.drawImage(images[sprite], x * TILE_SIZE, y * TILE_SIZE, TILE_SIZE, TILE_SIZE);
            }
            else if (tile === 'E') {
                const time = Date.now() / 500;
                const scale = 1 + Math.sin(time) * 0.1;
                ctx.save();
                ctx.translate(x * TILE_SIZE + TILE_SIZE / 2, y * TILE_SIZE + TILE_SIZE / 2);
                ctx.scale(scale, scale);
                ctx.filter = 'brightness(1.5)';
                if (images['exit']) ctx.drawImage(images['exit'], -TILE_SIZE / 2, -TILE_SIZE / 2, TILE_SIZE, TILE_SIZE);
                ctx.restore();
            }
        }
    }

    if (images['player']) {
        // Draw player
        let spriteName = 'player';
        if (player.view && player.view !== 'front') {
            spriteName = 'player-' + player.view;
        }
        if (images[spriteName]) {
            ctx.drawImage(images[spriteName], player.x * TILE_SIZE, player.y * TILE_SIZE, TILE_SIZE, TILE_SIZE);
        } else if (images['player']) {
            // Fallback
            ctx.drawImage(images['player'], player.x * TILE_SIZE, player.y * TILE_SIZE, TILE_SIZE, TILE_SIZE);
        }

        if (images['enemy']) {
            enemies.forEach(enemy => {
                ctx.drawImage(images['enemy'], enemy.x * TILE_SIZE, enemy.y * TILE_SIZE, TILE_SIZE, TILE_SIZE);
            });
        }
    }

}

function gameLoop(timestamp) {
    updateEnemies(timestamp);
    draw();
    requestAnimationFrame(gameLoop);
}

loadAssets();
startBtn.addEventListener('click', () => {
    soundManager.init();
    soundManager.play(); // Auto-start music on game start
    initGame();
});
musicBtn.addEventListener('click', () => soundManager.toggle());
window.addEventListener('keydown', handleInput);
