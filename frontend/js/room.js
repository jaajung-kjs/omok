// 게임방 페이지 JavaScript

let ws = null;
let myNickname = '';
let currentRoom = null;
let gameState = null;
let isSpectator = false;

// 캔버스 관련
const BOARD_SIZE = 15;
const CELL_SIZE = 40;
const CANVAS_SIZE = CELL_SIZE * BOARD_SIZE;
let canvas, ctx;

// 페이지 로드 시 초기화
document.addEventListener('DOMContentLoaded', () => {
    // 닉네임 및 방 정보 확인
    myNickname = sessionStorage.getItem('nickname');
    const roomData = sessionStorage.getItem('currentRoom');

    if (!myNickname || !roomData) {
        window.location.href = '/';
        return;
    }

    currentRoom = JSON.parse(roomData);
    document.getElementById('userNickname').textContent = myNickname;
    document.getElementById('roomTitle').textContent = currentRoom.room_name;

    // 캔버스 초기화
    canvas = document.getElementById('gameCanvas');
    ctx = canvas.getContext('2d');
    canvas.width = CANVAS_SIZE;
    canvas.height = CANVAS_SIZE;

    drawBoard();

    // 캔버스 클릭 이벤트
    canvas.addEventListener('click', handleCanvasClick);

    // WebSocket 연결
    connectWebSocket();

    // 버튼 이벤트
    document.getElementById('leaveRoomBtn').addEventListener('click', leaveRoom);
    document.getElementById('startGameBtn').addEventListener('click', startGame);
    document.getElementById('sendChatBtn').addEventListener('click', sendChat);
    document.getElementById('chatInput').addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
            sendChat();
        }
    });
});

function connectWebSocket() {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;

    ws = new WebSocket(wsUrl);

    ws.onopen = () => {
        console.log('WebSocket 연결 성공');
        // 닉네임 재설정
        ws.send(JSON.stringify({
            type: 'set_nickname',
            nickname: myNickname
        }));

        // 방 정보가 있으면 자동으로 다시 입장 시도
        if (currentRoom && currentRoom.room_id) {
            setTimeout(() => {
                const isPlayer = currentRoom.players && currentRoom.players.includes(myNickname);
                const isSpectator = currentRoom.spectators && currentRoom.spectators.includes(myNickname);

                if (isPlayer || isSpectator) {
                    console.log('방 상태 복구 중...', currentRoom.room_id);
                    // 상태 복구는 서버에서 자동으로 처리될 수 있도록 대기
                }
            }, 100);
        }
    };

    ws.onmessage = (event) => {
        const data = JSON.parse(event.data);
        handleMessage(data);
    };

    ws.onerror = (error) => {
        console.error('WebSocket 에러:', error);
        showError('서버 연결에 실패했습니다.');
    };

    ws.onclose = () => {
        console.log('WebSocket 연결 종료');
    };
}

function handleMessage(data) {
    switch (data.type) {
        case 'nickname_set':
            console.log('닉네임 설정 완료');
            updateRoomUI(currentRoom);
            break;

        case 'player_joined':
        case 'spectator_joined':
            currentRoom = data.room;
            updateRoomUI(currentRoom);
            addChatMessage('시스템', `${data.nickname}님이 입장했습니다.`);
            break;

        case 'member_left':
            addChatMessage('시스템', `${data.nickname}님이 퇴장했습니다.`);
            break;

        case 'game_started':
            gameState = data.game_state;
            updateGameUI();
            addChatMessage('시스템', '게임이 시작되었습니다!');
            startTimer();
            break;

        case 'game_update':
            gameState = data.game_state;
            updateGameUI();
            break;

        case 'game_finished':
            gameState.is_finished = true;
            gameState.winner = data.winner;
            const reason = data.reason === 'timeout' ? '(시간 초과)' : '';
            addChatMessage('시스템', `게임 종료! ${data.winner}님이 승리했습니다! ${reason}`);
            alert(`게임 종료!\n${data.winner}님이 승리했습니다!`);
            stopTimer();
            break;

        case 'chat_message':
            addChatMessage(data.nickname, data.message);
            break;

        case 'error':
            showError(data.message);
            break;
    }
}

