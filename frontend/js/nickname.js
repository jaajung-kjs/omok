// 닉네임 설정 페이지 JavaScript

let ws = null;

// 페이지 로드 시 초기화
document.addEventListener('DOMContentLoaded', () => {
    const nicknameInput = document.getElementById('nicknameInput');
    const setNicknameBtn = document.getElementById('setNicknameBtn');
    const errorMessage = document.getElementById('errorMessage');

    // WebSocket 연결
    connectWebSocket();

    // 버튼 클릭 이벤트
    setNicknameBtn.addEventListener('click', () => {
        setNickname();
    });

    // 엔터 키 이벤트
    nicknameInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
            setNickname();
        }
    });

    function setNickname() {
        const nickname = nicknameInput.value.trim();

        if (!nickname) {
            showError('닉네임을 입력해주세요.');
            return;
        }

        if (nickname.length > 20) {
            showError('닉네임은 20자 이하로 입력해주세요.');
            return;
        }

        if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({
                type: 'set_nickname',
                nickname: nickname
            }));
            setNicknameBtn.disabled = true;
            setNicknameBtn.textContent = '처리 중...';
        } else {
            showError('서버 연결에 실패했습니다. 페이지를 새로고침해주세요.');
        }
    }

    function showError(message) {
        errorMessage.textContent = message;
        errorMessage.classList.add('show');
        setTimeout(() => {
            errorMessage.classList.remove('show');
        }, 3000);
    }
});

function connectWebSocket() {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;

    ws = new WebSocket(wsUrl);

    ws.onopen = () => {
        console.log('WebSocket 연결 성공');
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
            if (data.success) {
                // 닉네임을 로컬 스토리지에 저장
                sessionStorage.setItem('nickname', data.nickname);
                // 로비 페이지로 이동
                window.location.href = '/static/lobby.html';
            }
            break;

        case 'error':
            showError(data.message);
            document.getElementById('setNicknameBtn').disabled = false;
            document.getElementById('setNicknameBtn').textContent = '입장';
            break;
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
