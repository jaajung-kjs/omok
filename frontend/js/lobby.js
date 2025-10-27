// 로비 페이지 JavaScript

let ws = null;
let myNickname = '';

// 페이지 로드 시 초기화
document.addEventListener('DOMContentLoaded', () => {
    // 닉네임 확인
    myNickname = sessionStorage.getItem('nickname');
    if (!myNickname) {
        // 닉네임이 없으면 메인 페이지로 리다이렉트
        window.location.href = '/';
        return;
    }

    document.getElementById('userNickname').textContent = myNickname;

    // WebSocket 연결
    connectWebSocket();

    // 버튼 이벤트
    const createRoomBtn = document.getElementById('createRoomBtn');
    const roomNameInput = document.getElementById('roomNameInput');

    createRoomBtn.addEventListener('click', () => {
        createRoom();
    });

    roomNameInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
            createRoom();
        }
    });

    function createRoom() {
        const roomName = roomNameInput.value.trim();

        if (!roomName) {
            showError('방 이름을 입력해주세요.');
            return;
        }

        if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({
                type: 'create_room',
                room_name: roomName
            }));
        }
    }
});

function connectWebSocket() {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;

    ws = new WebSocket(wsUrl);

    ws.onopen = () => {
        console.log('WebSocket 연결 성공');
        // 닉네임 재설정 (연결이 끊어졌을 수 있음)
        ws.send(JSON.stringify({
            type: 'set_nickname',
            nickname: myNickname
        }));

        // 약간의 지연 후 방 목록 요청 (닉네임 설정이 완료될 때까지 대기)
        setTimeout(() => {
            ws.send(JSON.stringify({
                type: 'get_rooms'
            }));
        }, 100);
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
        // 재연결 시도
        setTimeout(() => {
            if (window.location.pathname.includes('lobby')) {
                connectWebSocket();
            }
        }, 3000);
    };
}

function handleMessage(data) {
    switch (data.type) {
        case 'nickname_set':
            console.log('닉네임 설정 완료:', data.nickname);
            break;

        case 'room_list':
        case 'room_list_update':
            updateRoomList(data.rooms);
            break;

        case 'room_created':
            // 방 생성 성공 - 방으로 이동
            sessionStorage.setItem('currentRoom', JSON.stringify(data.room));
            window.location.href = '/static/room.html';
            break;

        case 'room_joined':
            // 방 입장 성공 - 방으로 이동
            sessionStorage.setItem('currentRoom', JSON.stringify(data.room));
            window.location.href = '/static/room.html';
            break;

        case 'error':
            showError(data.message);
            break;
    }
}

function updateRoomList(rooms) {
    const roomsList = document.getElementById('roomsList');

    if (!rooms || rooms.length === 0) {
        roomsList.innerHTML = '<p class="empty-message">대기 중인 방이 없습니다.</p>';
        return;
    }

    roomsList.innerHTML = '';

    rooms.forEach(room => {
        const roomCard = createRoomCard(room);
        roomsList.appendChild(roomCard);
    });
}

function createRoomCard(room) {
    const card = document.createElement('div');
    card.className = 'room-card';

    card.innerHTML = `
        <div class="room-card-header">
            <h3>${escapeHtml(room.room_name)}</h3>
            <span class="room-card-badge">${room.player_count}/${room.max_players}</span>
        </div>
        <div class="room-card-info">
            <p>방장: ${escapeHtml(room.creator)}</p>
            <p>상태: ${room.status === 'waiting' ? '대기 중' : '게임 중'}</p>
        </div>
    `;

    card.addEventListener('click', () => {
        joinRoom(room.room_id, room.is_full);
    });

    return card;
}

function joinRoom(roomId, isFull) {
    if (isFull) {
        // 관전 입장
        if (confirm('방이 가득 찼습니다. 관전하시겠습니까?')) {
            ws.send(JSON.stringify({
                type: 'spectate_room',
                room_id: roomId
            }));
        }
    } else {
        // 플레이어로 입장
        ws.send(JSON.stringify({
            type: 'join_room',
            room_id: roomId
        }));
    }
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

// 페이지 언로드 시 정리
window.addEventListener('beforeunload', (e) => {
    // 탭이 실제로 닫히는 경우에만 서버에 알림
    // (페이지 이동은 새 페이지에서 자동으로 처리됨)
});