function updateRoomUI(room) {
    // 플레이어 목록 업데이트
    const playersList = document.getElementById('playersList');
    if (room.players && room.players.length > 0) {
        playersList.innerHTML = room.players.map(player =>
            `<div class="member-item">${escapeHtml(player)}</div>`
        ).join('');
    } else {
        playersList.innerHTML = '<p class="empty-message">플레이어가 없습니다.</p>';
    }

    // 관전자 목록 업데이트
    const spectatorsList = document.getElementById('spectatorsList');
    if (room.spectators && room.spectators.length > 0) {
        spectatorsList.innerHTML = room.spectators.map(spectator =>
            `<div class="member-item spectator">${escapeHtml(spectator)}</div>`
        ).join('');
    } else {
        spectatorsList.innerHTML = '<p class="empty-message">관전자가 없습니다.</p>';
    }

    // 게임 시작 버튼 표시 (방장이고 플레이어가 2명인 경우)
    const startGameBtn = document.getElementById('startGameBtn');
    if (room.creator === myNickname && room.players.length === 2 && room.status === 'waiting') {
        startGameBtn.style.display = 'block';
    } else {
        startGameBtn.style.display = 'none';
    }

    // 관전자 여부 확인
    isSpectator = room.spectators && room.spectators.includes(myNickname);
}

function updateGameUI() {
    if (!gameState) return;

    // 플레이어 이름 표시
    document.getElementById('blackPlayer').textContent = gameState.black_player;
    document.getElementById('whitePlayer').textContent = gameState.white_player;

    // 게임 상태 표시
    const gameStatus = document.getElementById('gameStatus');
    if (gameState.is_finished) {
        gameStatus.textContent = `게임 종료 - ${gameState.winner}님 승리!`;
        gameStatus.style.color = '#4CAF50';
    } else {
        const currentPlayerName = gameState.current_player;
        const turnColor = gameState.current_turn === 1 ? '흑돌' : '백돌';
        gameStatus.textContent = `${currentPlayerName}님의 차례 (${turnColor})`;
        gameStatus.style.color = '#2196F3';
    }

    // 턴 인디케이터
    const turnIndicator = document.getElementById('turnIndicator');
    if (gameState.is_finished) {
        turnIndicator.textContent = '게임 종료';
        turnIndicator.style.background = '#ffebee';
        turnIndicator.style.color = '#c62828';
    } else {
        const isMyTurn = gameState.current_player === myNickname;
        turnIndicator.textContent = isMyTurn ? '당신의 차례입니다!' : `${gameState.current_player}님의 차례`;
        turnIndicator.style.background = isMyTurn ? '#c8e6c9' : '#e3f2fd';
        turnIndicator.style.color = isMyTurn ? '#2e7d32' : '#1976d2';
    }

    // 타이머 업데이트
    updateTimer(gameState.remaining_time);

    // 보드 다시 그리기
    drawBoard();
    drawStones();
}

function drawBoard() {
    // 배경
    ctx.fillStyle = '#f0d9b5';
    ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

    // 그리드
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 1;

    for (let i = 0; i < BOARD_SIZE; i++) {
        // 가로선
        ctx.beginPath();
        ctx.moveTo(CELL_SIZE / 2, CELL_SIZE / 2 + i * CELL_SIZE);
        ctx.lineTo(CANVAS_SIZE - CELL_SIZE / 2, CELL_SIZE / 2 + i * CELL_SIZE);
        ctx.stroke();

        // 세로선
        ctx.beginPath();
        ctx.moveTo(CELL_SIZE / 2 + i * CELL_SIZE, CELL_SIZE / 2);
        ctx.lineTo(CELL_SIZE / 2 + i * CELL_SIZE, CANVAS_SIZE - CELL_SIZE / 2);
        ctx.stroke();
    }

    // 화점 (중앙, 4개 모서리)
    const stars = [
        [3, 3], [3, 11], [11, 3], [11, 11], [7, 7]
    ];
    ctx.fillStyle = '#000';
    stars.forEach(([row, col]) => {
        ctx.beginPath();
        ctx.arc(
            CELL_SIZE / 2 + col * CELL_SIZE,
            CELL_SIZE / 2 + row * CELL_SIZE,
            3,
            0,
            Math.PI * 2
        );
        ctx.fill();
    });
}

function drawStones() {
    if (!gameState || !gameState.board) return;

    // 돌 그리기
    for (let row = 0; row < BOARD_SIZE; row++) {
        for (let col = 0; col < BOARD_SIZE; col++) {
            const stone = gameState.board[row][col];
            if (stone === 1 || stone === 2) {
                drawStone(row, col, stone);
            }
        }
    }

    // 마지막 착수 위치 표시
    if (gameState.last_move) {
        const [row, col, color] = gameState.last_move;
        drawLastMoveMarker(row, col);
    }

    // 쌍삼 금지 위치 표시 (X)
    if (!gameState.is_finished && gameState.forbidden_positions) {
        gameState.forbidden_positions.forEach(([row, col]) => {
            drawForbiddenMarker(row, col);
        });
    }
}

