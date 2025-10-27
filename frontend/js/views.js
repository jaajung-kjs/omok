// 뷰 관리 모듈
// 각 뷰의 로직과 렌더링 담당

const Views = {
    currentView: 'nickname',
    myNickname: '',
    currentRoom: null,
    gameState: null,
    isSpectator: false,
    timerInterval: null,

    // 캔버스 관련
    BOARD_SIZE: 15,
    CELL_SIZE: 40,
    canvas: null,
    ctx: null,

    /**
     * 초기화
     */
    init() {
        this.setupNicknameView();
        this.setupLobbyView();
        this.setupRoomView();
        this.setupWebSocketHandlers();
    },

    /**
     * 뷰 전환
     */
    showView(viewName) {
        // 모든 뷰 숨기기
        document.querySelectorAll('.view').forEach(view => {
            view.style.display = 'none';
        });

        // 타이머 정리
        if (viewName !== 'room') {
            this.stopTimer();
        }

        // 선택한 뷰만 표시
        const viewElement = document.getElementById(`${viewName}View`);
        if (viewElement) {
            viewElement.style.display = 'block';
            this.currentView = viewName;
            console.log('📺 View changed to:', viewName);

            // 뷰별 초기화
            if (viewName === 'lobby') {
                this.onLobbyViewEnter();
            } else if (viewName === 'room') {
                this.onRoomViewEnter();
            }
        }
    },

    /**
     * 에러 메시지 표시
     */
    showError(message, viewName = null) {
        const targetView = viewName || this.currentView;
        let errorElement;

        if (targetView === 'nickname') {
            errorElement = document.getElementById('errorMessage');
        } else if (targetView === 'lobby') {
            errorElement = document.getElementById('lobbyErrorMessage');
        } else if (targetView === 'room') {
            errorElement = document.getElementById('roomErrorMessage');
        }

        if (errorElement) {
            errorElement.textContent = message;
            errorElement.classList.add('show');
            setTimeout(() => {
                errorElement.classList.remove('show');
            }, 3000);
        }
    },

    /**
     * HTML 이스케이프
     */
    escapeHtml(text) {
        const map = {
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#039;'
        };
        return text.replace(/[&<>"']/g, m => map[m]);
    },

    // ==================== 닉네임 뷰 ====================

    setupNicknameView() {
        const nicknameInput = document.getElementById('nicknameInput');
        const setNicknameBtn = document.getElementById('setNicknameBtn');

        const setNickname = () => {
            const nickname = nicknameInput.value.trim();

            if (!nickname) {
                this.showError('닉네임을 입력해주세요.', 'nickname');
                return;
            }

            if (nickname.length > 20) {
                this.showError('닉네임은 20자 이하로 입력해주세요.', 'nickname');
                return;
            }

            if (WebSocketManager.isConnected()) {
                WebSocketManager.send('set_nickname', { nickname });
                setNicknameBtn.disabled = true;
                setNicknameBtn.textContent = '처리 중...';
            } else {
                this.showError('서버 연결에 실패했습니다.', 'nickname');
            }
        };

        setNicknameBtn.addEventListener('click', setNickname);
        nicknameInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') setNickname();
        });
    },

    handleNicknameSet(data) {
        if (data.success) {
            this.myNickname = data.nickname;
            sessionStorage.setItem('nickname', data.nickname);
            console.log('✅ Nickname set:', data.nickname);

            // 로비로 이동
            this.showView('lobby');

            // 방 목록 요청
            setTimeout(() => {
                WebSocketManager.send('get_rooms');
            }, 100);
        }
    },

    // ==================== 로비 뷰 ====================

    setupLobbyView() {
        const roomNameInput = document.getElementById('roomNameInput');
        const createRoomBtn = document.getElementById('createRoomBtn');

        const createRoom = () => {
            const roomName = roomNameInput.value.trim();

            if (!roomName) {
                this.showError('방 이름을 입력해주세요.', 'lobby');
                return;
            }

            WebSocketManager.send('create_room', { room_name: roomName });
            roomNameInput.value = '';
        };

        createRoomBtn.addEventListener('click', createRoom);
        roomNameInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') createRoom();
        });
    },

    onLobbyViewEnter() {
        // 사용자 닉네임 표시
        document.getElementById('userNickname').textContent = this.myNickname;

        // 방 목록 요청
        WebSocketManager.send('get_rooms');
    },

    updateRoomList(rooms) {
        const roomsList = document.getElementById('roomsList');

        if (!rooms || rooms.length === 0) {
            roomsList.innerHTML = '<p class="empty-message">대기 중인 방이 없습니다.</p>';
            return;
        }

        roomsList.innerHTML = '';

        rooms.forEach(room => {
            const roomCard = this.createRoomCard(room);
            roomsList.appendChild(roomCard);
        });
    },

    createRoomCard(room) {
        const card = document.createElement('div');
        card.className = 'room-card';

        card.innerHTML = `
            <div class="room-card-header">
                <h3>${this.escapeHtml(room.room_name)}</h3>
                <span class="room-card-badge">${room.player_count}/${room.max_players}</span>
            </div>
            <div class="room-card-info">
                <p>방장: ${this.escapeHtml(room.creator)}</p>
                <p>상태: ${room.status === 'waiting' ? '대기 중' : '게임 중'}</p>
            </div>
        `;

        card.addEventListener('click', () => {
            this.joinRoom(room);
        });

        return card;
    },

    joinRoom(room) {
        // 게임 중이면 관전만 가능
        if (room.status === 'playing') {
            if (confirm('게임이 진행 중입니다. 관전하시겠습니까?')) {
                WebSocketManager.send('spectate_room', { room_id: room.room_id });
            }
        }
        // 방이 가득 찼으면 관전 제안
        else if (room.is_full) {
            if (confirm('방이 가득 찼습니다. 관전하시겠습니까?')) {
                WebSocketManager.send('spectate_room', { room_id: room.room_id });
            }
        }
        // 일반 입장
        else {
            WebSocketManager.send('join_room', { room_id: room.room_id });
        }
    },

    handleRoomCreated(data) {
        this.currentRoom = data.room;
        sessionStorage.setItem('currentRoom', JSON.stringify(data.room));
        this.showView('room');
    },

    handleRoomJoined(data) {
        this.currentRoom = data.room;
        sessionStorage.setItem('currentRoom', JSON.stringify(data.room));
        this.showView('room');
    },

    handleSpectateJoined(data) {
        this.currentRoom = data.room;
        sessionStorage.setItem('currentRoom', JSON.stringify(data.room));

        // 게임 상태가 있으면 설정
        if (data.game_state) {
            this.gameState = data.game_state;
        }

        this.showView('room');

        // 게임 상태가 있으면 UI 업데이트 및 타이머 시작
        if (data.game_state) {
            setTimeout(() => {
                this.updateGameUI();
                if (!data.game_state.is_finished) {
                    this.startTimer();
                }
            }, 100);
        }
    },

    // ==================== 게임방 뷰 ====================

    setupRoomView() {
        // 캔버스 초기화
        this.canvas = document.getElementById('gameCanvas');
        this.ctx = this.canvas.getContext('2d');
        const CANVAS_SIZE = this.CELL_SIZE * this.BOARD_SIZE;
        this.canvas.width = CANVAS_SIZE;
        this.canvas.height = CANVAS_SIZE;

        this.drawBoard();

        // 캔버스 클릭 이벤트
        this.canvas.addEventListener('click', (e) => this.handleCanvasClick(e));

        // 버튼 이벤트
        document.getElementById('leaveRoomBtn').addEventListener('click', () => this.leaveRoom());
        document.getElementById('startGameBtn').addEventListener('click', () => this.startGame());
        document.getElementById('joinAsPlayerBtn').addEventListener('click', () => this.joinAsPlayer());
        document.getElementById('sendChatBtn').addEventListener('click', () => this.sendChat());
        document.getElementById('chatInput').addEventListener('keypress', (e) => {
            if (e.key === 'Enter') this.sendChat();
        });
    },

    onRoomViewEnter() {
        if (this.currentRoom) {
            document.getElementById('roomUserNickname').textContent = this.myNickname;
            document.getElementById('roomTitle').textContent = this.currentRoom.room_name;
            this.updateRoomUI(this.currentRoom);
        }
    },

    updateRoomUI(room) {
        this.currentRoom = room;

        // 플레이어 목록 (승패 기록 포함)
        const playersList = document.getElementById('playersList');
        if (room.players && room.players.length > 0) {
            playersList.innerHTML = room.players.map(player => {
                const record = room.win_records && room.win_records[player]
                    ? room.win_records[player]
                    : {wins: 0, losses: 0};
                return `<div class="member-item">
                    ${this.escapeHtml(player)}
                    <span class="win-record">(${record.wins}승 ${record.losses}패)</span>
                </div>`;
            }).join('');
        } else {
            playersList.innerHTML = '<p class="empty-message">플레이어가 없습니다.</p>';
        }

        // 관전자 목록
        const spectatorsList = document.getElementById('spectatorsList');
        if (room.spectators && room.spectators.length > 0) {
            spectatorsList.innerHTML = room.spectators.map(spectator =>
                `<div class="member-item spectator">${this.escapeHtml(spectator)}</div>`
            ).join('');
        } else {
            spectatorsList.innerHTML = '<p class="empty-message">관전자가 없습니다.</p>';
        }

        // 게임 시작 버튼
        const startGameBtn = document.getElementById('startGameBtn');
        if (room.creator === this.myNickname && room.players.length === 2 && room.status === 'waiting') {
            startGameBtn.style.display = 'block';
        } else {
            startGameBtn.style.display = 'none';
        }

        // 관전자 여부
        this.isSpectator = room.spectators && room.spectators.includes(this.myNickname);

        // 플레이어로 참가 버튼 (관전자일 때만 표시)
        const joinAsPlayerBtn = document.getElementById('joinAsPlayerBtn');
        if (this.isSpectator && !room.is_full && room.status === 'waiting') {
            joinAsPlayerBtn.style.display = 'block';
        } else {
            joinAsPlayerBtn.style.display = 'none';
        }
    },

    updateGameUI() {
        if (!this.gameState) return;

        // 플레이어 이름
        document.getElementById('blackPlayer').textContent = this.gameState.black_player;
        document.getElementById('whitePlayer').textContent = this.gameState.white_player;

        // 게임 상태
        const gameStatus = document.getElementById('gameStatus');
        if (this.gameState.is_finished) {
            gameStatus.textContent = `게임 종료 - ${this.gameState.winner}님 승리!`;
            gameStatus.style.color = '#4CAF50';
        } else {
            const currentPlayerName = this.gameState.current_player;
            const turnColor = this.gameState.current_turn === 1 ? '흑돌' : '백돌';
            gameStatus.textContent = `${currentPlayerName}님의 차례 (${turnColor})`;
            gameStatus.style.color = '#2196F3';
        }

        // 턴 인디케이터 제거됨

        // 타이머
        this.updateTimer(this.gameState.remaining_time);

        // 보드 다시 그리기
        this.drawBoard();
        this.drawStones();
    },

    drawBoard() {
        const CANVAS_SIZE = this.CELL_SIZE * this.BOARD_SIZE;

        // 배경
        this.ctx.fillStyle = '#f0d9b5';
        this.ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

        // 그리드
        this.ctx.strokeStyle = '#000';
        this.ctx.lineWidth = 1;

        for (let i = 0; i < this.BOARD_SIZE; i++) {
            // 가로선
            this.ctx.beginPath();
            this.ctx.moveTo(this.CELL_SIZE / 2, this.CELL_SIZE / 2 + i * this.CELL_SIZE);
            this.ctx.lineTo(CANVAS_SIZE - this.CELL_SIZE / 2, this.CELL_SIZE / 2 + i * this.CELL_SIZE);
            this.ctx.stroke();

            // 세로선
            this.ctx.beginPath();
            this.ctx.moveTo(this.CELL_SIZE / 2 + i * this.CELL_SIZE, this.CELL_SIZE / 2);
            this.ctx.lineTo(this.CELL_SIZE / 2 + i * this.CELL_SIZE, CANVAS_SIZE - this.CELL_SIZE / 2);
            this.ctx.stroke();
        }

        // 화점
        const stars = [[3, 3], [3, 11], [11, 3], [11, 11], [7, 7]];
        this.ctx.fillStyle = '#000';
        stars.forEach(([row, col]) => {
            this.ctx.beginPath();
            this.ctx.arc(
                this.CELL_SIZE / 2 + col * this.CELL_SIZE,
                this.CELL_SIZE / 2 + row * this.CELL_SIZE,
                3, 0, Math.PI * 2
            );
            this.ctx.fill();
        });
    },

    drawStones() {
        if (!this.gameState || !this.gameState.board) return;

        // 돌 그리기
        for (let row = 0; row < this.BOARD_SIZE; row++) {
            for (let col = 0; col < this.BOARD_SIZE; col++) {
                const stone = this.gameState.board[row][col];
                if (stone === 1 || stone === 2) {
                    this.drawStone(row, col, stone);
                }
            }
        }

        // 마지막 착수 위치 표시
        if (this.gameState.last_move) {
            const [row, col] = this.gameState.last_move;
            this.drawLastMoveMarker(row, col);
        }

        // 쌍삼 금지 위치 표시
        if (!this.gameState.is_finished && this.gameState.forbidden_positions) {
            this.gameState.forbidden_positions.forEach(([row, col]) => {
                this.drawForbiddenMarker(row, col);
            });
        }
    },

    drawStone(row, col, color) {
        const x = this.CELL_SIZE / 2 + col * this.CELL_SIZE;
        const y = this.CELL_SIZE / 2 + row * this.CELL_SIZE;
        const radius = this.CELL_SIZE / 2 - 2;

        this.ctx.beginPath();
        this.ctx.arc(x, y, radius, 0, Math.PI * 2);

        if (color === 1) {
            this.ctx.fillStyle = '#000';
            this.ctx.fill();
        } else if (color === 2) {
            this.ctx.fillStyle = '#fff';
            this.ctx.fill();
            this.ctx.strokeStyle = '#000';
            this.ctx.lineWidth = 1;
            this.ctx.stroke();
        }
    },

    drawLastMoveMarker(row, col) {
        const x = this.CELL_SIZE / 2 + col * this.CELL_SIZE;
        const y = this.CELL_SIZE / 2 + row * this.CELL_SIZE;

        this.ctx.strokeStyle = '#f00';
        this.ctx.lineWidth = 2;
        this.ctx.beginPath();
        this.ctx.arc(x, y, 8, 0, Math.PI * 2);
        this.ctx.stroke();
    },

    drawForbiddenMarker(row, col) {
        const x = this.CELL_SIZE / 2 + col * this.CELL_SIZE;
        const y = this.CELL_SIZE / 2 + row * this.CELL_SIZE;
        const size = 8;

        this.ctx.strokeStyle = '#f00';
        this.ctx.lineWidth = 2;

        this.ctx.beginPath();
        this.ctx.moveTo(x - size, y - size);
        this.ctx.lineTo(x + size, y + size);
        this.ctx.moveTo(x + size, y - size);
        this.ctx.lineTo(x - size, y + size);
        this.ctx.stroke();
    },

    handleCanvasClick(event) {
        if (!this.gameState || this.gameState.is_finished || this.isSpectator) {
            return;
        }

        const rect = this.canvas.getBoundingClientRect();
        const x = event.clientX - rect.left;
        const y = event.clientY - rect.top;

        const col = Math.round((x - this.CELL_SIZE / 2) / this.CELL_SIZE);
        const row = Math.round((y - this.CELL_SIZE / 2) / this.CELL_SIZE);

        if (row >= 0 && row < this.BOARD_SIZE && col >= 0 && col < this.BOARD_SIZE) {
            WebSocketManager.send('place_stone', { row, col });
        }
    },

    startTimer() {
        this.stopTimer();
        this.timerInterval = setInterval(() => {
            if (this.gameState && !this.gameState.is_finished) {
                const time = this.gameState.remaining_time;
                this.updateTimer(time);

                if (time > 0) {
                    this.gameState.remaining_time = time - 1;
                }
            }
        }, 1000);
    },

    stopTimer() {
        if (this.timerInterval) {
            clearInterval(this.timerInterval);
            this.timerInterval = null;
        }
    },

    updateTimer(time) {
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
    },

    startGame() {
        WebSocketManager.send('start_game');
    },

    joinAsPlayer() {
        WebSocketManager.send('join_as_player');
    },

    leaveRoom() {
        if (confirm('방을 나가시겠습니까?')) {
            WebSocketManager.send('leave_room');
            this.stopTimer();
            this.gameState = null;
            this.currentRoom = null;
            sessionStorage.removeItem('currentRoom');
            this.showView('lobby');
        }
    },

    sendChat() {
        const chatInput = document.getElementById('chatInput');
        const message = chatInput.value.trim();

        if (!message) return;

        WebSocketManager.send('chat', { message });
        chatInput.value = '';
    },

    addChatMessage(nickname, message) {
        const chatMessages = document.getElementById('chatMessages');
        const messageEl = document.createElement('div');
        messageEl.className = 'chat-message';

        messageEl.innerHTML = `
            <span class="chat-message-nickname">${this.escapeHtml(nickname)}:</span>
            <span class="chat-message-text">${this.escapeHtml(message)}</span>
        `;

        chatMessages.appendChild(messageEl);
        chatMessages.scrollTop = chatMessages.scrollHeight;
    },

    // ==================== WebSocket 핸들러 ====================

    setupWebSocketHandlers() {
        // 닉네임 설정
        WebSocketManager.on('nickname_set', (data) => this.handleNicknameSet(data));

        // 방 목록
        WebSocketManager.on('room_list', (data) => this.updateRoomList(data.rooms));
        WebSocketManager.on('room_list_update', (data) => {
            if (this.currentView === 'lobby') {
                this.updateRoomList(data.rooms);
            }
        });

        // 방 생성/입장
        WebSocketManager.on('room_created', (data) => this.handleRoomCreated(data));
        WebSocketManager.on('room_joined', (data) => this.handleRoomJoined(data));
        WebSocketManager.on('spectate_joined', (data) => this.handleSpectateJoined(data));

        // 방 멤버 변경
        WebSocketManager.on('player_joined', (data) => {
            this.updateRoomUI(data.room);
            this.addChatMessage('시스템', `${data.nickname}님이 입장했습니다.`);
        });

        WebSocketManager.on('spectator_joined', (data) => {
            this.updateRoomUI(data.room);
            this.addChatMessage('시스템', `${data.nickname}님이 입장했습니다.`);
        });

        WebSocketManager.on('member_left', (data) => {
            if (data.room) {
                this.updateRoomUI(data.room);
            }
            this.addChatMessage('시스템', `${data.nickname}님이 퇴장했습니다.`);
        });

        // 관전자 -> 플레이어 전환
        WebSocketManager.on('spectator_to_player', (data) => {
            this.updateRoomUI(data.room);
            this.addChatMessage('시스템', `${data.nickname}님이 플레이어로 참가했습니다.`);
        });

        WebSocketManager.on('join_as_player_success', (data) => {
            this.updateRoomUI(data.room);
            this.isSpectator = false;
        });

        // 게임 시작
        WebSocketManager.on('game_started', (data) => {
            this.gameState = data.game_state;
            if (data.room) {
                this.updateRoomUI(data.room);
            }
            this.updateGameUI();
            this.addChatMessage('시스템', '게임이 시작되었습니다!');
            this.startTimer();
        });

        // 게임 업데이트
        WebSocketManager.on('game_update', (data) => {
            this.gameState = data.game_state;
            this.updateGameUI();
        });

        // 게임 종료
        WebSocketManager.on('game_finished', (data) => {
            this.gameState.is_finished = true;
            this.gameState.winner = data.winner;

            // 종료 사유 처리
            let reason = '';
            if (data.reason === 'timeout') {
                reason = '(시간 초과)';
            } else if (data.reason) {
                reason = `(${data.reason})`;
            }

            // 방 정보 업데이트 (승패 기록 포함)
            if (data.room) {
                this.updateRoomUI(data.room);
            }

            this.addChatMessage('시스템', `게임 종료! ${data.winner}님이 승리했습니다! ${reason}`);
            this.updateGameUI(); // UI 업데이트 추가

            // 승자 정보 표시
            const isWinner = data.winner === this.myNickname;
            const resultText = isWinner ? '승리했습니다!' : '패배했습니다.';
            const winnerColor = this.gameState.black_player === data.winner ? '흑돌' : '백돌';
            alert(`게임 종료!\n${data.winner}님(${winnerColor})이 ${resultText}\n${reason}`);
            this.stopTimer();
        });

        // 채팅
        WebSocketManager.on('chat_message', (data) => {
            this.addChatMessage(data.nickname, data.message);
        });

        // 에러
        WebSocketManager.on('error', (data) => {
            this.showError(data.message);
        });
    }
};

// 전역 객체로 등록
window.Views = Views;
