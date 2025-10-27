// WebSocket 관리 모듈
// 전역 WebSocket 연결을 유지하고 메시지 라우팅 담당

const WebSocketManager = {
    ws: null,
    messageHandlers: {},
    reconnectAttempts: 0,
    maxReconnectAttempts: 5,
    reconnectDelay: 3000,
    isConnecting: false,

    /**
     * WebSocket 연결 초기화
     */
    connect() {
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
            console.log('WebSocket already connected');
            return;
        }

        if (this.isConnecting) {
            console.log('WebSocket connection already in progress');
            return;
        }

        this.isConnecting = true;
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const wsUrl = `${protocol}//${window.location.host}/ws`;

        console.log('Connecting to WebSocket:', wsUrl);
        this.ws = new WebSocket(wsUrl);

        this.ws.onopen = () => {
            console.log('✅ WebSocket 연결 성공');
            this.isConnecting = false;
            this.reconnectAttempts = 0;

            // 연결 성공 이벤트 발생
            this.emit('connected');
        };

        this.ws.onmessage = (event) => {
            try {
                const data = JSON.parse(event.data);
                console.log('📨 Received:', data.type, data);

                // 메시지 타입에 따라 핸들러 호출
                if (this.messageHandlers[data.type]) {
                    this.messageHandlers[data.type].forEach(handler => {
                        handler(data);
                    });
                }

                // 범용 핸들러 호출
                if (this.messageHandlers['*']) {
                    this.messageHandlers['*'].forEach(handler => {
                        handler(data);
                    });
                }
            } catch (error) {
                console.error('❌ Message parsing error:', error);
            }
        };

        this.ws.onerror = (error) => {
            console.error('❌ WebSocket error:', error);
            this.isConnecting = false;
        };

        this.ws.onclose = (event) => {
            console.log('🔌 WebSocket 연결 종료', event.code, event.reason);
            this.isConnecting = false;

            // 비정상 종료인 경우 재연결 시도
            if (event.code !== 1000 && event.code !== 1001) {
                this.attemptReconnect();
            }

            this.emit('disconnected', event);
        };
    },

    /**
     * 재연결 시도
     */
    attemptReconnect() {
        if (this.reconnectAttempts >= this.maxReconnectAttempts) {
            console.error('❌ 최대 재연결 시도 횟수 초과');
            return;
        }

        this.reconnectAttempts++;
        console.log(`🔄 재연결 시도 ${this.reconnectAttempts}/${this.maxReconnectAttempts}...`);

        setTimeout(() => {
            this.connect();
        }, this.reconnectDelay);
    },

    /**
     * 메시지 전송
     */
    send(type, data = {}) {
        if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
            console.error('❌ WebSocket not connected');
            return false;
        }

        const message = { type, ...data };
        console.log('📤 Sending:', message);

        try {
            this.ws.send(JSON.stringify(message));
            return true;
        } catch (error) {
            console.error('❌ Send error:', error);
            return false;
        }
    },

    /**
     * 메시지 핸들러 등록
     */
    on(messageType, handler) {
        if (!this.messageHandlers[messageType]) {
            this.messageHandlers[messageType] = [];
        }
        this.messageHandlers[messageType].push(handler);
    },

    /**
     * 메시지 핸들러 제거
     */
    off(messageType, handler) {
        if (!this.messageHandlers[messageType]) return;

        const index = this.messageHandlers[messageType].indexOf(handler);
        if (index > -1) {
            this.messageHandlers[messageType].splice(index, 1);
        }
    },

    /**
     * 모든 핸들러 제거
     */
    clearHandlers(messageType) {
        if (messageType) {
            this.messageHandlers[messageType] = [];
        } else {
            this.messageHandlers = {};
        }
    },

    /**
     * 이벤트 발생
     */
    emit(eventName, data) {
        const handlers = this.messageHandlers[eventName];
        if (handlers) {
            handlers.forEach(handler => handler(data));
        }
    },

    /**
     * WebSocket 연결 종료
     */
    disconnect() {
        if (this.ws) {
            console.log('🔌 WebSocket 연결 종료 요청');
            this.ws.close(1000, 'Client disconnect');
            this.ws = null;
        }
    },

    /**
     * 연결 상태 확인
     */
    isConnected() {
        return this.ws && this.ws.readyState === WebSocket.OPEN;
    }
};

// 전역 객체로 등록
window.WebSocketManager = WebSocketManager;