function drawStone(row, col, color) {
    const x = CELL_SIZE / 2 + col * CELL_SIZE;
    const y = CELL_SIZE / 2 + row * CELL_SIZE;
    const radius = CELL_SIZE / 2 - 2;

    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);

    if (color === 1) {
        // 흑돌
        ctx.fillStyle = '#000';
        ctx.fill();
    } else if (color === 2) {
        // 백돌
        ctx.fillStyle = '#fff';
        ctx.fill();
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 1;
        ctx.stroke();
    }
}

function drawLastMoveMarker(row, col) {
    const x = CELL_SIZE / 2 + col * CELL_SIZE;
    const y = CELL_SIZE / 2 + row * CELL_SIZE;

    ctx.strokeStyle = '#f00';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 8, 0, Math.PI * 2);
    ctx.stroke();
}

function drawForbiddenMarker(row, col) {
    const x = CELL_SIZE / 2 + col * CELL_SIZE;
    const y = CELL_SIZE / 2 + row * CELL_SIZE;
    const size = 8;

    ctx.strokeStyle = '#f00';
    ctx.lineWidth = 2;

    // X 표시
    ctx.beginPath();
    ctx.moveTo(x - size, y - size);
    ctx.lineTo(x + size, y + size);
    ctx.moveTo(x + size, y - size);
    ctx.lineTo(x - size, y + size);
    ctx.stroke();
}

function handleCanvasClick(event) {
    if (!gameState || gameState.is_finished || isSpectator) {
        return;
    }

    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;

    // 클릭한 좌표를 보드 좌표로 변환
    const col = Math.round((x - CELL_SIZE / 2) / CELL_SIZE);
    const row = Math.round((y - CELL_SIZE / 2) / CELL_SIZE);

    // 유효한 범위인지 확인
    if (row >= 0 && row < BOARD_SIZE && col >= 0 && col < BOARD_SIZE) {
        placeStone(row, col);
    }
}

function placeStone(row, col) {
    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({
            type: 'place_stone',
            row: row,
            col: col
        }));
    }
}

let timerInterval = null;

function startTimer() {
    stopTimer();
    timerInterval = setInterval(() => {
        if (gameState && !gameState.is_finished) {
            const time = gameState.remaining_time;
            updateTimer(time);

            if (time > 0) {
                gameState.remaining_time = time - 1;
            }
        }
    }, 1000);
}

function stopTimer() {
    if (timerInterval) {
        clearInterval(timerInterval);
        timerInterval = null;
    }
}

function updateTimer(time) {
    const timerEl = document.getElementById('timer');
    timerEl.textContent = time;

    if (time <= 5) {
        timerEl.style.color = '#f44336';
        timerEl.style.fontWeight = 'bold';
    } else if (time <= 10) {
        timerEl.style.color = '#ff9800';
    } else {
        timerEl.style.color = '#4CAF50';
    }
}

function startGame() {
    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({
            type: 'start_game'
        }));
    }
}

function leaveRoom() {
    if (confirm('방을 나가시겠습니까?')) {
        if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({
                type: 'leave_room'
            }));
        }
        stopTimer();
        sessionStorage.removeItem('currentRoom');
        window.location.href = '/static/lobby.html';
    }
}

function sendChat() {
    const chatInput = document.getElementById('chatInput');
    const message = chatInput.value.trim();

    if (!message) return;

    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({
            type: 'chat',
            message: message
        }));
        chatInput.value = '';
    }
}

function addChatMessage(nickname, message) {
    const chatMessages = document.getElementById('chatMessages');
    const messageEl = document.createElement('div');
    messageEl.className = 'chat-message';

    messageEl.innerHTML = `
        <span class="chat-message-nickname">${escapeHtml(nickname)}:</span>
        <span class="chat-message-text">${escapeHtml(message)}</span>
    `;

    chatMessages.appendChild(messageEl);
    chatMessages.scrollTop = chatMessages.scrollHeight;
}

function showError(message) {
    const errorMessage = document.getElementById('errorMessage');
    errorMessage.textContent = message;
    errorMessage.classList.add('show');
    setTimeout(() => {
        errorMessage.classList.remove('show');
    }, 3000);
}

function escapeHtml(text) {
    const map = {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
    };
    return text.replace(/[&<>"']/g, m => map[m]);
}

// 페이지 언로드 시 (탭 닫힘 또는 새로고침)
window.addEventListener('beforeunload', (e) => {
    // 방 나가기 메시지 전송 (동기적으로)
    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({
            type: 'leave_room'
        }));
    }
    stopTimer();
    // sessionStorage 클리어 (실제 탭이 닫힐 때)
    sessionStorage.removeItem('currentRoom');
});
