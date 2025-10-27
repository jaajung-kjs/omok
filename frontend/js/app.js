// 애플리케이션 메인 진입점
// SPA 초기화 및 라이프사이클 관리

const App = {
    isClosing: false,

    /**
     * 애플리케이션 초기화
     */
    init() {
        console.log('🚀 Omok Game SPA Starting...');

        // WebSocket 연결
        WebSocketManager.connect();

        // 연결 성공 시 뷰 초기화
        WebSocketManager.on('connected', () => {
            this.onConnected();
        });

        // 연결 해제 시 처리
        WebSocketManager.on('disconnected', (event) => {
            this.onDisconnected(event);
        });

        // 뷰 초기화
        Views.init();

        // 초기 뷰 표시
        Views.showView('nickname');

        // 탭 닫힘 감지 설정
        this.setupTabCloseDetection();

        console.log('✅ Application initialized');
    },

    /**
     * WebSocket 연결 성공 처리
     */
    onConnected() {
        console.log('✅ Connected to server');

        // 세션 복구 시도
        const savedNickname = sessionStorage.getItem('nickname');
        if (savedNickname) {
            console.log('🔄 Attempting to restore session:', savedNickname);
            Views.myNickname = savedNickname;

            // 닉네임 재설정
            WebSocketManager.send('set_nickname', { nickname: savedNickname });

            // 방 정보가 있으면 복구 시도
            const savedRoom = sessionStorage.getItem('currentRoom');
            if (savedRoom) {
                try {
                    Views.currentRoom = JSON.parse(savedRoom);
                    console.log('🔄 Room data found:', Views.currentRoom.room_name);

                    // 로비나 방 뷰로 전환
                    if (Views.currentRoom) {
                        Views.showView('room');
                    } else {
                        Views.showView('lobby');
                    }
                } catch (error) {
                    console.error('❌ Failed to parse saved room:', error);
                    Views.showView('lobby');
                }
            } else {
                Views.showView('lobby');
            }
        }
    },

    /**
     * WebSocket 연결 해제 처리
     */
    onDisconnected(event) {
        console.log('🔌 Disconnected from server');

        if (this.isClosing) {
            console.log('✅ Tab closing - cleanup complete');
            return;
        }

        // 비정상 종료인 경우 사용자에게 알림
        if (event && event.code !== 1000 && event.code !== 1001) {
            Views.showError('서버 연결이 끊어졌습니다. 재연결 중...');
        }
    },

    /**
     * 탭 닫힘 감지 설정
     */
    setupTabCloseDetection() {
        // visibilitychange: 탭 전환 감지
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'hidden') {
                console.log('👁️ Tab hidden');
            } else {
                console.log('👁️ Tab visible');
            }
        });

        // beforeunload: 탭/창 닫힘 또는 새로고침
        window.addEventListener('beforeunload', (e) => {
            console.log('🚪 beforeunload triggered');
            this.isClosing = true;

            // 방에 있으면 방 나가기
            if (Views.currentRoom) {
                console.log('🚪 Leaving room on tab close');
                WebSocketManager.send('leave_room');
            }

            // 세션 정리
            sessionStorage.removeItem('currentRoom');
            sessionStorage.removeItem('nickname');

            // WebSocket 정상 종료
            WebSocketManager.disconnect();
        });

        // pagehide: 탭이 완전히 사라질 때 (iOS Safari 지원)
        window.addEventListener('pagehide', (e) => {
            console.log('🚪 pagehide triggered');
            this.isClosing = true;

            if (Views.currentRoom) {
                WebSocketManager.send('leave_room');
            }

            sessionStorage.removeItem('currentRoom');
            sessionStorage.removeItem('nickname');
            WebSocketManager.disconnect();
        });

        // unload: 최종 정리 (일부 브라우저)
        window.addEventListener('unload', () => {
            console.log('🚪 unload triggered');
            this.isClosing = true;
        });
    }
};

// DOM 로드 완료 시 애플리케이션 시작
document.addEventListener('DOMContentLoaded', () => {
    App.init();
});

// 전역 객체로 등록 (디버깅용)
window.App = App;
